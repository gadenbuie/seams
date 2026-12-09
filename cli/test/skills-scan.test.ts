/**
 * Tests for the disk-only skill scan (`skills/scan.ts`): the locations the
 * skills library knows, the five-way classification of every seams-named
 * copy from its content, stamp, the bundled skill, and the hash history,
 * and the `seams skills check` command's output built on it.
 *
 * In-process tests use project scope only: the library resolves project
 * directories from the working directory, so a temporary project is enough.
 * Global scope and the command-level text output run through child
 * processes whose `HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, and
 * `XDG_STATE_HOME` point into a temporary home before the CLI (and so the
 * library, which captures the home directory at import time) starts, so no
 * test touches the operator's real agent settings or home directory, and no
 * test sends telemetry.
 *
 * The fixture copies come from `stampedFixture`, which stamps every skill
 * folder of a fresh copy of a fixture, so copies installed from it carry
 * the stamp the bundled skills carry. The command-level history tests use
 * the package's own `skill-hashes.json` with a copy of a real release's
 * skill (from its tag), so the "from release" note names a real version.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { UnknownAgentError, scanSkills, skillLocations } from "../src/skills/scan.ts";
import type { SkillRelease } from "../src/skills/history.ts";
import { skillContentHash } from "../src/skills/hash.ts";
import { stampedFixture } from "./helpers.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");
const FIXTURE_V1 = path.join(import.meta.dirname, "fixtures", "skills-v1");
const FIXTURE_V2 = path.join(import.meta.dirname, "fixtures", "skills-v2");

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A fresh temporary project directory, in real-path form. */
function project(): string {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "seams-scan-")));
  dirs.push(dir);
  return dir;
}

/** A fresh stamped copy of a fixture bundle, as a `sourceDir`. */
function stamped(name: string): string {
  const dir = stampedFixture(name);
  dirs.push(dir);
  return dir;
}

/** Copy one skill folder of `source` into `<project>/.agents/skills`. */
function placeCopy(projectDir: string, source: string, name: string): void {
  const target = path.join(projectDir, ".agents", "skills", name);
  mkdirSync(path.dirname(target), { recursive: true });
  cpSync(path.join(source, name), target, { recursive: true });
}

/** A history map from a list of [hash, releases] pairs. */
function historyOf(pairs: [string, SkillRelease[]][]): Map<string, SkillRelease[]> {
  return new Map(pairs);
}

describe("skillLocations", () => {
  it("groups the library's agents by directory and always includes the canonical one", async () => {
    const cwd = project();
    const locations = await skillLocations(cwd, "project");
    const dirsList = locations.map((location) => location.dir);
    // The canonical directory the symlink mode installs content into is
    // always a location, and the universal agents that read it are grouped
    // there once, sorted.
    const canonical = path.join(cwd, ".agents", "skills");
    assert.ok(dirsList.includes(canonical), `expected ${canonical} in the locations`);
    const canonicalAgents = locations.find((l) => l.dir === canonical)!.agents;
    assert.ok(canonicalAgents.includes("codex"), "codex reads .agents/skills");
    assert.ok(canonicalAgents.includes("pi"), "pi reads .agents/skills");
    assert.deepEqual(canonicalAgents, [...canonicalAgents].sort());
    assert.deepEqual(dirsList, [...dirsList].sort());
    // Non-universal agents keep their own directory beside it.
    assert.ok(dirsList.includes(path.join(cwd, ".claude", "skills")), "claude-code's own dir");
  });

  it("filters locations to those a selected agent reads and rejects unknown agents", async () => {
    const cwd = project();
    const piOnly = await skillLocations(cwd, "project", ["pi"]);
    assert.deepEqual(
      piOnly.map((location) => location.dir),
      [path.join(cwd, ".agents", "skills")],
    );
    await assert.rejects(
      () => skillLocations(cwd, "project", ["nosuchagent"]),
      UnknownAgentError,
    );
  });
});

describe("scanSkills classification", () => {
  it("labels a copy equal to the bundle ok, stamped or not", async () => {
    const cwd = project();
    const source = stamped("skills-v1");
    placeCopy(cwd, source, "seams-orient");
    // An unstamped copy of the same content hashes the same: the stamp line
    // is left out on both sides.
    placeCopy(cwd, FIXTURE_V1, "seams-work");

    const entries = await scanSkills({ cwd, scope: "project", sourceDir: source });
    assert.deepEqual(
      entries.map((entry) => [entry.skill, entry.state]),
      [
        ["seams-orient", "ok"],
        ["seams-work", "ok"],
      ],
    );
    const orient = entries[0];
    assert.equal(orient.link, false);
    assert.equal(orient.unchanged, true, "the stamp matches the content");
    assert.equal(orient.contentHash, skillContentHash(path.join(source, "seams-orient")));
    assert.equal(orient.bundledHash, orient.contentHash);
    assert.ok(orient.agents.includes("codex") && orient.agents.includes("pi"));
    assert.equal(orient.dir, path.join(cwd, ".agents", "skills"));
    assert.equal(orient.path, path.join(cwd, ".agents", "skills", "seams-orient"));

    const work = entries[1];
    assert.equal(work.stamp, undefined, "the unstamped copy carries no stamp");
    assert.equal(work.unchanged, false, "no stamp and no history entry");
  });

  it("labels a stamped older copy outdated against a newer bundle", async () => {
    const cwd = project();
    placeCopy(cwd, stamped("skills-v1"), "seams-orient");
    placeCopy(cwd, stamped("skills-v1"), "seams-work");

    const entries = await scanSkills({
      cwd,
      scope: "project",
      sourceDir: stamped("skills-v2"),
    });
    // seams-work is identical in both fixture versions, so it stays ok.
    assert.deepEqual(
      entries.map((entry) => [entry.skill, entry.state]),
      [
        ["seams-orient", "outdated"],
        ["seams-work", "ok"],
      ],
    );
    const orient = entries[0];
    assert.equal(orient.unchanged, true, "the content matches its stamp");
    assert.equal(orient.fromVersion, undefined, "no history, so no release is named");
  });

  it("labels an unstamped copy whose hash is in the history outdated, with its release", async () => {
    const cwd = project();
    placeCopy(cwd, FIXTURE_V1, "seams-orient");
    const hash = skillContentHash(path.join(FIXTURE_V1, "seams-orient"));

    const entries = await scanSkills({
      cwd,
      scope: "project",
      sourceDir: stamped("skills-v2"),
      history: historyOf([
        [hash, [
          { skill: "seams-orient", version: "0.2.0" },
          { skill: "seams-orient", version: "0.3.0" },
        ]],
      ]),
    });
    const orient = entries.find((entry) => entry.skill === "seams-orient");
    assert.equal(orient?.state, "outdated");
    assert.equal(orient?.fromVersion, "0.3.0", "the latest matching release");
    assert.equal(orient?.unchanged, true);
    assert.equal(orient?.stamp, undefined);
  });

  it("labels a stamped copy with an edited reference modified", async () => {
    const cwd = project();
    const source = stamped("skills-v1");
    placeCopy(cwd, source, "seams-orient");
    const reference = readdirSync(path.join(cwd, ".agents", "skills", "seams-orient", "references"))[0];
    writeFileSync(
      path.join(cwd, ".agents", "skills", "seams-orient", "references", reference),
      "an edit the person made\n",
    );

    const entries = await scanSkills({ cwd, scope: "project", sourceDir: source });
    const orient = entries.find((entry) => entry.skill === "seams-orient");
    assert.equal(orient?.state, "modified");
    assert.equal(orient?.unchanged, false, "neither the stamp nor the history matches");
    assert.equal(orient?.stamp, skillContentHash(path.join(source, "seams-orient")));
  });

  it("labels an unstamped copy that matches no release unmanaged", async () => {
    const cwd = project();
    placeCopy(cwd, FIXTURE_V1, "seams-orient");
    writeFileSync(
      path.join(cwd, ".agents", "skills", "seams-orient", "SKILL.md"),
      readFileSync(path.join(cwd, ".agents", "skills", "seams-orient", "SKILL.md"), "utf8") +
        "\nan edit\n",
    );

    const entries = await scanSkills({
      cwd,
      scope: "project",
      sourceDir: stamped("skills-v2"),
      history: new Map(),
    });
    assert.equal(entries[0].state, "unmanaged");
    assert.equal(entries[0].unchanged, false);
  });

  it("labels a retired copy retired, naming its replacement", async () => {
    const cwd = project();
    mkdirSync(path.join(cwd, ".agents", "skills", "seams-shape"), { recursive: true });
    writeFileSync(
      path.join(cwd, ".agents", "skills", "seams-shape", "SKILL.md"),
      "---\nname: seams-shape\ndescription: a retired copy\nmetadata:\n  invocation: agent\n---\n",
    );

    const entries = await scanSkills({
      cwd,
      scope: "project",
      sourceDir: stamped("skills-v2"),
    });
    const shape = entries.find((entry) => entry.skill === "seams-shape");
    assert.equal(shape?.state, "retired");
    assert.equal(shape?.replacement, "seams-plan and seams-route");
    assert.equal(shape?.bundledHash, undefined, "the running package bundles no seams-shape");
  });

  it("labels a seams-named copy the package does not bundle unmanaged", async () => {
    const cwd = project();
    mkdirSync(path.join(cwd, ".agents", "skills", "seams-foo"), { recursive: true });
    writeFileSync(
      path.join(cwd, ".agents", "skills", "seams-foo", "SKILL.md"),
      "---\nname: seams-foo\ndescription: not seams'\nmetadata:\n  invocation: agent\n---\n",
    );

    const entries = await scanSkills({
      cwd,
      scope: "project",
      sourceDir: stamped("skills-v2"),
    });
    assert.deepEqual(
      entries.map((entry) => [entry.skill, entry.state]),
      [["seams-foo", "unmanaged"]],
    );
  });

  it("reports a symlinked copy once per location, with link on the link", async () => {
    const cwd = project();
    const source = stamped("skills-v1");
    placeCopy(cwd, source, "seams-orient");
    mkdirSync(path.join(cwd, ".claude", "skills"), { recursive: true });
    symlinkSync(
      path.join(cwd, ".agents", "skills", "seams-orient"),
      path.join(cwd, ".claude", "skills", "seams-orient"),
    );

    const entries = await scanSkills({ cwd, scope: "project", sourceDir: source });
    assert.equal(entries.length, 2, "each location reports the copy once");
    const canonical = entries.find((entry) => entry.dir === path.join(cwd, ".agents", "skills"));
    const linked = entries.find((entry) => entry.dir === path.join(cwd, ".claude", "skills"));
    assert.equal(canonical?.link, false);
    assert.deepEqual(canonical?.agents, [...canonical!.agents]);
    assert.ok(canonical!.agents.includes("pi"));
    assert.equal(linked?.link, true, "the .claude entry is the symlink");
    assert.deepEqual(linked?.agents, ["claude-code"]);
    assert.equal(linked?.contentHash, canonical?.contentHash, "one physical copy");
    assert.equal(linked?.state, "ok");
  });

  it("finds a copy in a folder outside the old three agents", async () => {
    const cwd = project();
    const source = stamped("skills-v1");
    // The library gives aider-desk its own `.aider-desk/skills` directory;
    // the old three-agent allowlist never looked there.
    const target = path.join(cwd, ".aider-desk", "skills", "seams-orient");
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(path.join(source, "seams-orient"), target, { recursive: true });

    const entries = await scanSkills({ cwd, scope: "project", sourceDir: source });
    const entry = entries.find((candidate) => candidate.dir === path.join(cwd, ".aider-desk", "skills"));
    assert.equal(entry?.state, "ok");
    assert.deepEqual(entry?.agents, ["aider-desk"]);
  });

  it("sorts entries by skill, then directory", async () => {
    const cwd = project();
    const source = stamped("skills-v1");
    placeCopy(cwd, source, "seams-work");
    placeCopy(cwd, source, "seams-orient");
    const other = path.join(cwd, ".aider-desk", "skills", "seams-orient");
    mkdirSync(path.dirname(other), { recursive: true });
    cpSync(path.join(source, "seams-orient"), other, { recursive: true });

    const entries = await scanSkills({ cwd, scope: "project", sourceDir: source });
    assert.deepEqual(
      entries.map((entry) => [entry.skill, path.basename(entry.dir)]),
      [
        ["seams-orient", "skills"],
        ["seams-orient", "skills"],
        ["seams-work", "skills"],
      ],
    );
    // Within seams-orient, the canonical `.agents` directory sorts before
    // `.aider-desk`.
    assert.ok(entries[0].dir < entries[1].dir);
  });
});

/** One isolated child-process environment: a temporary home and project. */
interface TestEnv {
  home: string;
  project: string;
}

const envs: TestEnv[] = [];

function makeEnv(): TestEnv {
  const env: TestEnv = {
    home: mkdtempSync(path.join(tmpdir(), "seams-home-")),
    project: realpathSync(mkdtempSync(path.join(tmpdir(), "seams-proj-"))),
  };
  envs.push(env);
  return env;
}

after(() => {
  for (const env of envs) {
    rmSync(env.home, { recursive: true, force: true });
    rmSync(env.project, { recursive: true, force: true });
  }
});

/** Child-process environment isolating every home path into `env.home`. */
function childEnv(env: TestEnv): NodeJS.ProcessEnv {
  return {
    ...process.env,
    HOME: env.home,
    USERPROFILE: env.home,
    CLAUDE_CONFIG_DIR: path.join(env.home, ".claude"),
    CODEX_HOME: path.join(env.home, ".codex"),
    XDG_STATE_HOME: path.join(env.home, ".local", "state"),
    DISABLE_TELEMETRY: "1",
  };
}

function run(env: TestEnv, args: string[]) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: env.project,
    env: childEnv(env),
    encoding: "utf8",
  });
}

function runJson(env: TestEnv, args: string[]) {
  const result = run(env, args);
  assert.equal(result.status, 0, `${args.join(" ")} failed:\n${result.stderr}`);
  return JSON.parse(result.stdout);
}

/** `git archive` a tag's skill folder into a plain directory. */
function tagSkillCopy(tag: string, name: string, target: string): void {
  const archive = spawnSync("git", ["archive", "--format=tar", tag, `skills/${name}`], {
    cwd: path.resolve(import.meta.dirname, "..", ".."),
    encoding: "buffer",
    maxBuffer: 16 * 1024 * 1024,
  });
  assert.equal(archive.status, 0, `git archive ${tag} failed: ${archive.stderr}`);
  const scratch = mkdtempSync(path.join(tmpdir(), "seams-tag-"));
  dirs.push(scratch);
  spawnSync("tar", ["-x", "-C", scratch], { input: archive.stdout });
  cpSync(path.join(scratch, "skills", name), target, { recursive: true });
}

describe("seams skills check (commands)", () => {
  it("prints the new JSON payload and labels an edited copy modified", () => {
    const env = makeEnv();
    runJson(env, ["--json", "skills", "install", "--agent", "codex", "--skill", "seams-orient"]);

    const json = runJson(env, ["--json", "skills", "check"]);
    assert.equal(json.schemaVersion, 1);
    assert.equal(json.command, "skills check");
    assert.equal(json.scope, "project");
    assert.equal(typeof json.source, "string");
    assert.equal(json.metaPath, undefined, "no tracking file in the payload");
    assert.equal(json.agents, undefined, "the payload no longer names agents at the top");
    assert.equal(json.entries.length, 1);
    const entry = json.entries[0];
    assert.equal(entry.skill, "seams-orient");
    assert.equal(entry.state, "ok");
    assert.equal(entry.link, false);
    assert.equal(entry.unchanged, true);
    assert.ok(Array.isArray(entry.agents) && entry.agents.includes("codex"));

    // A hand edit is a finding, shown per location with the agents that read it.
    const installed = path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md");
    writeFileSync(installed, readFileSync(installed, "utf8") + "\n<!-- hand edit -->\n");
    const result = run(env, ["skills", "check"]);
    assert.equal(result.status, 1);
    assert.match(
      result.stdout,
      /^seams-orient\n  \[modified\] \.agents\/skills\/ \(.*codex.*\)$/m,
    );
    assert.match(result.stdout, /Checked 1 copies: 1 modified\./);
  });

  it("reports nothing on a fresh project", () => {
    const env = makeEnv();
    const result = run(env, ["skills", "check"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /No seams skills are present in the project scope\./);
  });

  it("shows an outdated copy with its release, and retired copies with their notes", () => {
    const env = makeEnv();
    // A copy of a real release's skill: its content hash is in the package's
    // history, so the check names the release it came from.
    tagSkillCopy("v0.3.1", "seams-orient", path.join(env.project, ".agents", "skills", "seams-orient"));
    // A retired copy that matches nothing seams wrote: retired, and modified.
    mkdirSync(path.join(env.project, ".agents", "skills", "seams-shape"), { recursive: true });
    writeFileSync(
      path.join(env.project, ".agents", "skills", "seams-shape", "SKILL.md"),
      "---\nname: seams-shape\ndescription: an edited retired copy\nmetadata:\n  invocation: agent\n---\n",
    );

    const result = run(env, ["skills", "check"]);
    assert.equal(result.status, 1);
    assert.match(
      result.stdout,
      /^seams-orient\n  \[outdated\] \.agents\/skills\/ \(.*codex.*pi.*\)\n    note: from release 0\.3\.1$/m,
    );
    assert.match(
      result.stdout,
      /^seams-shape\n  \[retired\] \.agents\/skills\/ \(.*\)\n    note: replaced by seams-plan and seams-route\n    note: modified$/m,
    );
    assert.match(result.stdout, /Checked 2 copies: 1 outdated, 1 retired\./);
  });

  it("finds copies in the global scope under the temporary home", () => {
    const env = makeEnv();
    // The library gives cursor its own global directory (~/.cursor/skills);
    // the old three-agent allowlist never looked there.
    const source = stampedFixture("skills-v1");
    dirs.push(source);
    const target = path.join(env.home, ".cursor", "skills", "seams-orient");
    mkdirSync(path.dirname(target), { recursive: true });
    cpSync(path.join(source, "seams-orient"), target, { recursive: true });

    const result = run(env, ["skills", "check", "--scope", "global"]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /^seams-orient\n  \[outdated\] ~\/\.cursor\/skills\/ \(.*cursor.*\)$/m);

    // The project scope stays empty: the global copy wrote nothing there.
    const project = run(env, ["skills", "check"]);
    assert.equal(project.status, 0);
    assert.match(project.stdout, /No seams skills are present in the project scope\./);
  });

  it("rejects an agent the library does not know, and accepts one it does", () => {
    const env = makeEnv();
    assert.equal(run(env, ["skills", "check", "--agent", "nosuchagent"]).status, 2);
    // The library knows cursor, so the check accepts it even though the old
    // three-agent allowlist did not.
    assert.equal(run(env, ["skills", "check", "--agent", "cursor"]).status, 0);
    assert.equal(run(env, ["skills", "check", "--wat"]).status, 2);
    assert.equal(run(env, ["skills", "check", "extra"]).status, 2);
  });
});
