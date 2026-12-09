/**
 * Access to the skills bundled with the running package.
 *
 * The repository's `skills/` directory is the hand-edited source of truth. The
 * package copies it into `skills/` at build and pack time
 * (scripts/bundle-skills.mjs) and stamps every copy with its
 * `metadata.seams-hash` content hash, and the packaged tarball ships that
 * stamped copy. When the CLI runs from a built package it reads that bundled
 * copy; when it runs from a source checkout it reads a stamped temporary copy
 * of the repository's `skills/` directory, so hand edits show up without a
 * rebuild and both runs see skills that carry a stamp.
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { packageRoot } from "../config.ts";
import { parseFrontmatter } from "../docs/frontmatter.ts";
import { stampSkill } from "./hash.ts";

/** One file in a bundled skill, at a path relative to the skill's folder. */
export interface BundledFile {
  path: string;
  /** Size in bytes. */
  bytes: number;
}

/** The `metadata.invocation` values a bundled skill may carry. */
export const SKILL_INVOCATIONS = ["operator", "agent", "any"] as const;

export type SkillInvocation = (typeof SKILL_INVOCATIONS)[number];

/** One bundled skill, as `skills list` shows it. */
export interface BundledSkill {
  name: string;
  /** The description from the skill's SKILL.md frontmatter, or "" when absent. */
  description: string;
  /**
   * The skill's `metadata.group` from SKILL.md, when the frontmatter carries
   * one. Selection (`skillGroups.ts`) reads it to expand the installation
   * groups; a missing or unknown value there throws instead of silently
   * installing the wrong set.
   */
  group?: string;
  /**
   * The skill's `metadata.invocation` from SKILL.md, validated to one of
   * `operator`, `agent`, or `any`. `skills list` shows it so users can see
   * who may invoke each skill without reading the frontmatter.
   */
  invocation: SkillInvocation;
  /** Every file in the skill folder, in sorted path order (`SKILL.md` first). */
  files: BundledFile[];
  /**
   * sha256 over the files' relative paths and contents, each pair separated by
   * a null byte, in sorted path order.
   */
  hash: string;
}

/** The stamped temporary copy of the repository skills, made on first use. */
let stampedSourceSkillsDir: string | undefined;

/**
 * Make a stamped copy of the repository's `skills/` directory in a temporary
 * directory and cache its path. Source runs use it instead of the repository
 * skills themselves so every skill carries the same stamp the package's
 * bundled copy carries, written at bundle time there.
 */
function stampedSourceSkills(): string {
  if (stampedSourceSkillsDir === undefined) {
    const repoSkills = path.resolve(packageRoot(), "..", "skills");
    stampedSourceSkillsDir = mkdtempSync(path.join(os.tmpdir(), "seams-skills-"));
    cpSync(repoSkills, stampedSourceSkillsDir, { recursive: true });
    for (const name of skillNames(stampedSourceSkillsDir)) {
      stampSkill(path.join(stampedSourceSkillsDir, name));
    }
  }
  return stampedSourceSkillsDir;
}

/** The directory holding the skills bundled with the running package. */
export function bundledSkillsDir(): string {
  // When running from source, the repository's `skills/` directory is the
  // hand-edited source of truth and is always current; a `cli/skills` copy
  // left by an earlier build would be stale. Source runs read the stamped
  // temporary copy of it made above, since stamps are written only at bundle
  // time for the package and the repository's own skills never carry the line.
  // When running from the built package, `src/` does not exist and only the
  // bundled copy ships.
  if (existsSync(path.join(packageRoot(), "src"))) {
    return stampedSourceSkills();
  }
  return path.join(packageRoot(), "skills");
}

/** Names of the skill folders under `dir` that hold a SKILL.md, in order. */
function skillNames(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && existsSync(path.join(dir, entry.name, "SKILL.md")),
    )
    .map((entry) => entry.name)
    .sort();
}

/** Relative paths of every file under `skillDir`, in sorted path order. */
function skillFilePaths(skillDir: string): string[] {
  const paths: string[] = [];
  const walk = (relative: string): void => {
    const absolute = path.join(skillDir, relative);
    for (const entry of readdirSync(absolute, { withFileTypes: true })) {
      const child = relative === "" ? entry.name : `${relative}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else paths.push(child);
    }
  };
  walk("");
  return paths.sort();
}

/**
 * sha256 over sorted relative paths and their contents. Stable for unchanged
 * input; changes when any path or content changes.
 */
export function contentHash(files: { path: string; content: string }[]): string {
  const hash = createHash("sha256");
  for (const file of files) {
    hash.update(`${file.path}\0${file.content}\0`);
  }
  return hash.digest("hex");
}

/**
 * Read and validate a skill's `metadata.invocation`. Every bundled skill must
 * carry one of the three invocation values: a missing or unknown value would
 * show the wrong invocation in `skills list`, so it throws instead.
 */
export function skillInvocation(skillName: string, metadata: unknown): SkillInvocation {
  const value =
    typeof metadata === "object" && metadata !== null
      ? (metadata as { invocation?: unknown }).invocation
      : undefined;
  if (typeof value === "string" && (SKILL_INVOCATIONS as readonly string[]).includes(value)) {
    return value as SkillInvocation;
  }
  throw new Error(
    `The bundled skill ${skillName} carries ${
      value === undefined
        ? "no metadata.invocation"
        : `the unknown metadata.invocation "${value}"`
    } (expected one of ${SKILL_INVOCATIONS.join(", ")})`,
  );
}

/** Every bundled skill, in name order. */
export function listBundledSkills(): BundledSkill[] {
  const dir = bundledSkillsDir();
  return skillNames(dir).map((name) => {
    const skillDir = path.join(dir, name);
    const paths = skillFilePaths(skillDir);
    const files = paths.map((p) => ({
      path: p,
      bytes: statSync(path.join(skillDir, p)).size,
    }));
    const contents = paths.map((p) => ({
      path: p,
      content: readFileSync(path.join(skillDir, p), "utf8"),
    }));
    const { data } = parseFrontmatter(
      readFileSync(path.join(skillDir, "SKILL.md"), "utf8"),
    );
    const metadata = data.metadata;
    return {
      name,
      description: typeof data.description === "string" ? data.description : "",
      group:
        typeof metadata === "object" && metadata !== null &&
        typeof (metadata as { group?: unknown }).group === "string"
          ? (metadata as { group: string }).group
          : undefined,
      invocation: skillInvocation(name, metadata),
      files,
      hash: contentHash(contents),
    };
  });
}

/**
 * Each skill folder's `metadata.group` in `dir`, by name, or undefined for a
 * skill without one. Unlike `listBundledSkills`, it reads any bundle and
 * validates nothing else, so update can ask the bundle it updates from.
 */
export function skillGroupsIn(dir: string): Map<string, string | undefined> {
  const groups = new Map<string, string | undefined>();
  for (const name of skillNames(dir)) {
    const { data } = parseFrontmatter(readFileSync(path.join(dir, name, "SKILL.md"), "utf8"));
    const metadata = data.metadata;
    groups.set(
      name,
      typeof metadata === "object" && metadata !== null &&
        typeof (metadata as { group?: unknown }).group === "string"
        ? (metadata as { group: string }).group
        : undefined,
    );
  }
  return groups;
}

/** One bundled skill's full contents, for `skills get`. */
export interface BundledSkillContent {
  name: string;
  /** Every file in the skill folder, in sorted path order (`SKILL.md` first). */
  files: {
    /** Path relative to the skill's folder. */
    path: string;
    /** Absolute path inside the bundled skills directory. */
    absolutePath: string;
    content: string;
  }[];
}

/**
 * Resolve a skill name a person typed against the known skill names. Returns
 * `name` when `known` already holds it; otherwise `seams-<name>` when `known`
 * holds that, since the `seams-` prefix is optional on input; otherwise
 * `name` unchanged, so the caller's unknown-skill error still fires with
 * what the person typed. Only the exact prefix is optional: no other
 * abbreviation and no case folding.
 */
export function canonicalSkillName(name: string, known: readonly string[]): string {
  if (known.includes(name)) return name;
  const prefixed = `seams-${name}`;
  return known.includes(prefixed) ? prefixed : name;
}

/**
 * A skill name as the unknown-skill errors show it: with the optional
 * `seams-` prefix removed, so the list of valid names matches what a person
 * may type.
 */
export function shortSkillName(name: string): string {
  return name.replace(/^seams-/, "");
}

/** A skill name is a single folder name under the bundled skills directory. */
function isValidSkillName(name: string): boolean {
  return name.length > 0 && !name.includes("/") && !name.includes("\\") && name !== "." && name !== "..";
}

/**
 * Read one bundled skill by name. Returns undefined when no skill folder of
 * that name holds a SKILL.md.
 */
export function readBundledSkill(name: string): BundledSkillContent | undefined {
  if (!isValidSkillName(name)) return undefined;
  const skillDir = path.join(bundledSkillsDir(), name);
  if (!existsSync(path.join(skillDir, "SKILL.md"))) return undefined;
  const paths = skillFilePaths(skillDir);
  return {
    name,
    files: paths.map((p) => ({
      path: p,
      absolutePath: path.join(skillDir, p),
      content: readFileSync(path.join(skillDir, p), "utf8"),
    })),
  };
}
