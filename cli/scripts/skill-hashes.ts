/**
 * Record and check the package's skill-hash history, `cli/skill-hashes.json`.
 *
 * The history maps every released version to each skill folder's
 * `skillContentHash` in that release's `skills/` tree, retired skills
 * included, so seams can recognize a copy installed by any earlier release,
 * stamped or not. The current release's hashes are never in the file; they
 * are computed from the bundle at run time. A release's hashes are recorded
 * after it ships, from its tag; the publish workflow's `check` step refuses
 * a release whose earlier releases are missing.
 *
 * Run from `cli/` (or anywhere, paths come from the script's location):
 *
 *   node scripts/skill-hashes.ts record v0.3.1   record one release's hashes
 *   node scripts/skill-hashes.ts check           every tagged release is recorded
 *   node scripts/skill-hashes.ts check --before v0.4.0   ... up to a tag
 *
 * `record` extracts the tag's `skills/` tree with
 * `git archive --format=tar <tag> skills | tar -x -C <tmp>` (run from the
 * repository root) and hashes each extracted folder that holds a `SKILL.md`.
 * Tests point the script at a temporary repository with the
 * `SEAMS_REPO_ROOT` environment variable, which overrides the default
 * repository root (the parent of this script's directory). The history file
 * itself always lives at `<repository root>/cli/skill-hashes.json`.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { skillContentHash } from "../src/skills/hash.ts";
import { compareSkillVersions } from "../src/skills/history.ts";

const repoRoot = process.env.SEAMS_REPO_ROOT ?? path.resolve(import.meta.dirname, "..", "..");
const historyFile = path.join(repoRoot, "cli", "skill-hashes.json");

const USAGE = `Usage: node scripts/skill-hashes.ts <command>

Commands:
  record <tag>            Record a release tag's skill hashes into cli/skill-hashes.json
  check [--before <tag>]  Check that every release tagged before <tag>, or every tagged release without --before, is in cli/skill-hashes.json`;

interface HistoryFile {
  schemaVersion: number;
  releases: Record<string, Record<string, string>>;
}

/** Read the history file, or an empty history when it does not exist yet. */
function readHistory(): HistoryFile {
  if (!existsSync(historyFile)) return { schemaVersion: 1, releases: {} };
  const parsed = JSON.parse(readFileSync(historyFile, "utf8")) as Partial<HistoryFile>;
  return { schemaVersion: 1, releases: parsed.releases ?? {} };
}

/**
 * The history with its keys in their stable order: release versions sorted by
 * `compareSkillVersions`, and each release's skill names alphabetically.
 */
function sortedHistory(history: HistoryFile): HistoryFile {
  const releases: Record<string, Record<string, string>> = {};
  for (const version of Object.keys(history.releases).sort(compareSkillVersions)) {
    const skills = Object.entries(history.releases[version] ?? {});
    skills.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    releases[version] = Object.fromEntries(skills);
  }
  return { schemaVersion: history.schemaVersion, releases };
}

/** `git args` in the repository root; throws with git's stderr when it fails. */
function git(args: string[]): { stdout: Buffer } {
  const result = spawnSync("git", args, { cwd: repoRoot, encoding: "buffer" });
  if (result.status !== 0) {
    const detail = result.stderr.toString().trim();
    throw new Error(`git ${args.join(" ")} failed${detail ? `: ${detail}` : ""}`);
  }
  return { stdout: result.stdout };
}

/** Extract `tag`'s `skills/` tree into a fresh temporary directory. */
function extractSkills(tag: string): string {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "seams-skill-hashes-"));
  const archive = path.join(tmp, "skills.tar");
  writeFileSync(archive, git(["archive", "--format=tar", tag, "skills"]).stdout);
  const extract = spawnSync("tar", ["-x", "-f", archive, "-C", tmp], { encoding: "utf8" });
  if (extract.status !== 0) {
    rmSync(tmp, { recursive: true, force: true });
    throw new Error(`tar -x failed: ${extract.stderr.trim()}`);
  }
  return tmp;
}

/** Every skill folder name under `dir` that holds a `SKILL.md`, sorted. */
function skillNames(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(dir, entry.name, "SKILL.md")))
    .map((entry) => entry.name)
    .sort();
}

/** Record `tag`'s skill hashes under the tag's version, replacing it if present. */
function record(tag: string): void {
  const version = tag.replace(/^v/, "");
  const tmp = extractSkills(tag);
  try {
    const skillsDir = path.join(tmp, "skills");
    const hashes: Record<string, string> = {};
    for (const name of skillNames(skillsDir)) {
      hashes[name] = skillContentHash(path.join(skillsDir, name));
    }
    const history = readHistory();
    history.releases[version] = hashes;
    mkdirSync(path.dirname(historyFile), { recursive: true });
    writeFileSync(historyFile, `${JSON.stringify(sortedHistory(history), null, 2)}\n`);
    console.log(`Recorded ${Object.keys(hashes).length} skills for ${version}.`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Versions of the repository's `v*` tags, in the order git lists them. */
function taggedVersions(): string[] {
  return git(["tag", "--list", "v*"]).stdout.toString().split("\n").filter(Boolean)
    .map((tag) => tag.replace(/^v/, ""));
}

/**
 * Check the history: every release tagged before `before` (every tagged
 * release without it) must be recorded. Exits 1 naming the missing ones,
 * newest first, since the release about to publish is the one that needs
 * them.
 */
function check(before?: string): void {
  const limit = before === undefined ? undefined : stripTag(before);
  const required = taggedVersions()
    .filter((version) => parseable(version) && (limit === undefined || compareSkillVersions(version, limit) < 0));
  const recorded = new Set(Object.keys(readHistory().releases));
  const missing = required.filter((version) => !recorded.has(version)).sort(
    (a, b) => compareSkillVersions(b, a),
  );
  if (missing.length > 0) {
    console.error(`Missing from cli/skill-hashes.json: ${missing.map((version) => `v${version}`).join(", ")}`);
    process.exit(1);
  }
  console.log(`cli/skill-hashes.json covers ${required.length} releases.`);
}

/** A tag's version: the tag without its leading `v`. */
function stripTag(tag: string): string {
  return tag.replace(/^v/, "");
}

function parseable(version: string): boolean {
  return /^\d+\.\d+\.\d+/.test(version);
}

function usage(): never {
  console.error(USAGE);
  process.exit(2);
}

try {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "record") {
    const [tag, ...extra] = rest;
    if (tag === undefined || extra.length > 0) usage();
    record(tag);
  } else if (command === "check") {
    let before: string | undefined;
    if (rest.length === 2 && rest[0] === "--before") before = rest[1];
    else if (rest.length !== 0) usage();
    check(before);
  } else {
    usage();
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
