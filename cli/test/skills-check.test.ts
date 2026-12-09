/**
 * Tests for `seams skills check` and `seams skills update`: the seven-way
 * classification, the update selection (outdated, missing, and adoptable),
 * adoption without writing files, dry run, failure isolation, metadata
 * rewriting, and the command's exit codes.
 *
 * Every CLI run uses a temporary HOME and a temporary project directory, with
 * CLAUDE_CONFIG_DIR, CODEX_HOME, and XDG_STATE_HOME pointed into the
 * temporary home before the child process (and so before the library, which
 * captures the home directory at import time) starts. The version 1 →
 * version 2 update runs against the fixture bundles in test/fixtures/, in
 * process scope project with a temporary working directory, so no test
 * touches the operator's real agent settings or home directory, and no test
 * sends telemetry.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { checkSkills, updateSkills } from "../src/skills/check.ts";
import { bundledSkillsDir } from "../src/skills/bundled.ts";
import { skillFolderHash } from "../src/skills/hash.ts";
import { installSkills, skillDestination } from "../src/skills/install.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");
const FIXTURE_V1 = path.join(import.meta.dirname, "fixtures", "skills-v1");
const FIXTURE_V2 = path.join(import.meta.dirname, "fixtures", "skills-v2");

/** One isolated environment: a temporary home and a temporary project. */
interface TestEnv {
  home: string;
  project: string;
}

const envs: TestEnv[] = [];

function makeEnv(): TestEnv {
  const env: TestEnv = {
    home: mkdtempSync(path.join(tmpdir(), "seams-home-")),
    // The child's process.cwd() returns the real path (macOS: /private/var),
    // so the project must be compared in real-path form too.
    project: realpathSync(mkdtempSync(path.join(tmpdir(), "seams-proj-"))),
  };
  envs.push(env);
  return env;
}

/** A temporary working directory for in-process (project scope) tests. */
function tempProject(): string {
  return realpathSync(mkdtempSync(path.join(tmpdir(), "seams-cu-")));
}

after(() => {
  for (const env of envs) {
    rmSync(env.home, { recursive: true, force: true });
    rmSync(env.project, { recursive: true, force: true });
  }
});

/** Agent detection markers inside the temporary home. */
function markers(env: TestEnv, agents: { claude?: boolean; codex?: boolean; pi?: boolean }): void {
  if (agents.claude) mkdirSync(path.join(env.home, ".claude"), { recursive: true });
  if (agents.codex) mkdirSync(path.join(env.home, ".codex"), { recursive: true });
  if (agents.pi) mkdirSync(path.join(env.home, ".pi", "agent"), { recursive: true });
}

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

/** Sorted file names of a directory in the operator's real home, or null. */
function realHomeListing(dir: string): string[] | null {
  const target = path.join(homedir(), dir);
  return existsSync(target) ? readdirSync(target).sort() : null;
}

/** The metadata file of a scope, parsed. */
function readMeta(cwd: string, scope: "project" | "global") {
  const file = scope === "project"
    ? path.join(cwd, ".agents", "seams-skills.json")
    : path.join(homedir(), ".agents", "seams-skills.json");
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Install both fixture skills from `fixture` for pi, in copy mode. */
async function installFixture(cwd: string, fixture: string): Promise<void> {
  const report = await installSkills({
    cwd,
    scope: "project",
    mode: "copy",
    agents: ["pi"],
    sourceDir: fixture,
  });
  assert.equal(report.targets.length, 2);
  for (const target of report.targets) assert.equal(target.action, "install");
}

describe("skills check classification", () => {
  it("classifies ok against the installing version and outdated against a newer one", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);

      const same = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        same.entries.map((e) => [e.skill, e.agent, e.state]),
        [
          ["seams-orient", "pi", "ok"],
          ["seams-work", "pi", "ok"],
        ],
      );

      const newer = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      const orient = newer.entries.find((e) => e.skill === "seams-orient");
      assert.equal(orient?.state, "outdated");
      assert.equal(orient?.bundledHash, skillFolderHash(path.join(FIXTURE_V2, "seams-orient")));
      assert.equal(orient?.recordedHash, skillFolderHash(path.join(FIXTURE_V1, "seams-orient")));
      assert.equal(orient?.bundledPath, path.join(FIXTURE_V2, "seams-orient"));
      assert.equal(newer.entries.find((e) => e.skill === "seams-work")?.state, "ok");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("classifies a hand-edited copy as modified, or divergent when the bundle also moved on", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const installed = path.join(project, ".agents", "skills", "seams-orient", "SKILL.md");
      writeFileSync(installed, readFileSync(installed, "utf8") + "\n<!-- hand edit -->\n");

      const same = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.equal(same.entries.find((e) => e.skill === "seams-orient")?.state, "modified");

      const newer = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.equal(newer.entries.find((e) => e.skill === "seams-orient")?.state, "divergent");
      assert.equal(newer.entries.find((e) => e.skill === "seams-work")?.state, "ok");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("classifies a deleted copy as missing, in copy and symlink mode", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      rmSync(path.join(project, ".agents", "skills", "seams-orient"), { recursive: true });
      const copyMode = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.equal(copyMode.entries.find((e) => e.skill === "seams-orient")?.state, "missing");
      assert.equal(copyMode.entries.find((e) => e.skill === "seams-work")?.state, "ok");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }

    const linked = tempProject();
    try {
      await installSkills({
        cwd: linked,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code", "pi"],
        sourceDir: FIXTURE_V1,
      });
      // Claude's link is gone but the canonical copy is fine: only claude's
      // destination is missing.
      rmSync(path.join(linked, ".claude", "skills", "seams-orient"));
      const report = await checkSkills({ cwd: linked, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        report.entries.map((e) => [e.skill, e.agent, e.state]),
        [
          ["seams-orient", "claude-code", "missing"],
          ["seams-orient", "pi", "ok"],
          ["seams-work", "claude-code", "ok"],
          ["seams-work", "pi", "ok"],
        ],
      );
      assert.match(report.entries[0].path, /[\\/].claude[\\/]skills[\\/]seams-orient$/);
    } finally {
      rmSync(linked, { recursive: true, force: true });
    }
  });

  it("classifies seams-named copies the metadata does not track as unmanaged", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      // A stray in claude's dir: an unrecorded name, and a recorded name at a
      // path the record does not cover.
      mkdirSync(path.join(project, ".claude", "skills"), { recursive: true });
      cpSync(
        path.join(FIXTURE_V1, "seams-work"),
        path.join(project, ".claude", "skills", "seams-legacy"),
        { recursive: true },
      );
      cpSync(
        path.join(FIXTURE_V1, "seams-work"),
        path.join(project, ".claude", "skills", "seams-orient"),
        { recursive: true },
      );
      // A directory (and skill) that is not seams-named is none of seams'
      // business, even though it sits in an agent's skills dir.
      mkdirSync(path.join(project, ".claude", "skills", "other-skill"), { recursive: true });
      writeFileSync(
        path.join(project, ".claude", "skills", "other-skill", "SKILL.md"),
        "---\nname: other-skill\ndescription: Not a seams skill.\n---\n\nNot a seams skill.\n",
      );

      const report = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      const unmanaged = report.entries.filter((e) => e.state === "unmanaged");
      assert.deepEqual(
        unmanaged.map((e) => [e.skill, e.agent]),
        [
          ["seams-legacy", "claude-code"],
          ["seams-orient", "claude-code"],
        ],
      );
      // The stray unrecorded name has no bundled counterpart; the stray
      // recorded name does, and it carries the bundled copy's path for
      // reconciliation.
      assert.equal(unmanaged[0].bundledPath, undefined);
      assert.equal(unmanaged[1].bundledPath, path.join(FIXTURE_V1, "seams-orient"));

      // An explicit agent selection limits the scan.
      const filtered = await checkSkills({
        cwd: project,
        scope: "project",
        sourceDir: FIXTURE_V1,
        agents: ["pi"],
      });
      assert.equal(filtered.entries.find((e) => e.state === "unmanaged"), undefined);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("reports an unmanaged copy identical to the bundle as adoptable", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      mkdirSync(path.join(project, ".claude", "skills"), { recursive: true });
      // Three strays in claude's dir: one byte-identical to the bundled copy,
      // one that differs from it, and one whose name the package does not bundle.
      cpSync(
        path.join(FIXTURE_V1, "seams-orient"),
        path.join(project, ".claude", "skills", "seams-orient"),
        { recursive: true },
      );
      cpSync(
        path.join(FIXTURE_V1, "seams-work"),
        path.join(project, ".claude", "skills", "seams-work"),
        { recursive: true },
      );
      // A hand edit makes the copy differ from the bundled one.
      const edited = path.join(project, ".claude", "skills", "seams-work", "SKILL.md");
      writeFileSync(edited, readFileSync(edited, "utf8") + "\n<!-- hand edit -->\n");
      cpSync(
        path.join(FIXTURE_V1, "seams-work"),
        path.join(project, ".claude", "skills", "seams-legacy"),
        { recursive: true },
      );

      const report = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      const strays = report.entries.filter((e) => e.agent === "claude-code");
      assert.deepEqual(
        strays.map((e) => [e.skill, e.state]),
        [
          ["seams-legacy", "unmanaged"],
          ["seams-orient", "adoptable"],
          ["seams-work", "unmanaged"],
        ],
      );
      const adoptable = strays.find((e) => e.skill === "seams-orient");
      assert.equal(adoptable?.installedHash, skillFolderHash(path.join(FIXTURE_V1, "seams-orient")));
      assert.equal(adoptable?.bundledHash, adoptable?.installedHash);
      assert.equal(adoptable?.note, "identical to the bundled copy; install or update adopts it");
      const differing = strays.find((e) => e.skill === "seams-work");
      assert.equal(
        differing?.note,
        "the hash cannot distinguish an older version from a local edit",
      );
      assert.equal(differing?.bundledPath, path.join(FIXTURE_V1, "seams-work"));
      // A stray whose name the package does not bundle has no hash comparison
      // to explain, so it keeps no note.
      assert.equal(strays.find((e) => e.skill === "seams-legacy")?.note, undefined);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("reports nothing on a fresh project and needs no metadata", async () => {
    const project = tempProject();
    try {
      const report = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(report.entries, []);
      assert.ok(!existsSync(path.join(project, ".agents")));
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe("skills update", () => {
  it("updates outdated and missing copies only, preserving modified ones byte for byte", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      // A pre-group installation: the metadata predates the `groups` field,
      // so it records skills but no selection. Strip the field the current
      // install wrote to model it.
      const legacyMeta = path.join(project, ".agents", "seams-skills.json");
      const legacy = JSON.parse(readFileSync(legacyMeta, "utf8")) as Record<string, unknown>;
      delete legacy.groups;
      writeFileSync(legacyMeta, JSON.stringify(legacy, null, 2) + "\n");

      // seams-orient is deleted (missing), seams-work is hand-edited
      // (modified; its fixture content does not change in v2).
      rmSync(path.join(project, ".agents", "skills", "seams-orient"), { recursive: true });
      const work = path.join(project, ".agents", "skills", "seams-work", "SKILL.md");
      writeFileSync(work, readFileSync(work, "utf8") + "\n<!-- hand edit -->\n");
      const workBefore = readFileSync(work, "utf8");

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-orient", "pi", "missing", "updated"],
          // The pre-group installation gains the required shared skill at
          // the destination its records already use.
          ["seams-review", "pi", "required", "updated"],
        ],
      );
      assert.deepEqual(
        report.kept.map((e) => [e.skill, e.agent, e.state]),
        [["seams-work", "pi", "modified"]],
      );
      assert.equal(report.metaUpdated, true);

      // The missing copy came back with the version 2 content.
      const installed = path.join(project, ".agents", "skills", "seams-orient");
      assert.equal(skillFolderHash(installed), skillFolderHash(path.join(FIXTURE_V2, "seams-orient")));
      // The modified copy was never passed to the library.
      assert.equal(readFileSync(work, "utf8"), workBefore);

      // The metadata carries the new hash, version, and package version.
      const meta = readMeta(project, "project");
      const orient = meta.skills["seams-orient"];
      assert.equal(orient.hash, skillFolderHash(path.join(FIXTURE_V2, "seams-orient")));
      assert.equal(orient.version, "2.0");
      assert.deepEqual(orient.agents, ["pi"]);
      assert.equal(meta.packageVersion, meta.packageVersion); // present
      assert.ok(typeof meta.packageVersion === "string" && meta.packageVersion.length > 0);
      const workRecord = meta.skills["seams-work"];
      assert.equal(workRecord.hash, skillFolderHash(path.join(FIXTURE_V1, "seams-work")));
      // The backfilled required skill is recorded at the bundled version.
      assert.equal(meta.skills["seams-review"].hash, skillFolderHash(path.join(FIXTURE_V2, "seams-review")));
      assert.deepEqual(Object.keys(meta.skills).sort(), ["seams-orient", "seams-review", "seams-work"]);
      assert.equal(meta.groups, undefined, "a pre-group installation keeps its absence");

      // A second check against v2: the repair worked, the edit survives, and
      // the backfilled skill is ok.
      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        after.entries.map((e) => [e.skill, e.state]),
        [
          ["seams-orient", "ok"],
          ["seams-review", "ok"],
          ["seams-work", "modified"],
        ],
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("updates an outdated copy and records the new bundled hash and version", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.reason, t.action]),
        [
          ["seams-orient", "outdated", "updated"],
          ["seams-review", "required", "updated"],
        ],
      );
      assert.deepEqual(report.kept, []);
      assert.equal(report.metaUpdated, true);

      const meta = readMeta(project, "project");
      assert.equal(meta.skills["seams-orient"].hash, skillFolderHash(path.join(FIXTURE_V2, "seams-orient")));
      assert.equal(meta.skills["seams-orient"].version, "2.0");
      // seams-work was already current: its record is untouched.
      assert.equal(meta.skills["seams-work"].version, "1.0");
      // The backfilled required skill is recorded too.
      assert.equal(meta.skills["seams-review"].version, "1.0");

      // The next update has nothing to do and rewrites no metadata.
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const before = readFileSync(metaFile, "utf8");
      const again = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(again.targets, []);
      assert.equal(again.metaUpdated, false);
      assert.equal(readFileSync(metaFile, "utf8"), before);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("never passes a divergent copy to the library", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const installed = path.join(project, ".agents", "skills", "seams-orient", "SKILL.md");
      writeFileSync(installed, readFileSync(installed, "utf8") + "\n<!-- hand edit -->\n");
      const before = readFileSync(installed, "utf8");
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const metaBefore = readFileSync(metaFile, "utf8");

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.kept.map((e) => [e.skill, e.state]),
        [["seams-orient", "divergent"]],
      );
      // The divergent copy is never passed to the library, but the required
      // shared skill is still backfilled at the recorded destination.
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [["seams-review", "pi", "required", "updated"]],
      );
      assert.equal(report.metaUpdated, true);
      assert.equal(readFileSync(installed, "utf8"), before);
      const metaAfter = readMeta(project, "project");
      assert.equal(
        metaAfter.skills["seams-orient"].hash,
        (JSON.parse(metaBefore) as { skills: { "seams-orient": { hash: string } } }).skills["seams-orient"].hash,
        "the divergent copy's record is untouched",
      );
      assert.ok(metaAfter.skills["seams-review"], "the required skill is recorded");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("leaves unmanaged copies alone and reports them", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const stray = path.join(project, ".claude", "skills", "seams-legacy");
      mkdirSync(path.dirname(stray), { recursive: true });
      cpSync(path.join(FIXTURE_V1, "seams-work"), stray, { recursive: true });
      const strayBefore = readFileSync(path.join(stray, "SKILL.md"), "utf8");

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.kept.map((e) => [e.skill, e.agent, e.state]),
        [["seams-legacy", "claude-code", "unmanaged"]],
      );
      assert.equal(readFileSync(path.join(stray, "SKILL.md"), "utf8"), strayBefore);
      assert.ok(existsSync(stray), "the stray copy still exists");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("adopts an unmanaged copy identical to the bundle without writing files", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const stray = path.join(project, ".claude", "skills", "seams-orient");
      mkdirSync(path.dirname(stray), { recursive: true });
      cpSync(path.join(FIXTURE_V1, "seams-orient"), stray, { recursive: true });
      const strayBefore = readFileSync(path.join(stray, "SKILL.md"), "utf8");
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const metaBefore = readFileSync(metaFile, "utf8");

      // A dry run plans the adoption and writes nothing, not even the metadata.
      const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1, dryRun: true });
      assert.deepEqual(
        dry.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [["seams-orient", "claude-code", "adoptable", "planned"]],
      );
      assert.equal(dry.kept.length, 0);
      assert.equal(dry.metaUpdated, false);
      assert.equal(readFileSync(metaFile, "utf8"), metaBefore);

      // The real run records the destination in the metadata and rewrites no
      // skill file: the copy is already byte-identical to the bundle.
      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [["seams-orient", "claude-code", "adoptable", "adopted"]],
      );
      assert.equal(report.kept.length, 0);
      assert.equal(report.metaUpdated, true);
      assert.equal(readFileSync(path.join(stray, "SKILL.md"), "utf8"), strayBefore);
      const meta = JSON.parse(readFileSync(metaFile, "utf8"));
      assert.deepEqual(meta.skills["seams-orient"].agents, ["claude-code", "pi"]);
      assert.equal(meta.skills["seams-orient"].hash, skillFolderHash(path.join(FIXTURE_V1, "seams-orient")));

      // The next check reports both copies ok.
      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        after.entries.filter((e) => e.skill === "seams-orient").map((e) => [e.agent, e.state]),
        [["claude-code", "ok"], ["pi", "ok"]],
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("adopts identical copies into a fresh metadata file", async () => {
    // The lost-metadata-file case: nothing is recorded, but the copies on
    // disk are byte-identical to the running bundle, so update adopts them
    // into a metadata file that did not exist.
    const project = tempProject();
    try {
      mkdirSync(path.join(project, ".agents", "skills"), { recursive: true });
      cpSync(
        path.join(FIXTURE_V1, "seams-orient"),
        path.join(project, ".agents", "skills", "seams-orient"),
        { recursive: true },
      );

      const before = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        before.entries.map((e) => [e.skill, e.agent, e.state]),
        [
          ["seams-orient", "codex", "adoptable"],
          ["seams-orient", "pi", "adoptable"],
        ],
      );

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.equal(report.metaUpdated, true);
      assert.deepEqual(
        report.targets.map((t) => [t.agent, t.reason, t.action]),
        [
          ["codex", "adoptable", "adopted"],
          ["pi", "adoptable", "adopted"],
        ],
      );
      const meta = JSON.parse(
        readFileSync(path.join(project, ".agents", "seams-skills.json"), "utf8"),
      );
      assert.deepEqual(meta.skills["seams-orient"].agents, ["codex", "pi"]);
      assert.equal(meta.skills["seams-orient"].mode, "copy");

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.equal(after.entries.every((e) => e.state === "ok"), true);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("refreshes the recorded copies and adopts an identical copy in the same run", async () => {
    // The record holds the v1 hash while claude's stray matches the v2 bundle:
    // repairing pi's outdated copy moves the record to v2 first, so the
    // adoption guard passes in the same run.
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const stray = path.join(project, ".claude", "skills", "seams-orient");
      mkdirSync(path.dirname(stray), { recursive: true });
      cpSync(path.join(FIXTURE_V2, "seams-orient"), stray, { recursive: true });

      // The dry run plans both the refresh and the adoption, because the
      // refresh is what lets the real run's guard pass.
      const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2, dryRun: true });
      assert.deepEqual(
        dry.targets.map((t) => [t.agent, t.reason, t.action]),
        [
          ["claude-code", "adoptable", "planned"],
          ["pi", "outdated", "planned"],
          ["pi", "required", "planned"],
        ],
      );

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.targets.map((t) => [t.agent, t.reason, t.action]),
        [
          ["claude-code", "adoptable", "adopted"],
          ["pi", "outdated", "updated"],
          ["pi", "required", "updated"],
        ],
      );
      assert.equal(report.kept.length, 0);

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.equal(after.entries.every((e) => e.state === "ok"), true);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("counts a planned refresh as done when a dry run judges an adoption's layout", async () => {
    // Review regression (roborev 2682, finding 1): the record says symlink
    // mode, the shared canonical folder is outdated, and claude's adoptable
    // symlink points at a byte-identical copy of the newer bundle elsewhere.
    // The plan refreshes the canonical folder, so the dry run judges the
    // post-refresh layout and plans the same adoption the real run does.
    const project = tempProject();
    try {
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "symlink",
        agents: ["pi"],
        sourceDir: FIXTURE_V1,
      });
      const stash = path.join(project, "stash", "seams-orient");
      mkdirSync(path.dirname(stash), { recursive: true });
      cpSync(path.join(FIXTURE_V2, "seams-orient"), stash, { recursive: true });
      mkdirSync(path.join(project, ".claude", "skills"), { recursive: true });
      symlinkSync(stash, path.join(project, ".claude", "skills", "seams-orient"));

      const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2, dryRun: true });
      assert.deepEqual(
        dry.targets.map((t) => [t.agent, t.reason, t.action]),
        [
          ["claude-code", "adoptable", "planned"],
          ["pi", "outdated", "planned"],
          ["pi", "required", "planned"],
        ],
      );

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.targets.map((t) => [t.agent, t.reason, t.action]),
        [
          ["claude-code", "adoptable", "adopted"],
          ["pi", "outdated", "updated"],
          ["pi", "required", "updated"],
        ],
      );

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.equal(after.entries.every((e) => e.state === "ok"), true);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("does not adopt an identical copy while the record holds an older hash", async () => {
    // pi's copy is hand-edited, so the record cannot move to the v2 hash, and
    // adopting claude's identical copy would relabel pi's copy as modified.
    // The adoption is skipped with the reason, and the stray stays adoptable.
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const installed = path.join(project, ".agents", "skills", "seams-orient", "SKILL.md");
      writeFileSync(installed, readFileSync(installed, "utf8") + "\n<!-- hand edit -->\n");
      const stray = path.join(project, ".claude", "skills", "seams-orient");
      mkdirSync(path.dirname(stray), { recursive: true });
      cpSync(path.join(FIXTURE_V2, "seams-orient"), stray, { recursive: true });
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const metaBefore = readFileSync(metaFile, "utf8");

      // The dry run plans the same skip: a plan never promises an adoption
      // the real run would not do. The required shared skill is planned too.
      const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2, dryRun: true });
      assert.deepEqual(
        dry.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-orient", "claude-code", "adoptable", "skipped"],
          ["seams-review", "pi", "required", "planned"],
        ],
      );
      assert.match(
        dry.targets[0].detail ?? "",
        /the recorded copy of this skill is not at the bundled version; reconcile it first/,
      );

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      const adopt = report.targets.find((t) => t.reason === "adoptable");
      assert.deepEqual(
        [adopt?.skill, adopt?.agent, adopt?.action],
        ["seams-orient", "claude-code", "skipped"],
      );
      assert.match(
        adopt?.detail ?? "",
        /the recorded copy of this skill is not at the bundled version; reconcile it first/,
      );
      // The orient record is untouched: pi's copy stays a repair-or-reconcile
      // candidate, and claude's copy stays adoptable for a later run. The
      // required shared skill is still recorded, so only its record is new.
      const metaAfter = JSON.parse(readFileSync(metaFile, "utf8")) as {
        skills: Record<string, { hash: string }>; groups?: string[];
      };
      const metaOld = JSON.parse(metaBefore) as { skills: Record<string, { hash: string }>; groups?: string[] };
      assert.deepEqual(metaAfter.skills["seams-orient"], metaOld.skills["seams-orient"]);
      assert.deepEqual(Object.keys(metaAfter.skills).sort(), ["seams-orient", "seams-review", "seams-work"]);
      assert.deepEqual(metaAfter.groups, metaOld.groups, "the recorded selection is untouched");
      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        after.entries.filter((e) => e.skill === "seams-orient").map((e) => [e.agent, e.state]),
        [["claude-code", "adoptable"], ["pi", "divergent"]],
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("adopts a lost symlink-mode install by inferring the mode from the layout", async () => {
    // Review regression (roborev 2678, finding 1): the metadata file is lost
    // after a symlink-mode install, and the copies on disk are byte-identical
    // to the bundle. Adoption records the layout it finds, not a default:
    // claude's copy is a symlink, so recording copy mode would relabel it
    // missing on the next check and let a later update rewrite it. The
    // record says symlink mode, and every copy lands ok.
    const project = tempProject();
    try {
      const canonical = path.join(project, ".agents", "skills", "seams-orient");
      mkdirSync(path.dirname(canonical), { recursive: true });
      cpSync(path.join(FIXTURE_V1, "seams-orient"), canonical, { recursive: true });
      mkdirSync(path.join(project, ".claude", "skills"), { recursive: true });
      const link = path.join(project, ".claude", "skills", "seams-orient");
      symlinkSync(canonical, link);
      const contentBefore = readFileSync(path.join(canonical, "SKILL.md"), "utf8");

      const before = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        before.entries.map((e) => [e.agent, e.state]),
        [["claude-code", "adoptable"], ["codex", "adoptable"], ["pi", "adoptable"]],
      );

      const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1, dryRun: true });
      assert.deepEqual(
        dry.targets.map((t) => [t.agent, t.reason, t.action]),
        [
          ["claude-code", "adoptable", "planned"],
          ["codex", "adoptable", "planned"],
          ["pi", "adoptable", "planned"],
        ],
      );

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        report.targets.map((t) => [t.agent, t.reason, t.action]),
        [
          ["claude-code", "adoptable", "adopted"],
          ["codex", "adoptable", "adopted"],
          ["pi", "adoptable", "adopted"],
        ],
      );
      assert.equal(report.metaUpdated, true);
      assert.equal(lstatSync(link).isSymbolicLink(), true);
      assert.equal(readFileSync(path.join(canonical, "SKILL.md"), "utf8"), contentBefore);
      const meta = readMeta(project, "project");
      assert.equal(meta.skills["seams-orient"].mode, "symlink");
      assert.deepEqual(meta.skills["seams-orient"].agents, ["claude-code", "codex", "pi"]);

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.equal(after.entries.every((e) => e.state === "ok"), true);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("does not adopt a copy whose layout does not match the record's mode", async () => {
    // Review regression (roborev 2678, finding 1): the record says symlink
    // mode, and claude has a stray real folder where the symlink would sit.
    // Adopting it would relabel the folder missing on the next check and let
    // a later update convert it, so the adoption waits with a reason and the
    // folder stays adoptable. A plain install converts a byte-identical
    // folder losslessly, which is the reason's way out.
    const project = tempProject();
    try {
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "symlink",
        agents: ["pi"],
        sourceDir: FIXTURE_V1,
      });
      const stray = path.join(project, ".claude", "skills", "seams-orient");
      mkdirSync(path.dirname(stray), { recursive: true });
      cpSync(path.join(FIXTURE_V1, "seams-orient"), stray, { recursive: true });
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const metaBefore = readFileSync(metaFile, "utf8");

      const before = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        before.entries.filter((e) => e.skill === "seams-orient").map((e) => [e.agent, e.state]),
        [["claude-code", "adoptable"], ["pi", "ok"]],
      );

      // The dry run plans the same skip, so the plan never promises an
      // adoption the real run would not do.
      const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1, dryRun: true });
      assert.deepEqual(
        dry.targets.map((t) => [t.agent, t.reason, t.action]),
        [["claude-code", "adoptable", "skipped"]],
      );
      assert.match(
        dry.targets[0].detail ?? "",
        /the copy's layout does not match the install mode seams would record; run seams skills install to convert it/,
      );

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        report.targets.map((t) => [t.agent, t.reason, t.action]),
        [["claude-code", "adoptable", "skipped"]],
      );
      assert.equal(report.kept.length, 0);
      // The record is untouched: pi keeps its symlink-mode record, and
      // claude's folder stays adoptable for a converting install.
      assert.equal(readFileSync(metaFile, "utf8"), metaBefore);
      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        after.entries.filter((e) => e.skill === "seams-orient").map((e) => [e.agent, e.state]),
        [["claude-code", "adoptable"], ["pi", "ok"]],
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("never targets a modified shared folder, even when an agent's link is missing", async () => {
    // Review regression (roborev 2576, finding 1): with the shared folder
    // hand-edited and claude's link deleted, the link check must not turn
    // the copy into a repair target — the library would rewrite the shared
    // folder and lose the edits.
    const linked = tempProject();
    try {
      await installSkills({
        cwd: linked,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code", "pi"],
        sourceDir: FIXTURE_V1,
      });
      const canonical = path.join(linked, ".agents", "skills", "seams-orient", "SKILL.md");
      writeFileSync(canonical, readFileSync(canonical, "utf8") + "\n<!-- hand edit -->\n");
      rmSync(path.join(linked, ".claude", "skills", "seams-orient"));
      const before = readFileSync(canonical, "utf8");
      const metaFile = path.join(linked, ".agents", "seams-skills.json");
      const metaBefore = readFileSync(metaFile, "utf8");

      const check = await checkSkills({ cwd: linked, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        check.entries.map((e) => [e.skill, e.agent, e.state]),
        [
          ["seams-orient", "claude-code", "divergent"],
          ["seams-orient", "pi", "divergent"],
          ["seams-work", "claude-code", "ok"],
          ["seams-work", "pi", "ok"],
        ],
      );
      const update = await updateSkills({ cwd: linked, scope: "project", sourceDir: FIXTURE_V2 });
      // The edited shared folder is never a target, but the required shared
      // skill is backfilled at the destination both records already use.
      assert.deepEqual(
        update.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-review", "claude-code", "required", "updated"],
          ["seams-review", "pi", "required", "updated"],
        ],
      );
      assert.equal(update.metaUpdated, true);
      assert.equal(readFileSync(canonical, "utf8"), before, "the hand edit survives");
      const metaAfter = JSON.parse(readFileSync(metaFile, "utf8")) as {
        skills: Record<string, { hash: string }>; groups?: string[];
      };
      const metaOld = JSON.parse(metaBefore) as { skills: Record<string, { hash: string }>; groups?: string[] };
      assert.deepEqual(metaAfter.skills["seams-orient"], metaOld.skills["seams-orient"]);
      assert.deepEqual(metaAfter.skills["seams-work"], metaOld.skills["seams-work"]);
      assert.deepEqual(Object.keys(metaAfter.skills).sort(), ["seams-orient", "seams-review", "seams-work"]);
      assert.ok(
        !existsSync(path.join(linked, ".claude", "skills", "seams-orient")),
        "the link stays missing",
      );
    } finally {
      rmSync(linked, { recursive: true, force: true });
    }
  });

  it("keeps a modified real folder at a symlink's link path", async () => {
    // Review regression (roborev 2576, finding 2): a hand-copied folder
    // with edits sitting where claude's symlink belongs must not be
    // classified missing, or update would let the library replace it with
    // a symlink and lose the changes.
    const linked = tempProject();
    try {
      await installSkills({
        cwd: linked,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code"],
        sourceDir: FIXTURE_V1,
      });
      const link = path.join(linked, ".claude", "skills", "seams-orient");
      rmSync(link);
      cpSync(path.join(FIXTURE_V1, "seams-orient"), link, { recursive: true });
      writeFileSync(
        path.join(link, "SKILL.md"),
        readFileSync(path.join(link, "SKILL.md"), "utf8") + "\n<!-- hand edit -->\n",
      );
      const before = readFileSync(path.join(link, "SKILL.md"), "utf8");
      const metaFile = path.join(linked, ".agents", "seams-skills.json");
      const metaBefore = readFileSync(metaFile, "utf8");

      const check = await checkSkills({ cwd: linked, scope: "project", sourceDir: FIXTURE_V1 });
      const claude = check.entries.find((e) => e.agent === "claude-code");
      assert.equal(claude?.state, "modified");
      assert.equal(claude?.path, link);
      assert.equal(claude?.installedHash, skillFolderHash(link));

      const update = await updateSkills({ cwd: linked, scope: "project", sourceDir: FIXTURE_V2 });
      // The modified folder at the link path is never a target, but the
      // required shared skill is backfilled at the recorded destination.
      assert.deepEqual(
        update.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [["seams-review", "claude-code", "required", "updated"]],
      );
      assert.equal(update.metaUpdated, true);
      assert.equal(readFileSync(path.join(link, "SKILL.md"), "utf8"), before);
      const metaAfter = JSON.parse(readFileSync(metaFile, "utf8")) as {
        skills: Record<string, { hash: string }>; groups?: string[];
      };
      const metaOld = JSON.parse(metaBefore) as { skills: Record<string, { hash: string }>; groups?: string[] };
      assert.deepEqual(metaAfter.skills["seams-orient"], metaOld.skills["seams-orient"]);
    } finally {
      rmSync(linked, { recursive: true, force: true });
    }
  });

  it("converts a byte-identical real folder at the link path back into the symlink", async () => {
    const linked = tempProject();
    try {
      await installSkills({
        cwd: linked,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code"],
        sourceDir: FIXTURE_V1,
      });
      const link = path.join(linked, ".claude", "skills", "seams-orient");
      rmSync(link);
      cpSync(path.join(linked, ".agents", "skills", "seams-orient"), link, { recursive: true });

      const check = await checkSkills({ cwd: linked, scope: "project", sourceDir: FIXTURE_V1 });
      assert.equal(check.entries.find((e) => e.skill === "seams-orient")?.state, "missing");
      assert.equal(check.entries.find((e) => e.skill === "seams-orient")?.path, link);

      const update = await updateSkills({ cwd: linked, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        update.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [["seams-orient", "claude-code", "missing", "updated"]],
      );
      assert.ok(lstatSync(link).isSymbolicLink(), "the folder became the symlink again");
      assert.equal(
        skillFolderHash(path.join(linked, ".agents", "skills", "seams-orient")),
        skillFolderHash(path.join(FIXTURE_V1, "seams-orient")),
      );
    } finally {
      rmSync(linked, { recursive: true, force: true });
    }
  });

  it("never reports a tracked location as unmanaged, whatever its frontmatter claims", async () => {
    // Review regression (roborev 2576, finding 3): the library's listing
    // names skills by SKILL.md frontmatter, so a tracked copy with an
    // edited frontmatter name must not show up as unmanaged too.
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const skill = path.join(project, ".agents", "skills", "seams-work", "SKILL.md");
      writeFileSync(
        skill,
        readFileSync(skill, "utf8").replace("name: seams-work", "name: seams-renamed"),
      );

      const report = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        report.entries.filter((e) => e.state === "unmanaged"),
        [],
      );
      assert.equal(report.entries.find((e) => e.skill === "seams-work")?.state, "modified");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("repairs a missing symlink without touching the healthy canonical copy", async () => {
    const linked = tempProject();
    try {
      await installSkills({
        cwd: linked,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code", "pi"],
        sourceDir: FIXTURE_V1,
      });
      rmSync(path.join(linked, ".claude", "skills", "seams-orient"));

      const report = await updateSkills({ cwd: linked, scope: "project", sourceDir: FIXTURE_V1 });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [["seams-orient", "claude-code", "missing", "updated"]],
      );
      assert.ok(lstatSync(path.join(linked, ".claude", "skills", "seams-orient")).isSymbolicLink());
      // The canonical copies were never rewritten.
      assert.equal(
        skillFolderHash(path.join(linked, ".agents", "skills", "seams-work")),
        skillFolderHash(path.join(FIXTURE_V1, "seams-work")),
      );
    } finally {
      rmSync(linked, { recursive: true, force: true });
    }
  });

  it("dry run plans the updates and writes nothing", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      rmSync(path.join(project, ".agents", "skills", "seams-orient"), { recursive: true });
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const metaBefore = readFileSync(metaFile, "utf8");
      const work = path.join(project, ".agents", "skills", "seams-work", "SKILL.md");
      const workBefore = readFileSync(work, "utf8");

      const report = await updateSkills({
        cwd: project,
        scope: "project",
        sourceDir: FIXTURE_V2,
        dryRun: true,
      });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.reason, t.action]),
        [
          ["seams-orient", "missing", "planned"],
          ["seams-review", "required", "planned"],
        ],
      );
      assert.equal(report.metaUpdated, false);
      assert.ok(!existsSync(path.join(project, ".agents", "skills", "seams-orient")));
      assert.equal(readFileSync(metaFile, "utf8"), metaBefore);
      assert.equal(readFileSync(work, "utf8"), workBefore);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  // Windows does not enforce read-only directory modes.
  it("a failed update keeps the old copies and leaves the metadata un-updated", { skip: process.platform === "win32" }, async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      // A missing copy whose parent directory is read-only: the library
      // cannot create the destination, so the target fails while the healthy
      // copy and the metadata stay as they were.
      const skillsDir = path.join(project, ".agents", "skills");
      rmSync(path.join(skillsDir, "seams-orient"), { recursive: true });
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const metaBefore = readFileSync(metaFile, "utf8");
      chmodSync(skillsDir, 0o555);
      try {
        const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
        assert.deepEqual(
          report.targets.map((t) => [t.skill, t.reason, t.action]),
          [
            ["seams-orient", "missing", "failed"],
            // The backfill of the required shared skill fails with the same
            // read-only destination, and nothing is recorded.
            ["seams-review", "required", "failed"],
          ],
        );
        assert.equal(typeof report.targets[0].code, "string");
        assert.equal(report.metaUpdated, false);
        assert.ok(!existsSync(path.join(skillsDir, "seams-orient")), "the copy stays missing");
        assert.equal(
          skillFolderHash(path.join(skillsDir, "seams-work")),
          skillFolderHash(path.join(FIXTURE_V1, "seams-work")),
          "the old copy is intact",
        );
        assert.equal(readFileSync(metaFile, "utf8"), metaBefore);
      } finally {
        chmodSync(skillsDir, 0o755);
      }
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("makes no network calls and disables telemetry", async () => {
    const project = tempProject();
    await installFixture(project, FIXTURE_V1);
    const calls: unknown[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (...args: unknown[]) => {
      calls.push(args);
      throw new Error("network disabled in test");
    }) as typeof fetch;
    try {
      await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.equal(process.env.DISABLE_TELEMETRY, "1");
      assert.deepEqual(calls, []);
      assert.equal(
        skillFolderHash(path.join(project, ".agents", "skills", "seams-orient")),
        skillFolderHash(path.join(FIXTURE_V2, "seams-orient")),
      );
    } finally {
      globalThis.fetch = originalFetch;
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe("update preserves the recorded selection and backfills the required skill", () => {
  /** Rewrite the metadata file at `metaFile` without its `groups` field. */
  function stripGroups(metaFile: string): void {
    const legacy = JSON.parse(readFileSync(metaFile, "utf8")) as Record<string, unknown>;
    delete legacy.groups;
    writeFileSync(metaFile, JSON.stringify(legacy, null, 2) + "\n");
  }

  /**
   * A bundle like version 1 (the pre-group fixture skills) plus the required
   * shared skill, so a legacy installation can be updated without any other
   * skill changing.
   */
  function legacyBundle(): string {
    const dir = mkdtempSync(path.join(tmpdir(), "seams-legacy-bundle-"));
    cpSync(FIXTURE_V1, dir, { recursive: true });
    cpSync(path.join(FIXTURE_V2, "seams-review"), path.join(dir, "seams-review"), {
      recursive: true,
    });
    return dir;
  }

  it("adds only the required shared skill to a legacy installation and keeps its absence", async () => {
    const project = tempProject();
    const bundle = legacyBundle();
    try {
      await installFixture(project, FIXTURE_V1);
      stripGroups(path.join(project, ".agents", "seams-skills.json"));
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const before = readFileSync(metaFile, "utf8");

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: bundle });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [["seams-review", "pi", "required", "updated"]],
      );
      assert.deepEqual(report.kept, []);
      assert.equal(report.metaUpdated, true);

      const meta = readMeta(project, "project");
      // Exactly one skill joins the records, and the pre-group installation
      // keeps the field's absence instead of gaining a selection value.
      assert.deepEqual(Object.keys(meta.skills).sort(), ["seams-orient", "seams-review", "seams-work"]);
      assert.equal(meta.groups, undefined);
      // No destination is invented: nothing appears for an agent no record
      // names.
      assert.ok(!existsSync(path.join(project, ".claude", "skills", "seams-review")));

      // The next update has nothing to do and rewrites no metadata.
      const afterFile = readFileSync(metaFile, "utf8");
      const again = await updateSkills({ cwd: project, scope: "project", sourceDir: bundle });
      assert.deepEqual(again.targets, []);
      assert.equal(again.metaUpdated, false);
      assert.equal(readFileSync(metaFile, "utf8"), afterFile);

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: bundle });
      assert.equal(after.entries.every((e) => e.state === "ok"), true);
    } finally {
      rmSync(project, { recursive: true, force: true });
      rmSync(bundle, { recursive: true, force: true });
    }
  });

  it("keeps a fresh docs-only selection exactly and adds no workflow skill", async () => {
    const project = tempProject();
    try {
      await installSkills({ cwd: project, scope: "project", mode: "copy", agents: ["pi"], groups: ["docs"] });
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const before = readFileSync(metaFile, "utf8");

      const report = await updateSkills({ cwd: project, scope: "project" });
      assert.deepEqual(report.targets, []);
      assert.deepEqual(report.kept, []);
      assert.equal(report.metaUpdated, false);
      assert.equal(readFileSync(metaFile, "utf8"), before, "nothing changed at all");

      const meta = readMeta(project, "project");
      assert.deepEqual(meta.groups, ["docs"]);
      assert.ok(meta.skills["seams-review"], "the shared skill is part of the selection");
      assert.equal(meta.skills["seams-route"], undefined, "no workflow skill is recorded");
      assert.equal(meta.skills["seams-work"], undefined, "no workflow skill is recorded");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("keeps a fresh workflow-only selection exactly and adds no documentation skill", async () => {
    const project = tempProject();
    try {
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        groups: ["workflow"],
      });
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const before = readFileSync(metaFile, "utf8");

      const report = await updateSkills({ cwd: project, scope: "project" });
      assert.deepEqual(report.targets, []);
      assert.deepEqual(report.kept, []);
      assert.equal(report.metaUpdated, false);
      assert.equal(readFileSync(metaFile, "utf8"), before, "nothing changed at all");

      const meta = readMeta(project, "project");
      assert.deepEqual(meta.groups, ["workflow"]);
      assert.ok(meta.skills["seams-review"], "the shared skill is part of the selection");
      assert.equal(meta.skills["seams-overview"], undefined, "no docs skill is recorded");
      assert.equal(meta.skills["seams-plan"], undefined, "no docs skill is recorded");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("keeps a combined selection full-compatible and an explicit selection custom", async () => {
    const combined = tempProject();
    const custom = tempProject();
    try {
      await installSkills({ cwd: combined, scope: "project", mode: "copy", agents: ["pi"], groups: ["docs", "workflow"] });
      const combinedReport = await updateSkills({ cwd: combined, scope: "project" });
      assert.deepEqual(combinedReport.targets, []);
      assert.deepEqual(combinedReport.kept, []);
      assert.equal(combinedReport.metaUpdated, false);
      const combinedMeta = readMeta(combined, "project");
      assert.deepEqual(combinedMeta.groups, ["docs", "workflow"]);

      await installSkills({ cwd: custom, scope: "project", mode: "copy", agents: ["pi"], skills: ["seams-orient"] });
      const customReport = await updateSkills({ cwd: custom, scope: "project" });
      // An empty custom selection still counts as a non-empty installation:
      // the required shared skills it lacks are added, and the selection
      // stays custom.
      assert.deepEqual(
        customReport.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-quickstart", "pi", "required", "updated"],
          ["seams-review", "pi", "required", "updated"],
        ],
      );
      const customMeta = readMeta(custom, "project");
      assert.deepEqual(customMeta.groups, [], "the custom selection stays empty");
      assert.deepEqual(Object.keys(customMeta.skills).sort(), [
        "seams-orient",
        "seams-quickstart",
        "seams-review",
      ]);
    } finally {
      rmSync(combined, { recursive: true, force: true });
      rmSync(custom, { recursive: true, force: true });
    }
  });

  it("an installation with no recorded skills gains nothing", async () => {
    const emptyFile = tempProject();
    const noFile = tempProject();
    try {
      // An existing metadata file with no records: nothing is added, and the
      // file is not rewritten.
      const metaFile = path.join(emptyFile, ".agents", "seams-skills.json");
      mkdirSync(path.dirname(metaFile), { recursive: true });
      writeFileSync(
        metaFile,
        JSON.stringify({
          schemaVersion: 1,
          package: "@grrrck/seams",
          packageVersion: "0.0.0",
          scope: "project",
          skills: {},
        }) + "\n",
      );
      const before = readFileSync(metaFile, "utf8");
      const report = await updateSkills({ cwd: emptyFile, scope: "project" });
      assert.deepEqual(report.targets, []);
      assert.deepEqual(report.kept, []);
      assert.equal(report.metaUpdated, false);
      assert.equal(readFileSync(metaFile, "utf8"), before);

      // No metadata file at all: update writes nothing and creates none.
      const noReport = await updateSkills({ cwd: noFile, scope: "project" });
      assert.deepEqual(noReport.targets, []);
      assert.deepEqual(noReport.kept, []);
      assert.equal(noReport.metaUpdated, false);
      assert.ok(!existsSync(path.join(noFile, ".agents", "seams-skills.json")));
    } finally {
      rmSync(emptyFile, { recursive: true, force: true });
      rmSync(noFile, { recursive: true, force: true });
    }
  });

  it("backfills at every recorded agent's destination", async () => {
    const project = tempProject();
    try {
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code", "pi"],
        skills: ["seams-orient"],
        sourceDir: FIXTURE_V1,
      });

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-orient", "claude-code", "outdated", "updated"],
          ["seams-orient", "pi", "outdated", "updated"],
          ["seams-review", "claude-code", "required", "updated"],
          ["seams-review", "pi", "required", "updated"],
        ],
      );
      assert.ok(existsSync(path.join(project, ".agents", "skills", "seams-review", "SKILL.md")));
      assert.ok(
        lstatSync(path.join(project, ".claude", "skills", "seams-review")).isSymbolicLink(),
      );
      const meta = readMeta(project, "project");
      assert.deepEqual(meta.skills["seams-review"].agents.sort(), ["claude-code", "pi"]);
      assert.equal(meta.skills["seams-review"].mode, "symlink");

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.equal(after.entries.every((e) => e.state === "ok"), true);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("a dry run plans the backfill and writes nothing", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const metaFile = path.join(project, ".agents", "seams-skills.json");
      const before = readFileSync(metaFile, "utf8");

      const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2, dryRun: true });
      assert.deepEqual(
        dry.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-orient", "pi", "outdated", "planned"],
          ["seams-review", "pi", "required", "planned"],
        ],
      );
      assert.equal(dry.metaUpdated, false);
      assert.ok(!existsSync(path.join(project, ".agents", "skills", "seams-review")));
      assert.equal(readFileSync(metaFile, "utf8"), before);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("adopts a byte-identical copy of the required skill without writing files", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const dest = path.join(project, ".agents", "skills", "seams-review");
      cpSync(path.join(FIXTURE_V2, "seams-review"), dest, { recursive: true });
      const before = readFileSync(path.join(dest, "SKILL.md"), "utf8");

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      // The outdated recorded copy is updated as before; the identical copy
      // of the required skill is untracked, so it is adopted like any other
      // adoptable copy: recorded, with no file written.
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-orient", "pi", "outdated", "updated"],
          ["seams-review", "codex", "adoptable", "adopted"],
          ["seams-review", "pi", "adoptable", "adopted"],
        ],
      );
      assert.equal(report.metaUpdated, true);
      assert.equal(readFileSync(path.join(dest, "SKILL.md"), "utf8"), before);
      const meta = readMeta(project, "project");
      assert.deepEqual(meta.skills["seams-review"].agents.sort(), ["codex", "pi"]);
      assert.equal(meta.skills["seams-review"].hash, skillFolderHash(path.join(FIXTURE_V2, "seams-review")));
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("keeps a differing copy of the required skill for manual reconciliation", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const dest = path.join(project, ".agents", "skills", "seams-review");
      cpSync(path.join(FIXTURE_V2, "seams-review"), dest, { recursive: true });
      const file = path.join(dest, "SKILL.md");
      writeFileSync(file, readFileSync(file, "utf8") + "\n<!-- hand edit -->\n");
      const before = readFileSync(file, "utf8");

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      // The outdated recorded copy is updated as before; the differing copy
      // of the required skill is kept for manual reconciliation and nothing
      // is recorded for it.
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.reason, t.action]),
        [["seams-orient", "outdated", "updated"]],
      );
      assert.deepEqual(
        report.kept.map((e) => [e.skill, e.agent, e.state]),
        [
          ["seams-review", "codex", "unmanaged"],
          ["seams-review", "pi", "unmanaged"],
        ],
      );
      assert.equal(report.metaUpdated, true);
      assert.equal(readFileSync(file, "utf8"), before, "the copy was not touched");
      const meta = readMeta(project, "project");
      assert.equal(meta.skills["seams-review"], undefined, "nothing was recorded for the differing copy");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("backs one mode for a mixed-mode installation and leaves every copy ok", async () => {
    // Review regression (roborev 2700, finding 1): records in mixed modes
    // must not leave the skill's single-mode record describing one agent's
    // copy wrongly. The tie between the two modes prefers copy mode.
    const project = tempProject();
    try {
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code"],
        skills: ["seams-orient"],
        sourceDir: FIXTURE_V1,
      });
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        skills: ["seams-work"],
        sourceDir: FIXTURE_V1,
      });

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-orient", "claude-code", "outdated", "updated"],
          ["seams-review", "claude-code", "required", "updated"],
          ["seams-review", "pi", "required", "updated"],
        ],
      );
      const meta = readMeta(project, "project");
      assert.equal(meta.skills["seams-review"].mode, "copy");
      assert.deepEqual(meta.skills["seams-review"].agents.sort(), ["claude-code", "pi"]);

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        after.entries.filter((e) => e.skill === "seams-review").map((e) => [e.agent, e.state]),
        [["claude-code", "ok"], ["pi", "ok"]],
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("backs one destination when one agent's records mix modes", async () => {
    // Review regression (roborev 2700, finding 1): one agent recorded in two
    // modes gets one destination in one mode, not two installs that fight
    // over the record's single mode field.
    const project = tempProject();
    try {
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["claude-code"],
        skills: ["seams-orient"],
        sourceDir: FIXTURE_V1,
      });
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code"],
        skills: ["seams-work"],
        sourceDir: FIXTURE_V1,
      });

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.reason, t.action]),
        [
          ["seams-orient", "outdated", "updated"],
          ["seams-review", "required", "updated"],
        ],
      );
      const meta = readMeta(project, "project");
      assert.equal(meta.skills["seams-review"].mode, "copy");
      assert.deepEqual(meta.skills["seams-review"].agents, ["claude-code"]);
      // Exactly one destination: the copy sits in claude's own directory and
      // no canonical copy was created for a second mode.
      assert.ok(existsSync(path.join(project, ".claude", "skills", "seams-review", "SKILL.md")));
      assert.ok(!existsSync(path.join(project, ".agents", "skills", "seams-review")));

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.equal(after.entries.find((e) => e.skill === "seams-review")?.state, "ok");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("records an adopted copy and the backfill under one mode", async () => {
    // Review regression (roborev 2700, finding 1): an untracked copy of the
    // required skill is adopted in the same run the backfill installs the
    // skill for the recorded agents, and both records must agree on the mode.
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const stray = path.join(project, ".claude", "skills", "seams-review");
      mkdirSync(path.dirname(stray), { recursive: true });
      cpSync(path.join(FIXTURE_V2, "seams-review"), stray, { recursive: true });
      const strayBefore = readFileSync(path.join(stray, "SKILL.md"), "utf8");

      const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2, dryRun: true });
      assert.deepEqual(
        dry.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-orient", "pi", "outdated", "planned"],
          ["seams-review", "claude-code", "adoptable", "planned"],
          ["seams-review", "pi", "required", "planned"],
        ],
      );

      const report = await updateSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.deepEqual(
        report.targets.map((t) => [t.skill, t.agent, t.reason, t.action]),
        [
          ["seams-orient", "pi", "outdated", "updated"],
          ["seams-review", "claude-code", "adoptable", "adopted"],
          ["seams-review", "pi", "required", "updated"],
        ],
      );
      assert.equal(readFileSync(path.join(stray, "SKILL.md"), "utf8"), strayBefore);
      const meta = readMeta(project, "project");
      assert.equal(meta.skills["seams-review"].mode, "copy");
      assert.deepEqual(meta.skills["seams-review"].agents.sort(), ["claude-code", "pi"]);

      const after = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      assert.equal(after.entries.every((e) => e.state === "ok"), true);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("check stays read-only and reports no finding for an unrecorded required skill", async () => {
    const project = tempProject();
    try {
      await installFixture(project, FIXTURE_V1);
      const check = await checkSkills({ cwd: project, scope: "project", sourceDir: FIXTURE_V2 });
      // The recorded copies are the only entries: the missing required skill
      // is not a check finding, and check created nothing.
      assert.deepEqual(
        check.entries.map((e) => [e.skill, e.state]),
        [
          ["seams-orient", "outdated"],
          ["seams-work", "ok"],
        ],
      );
      assert.ok(!existsSync(path.join(project, ".agents", "skills", "seams-review")));
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});

describe("seams skills check and update (commands)", () => {
  it("shows one [state] line per location, naming the agents that read it", () => {
    const env = makeEnv();
    markers(env, { codex: true, pi: true });
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--agent", "codex", "--skill", "seams-orient"]);

    const result = run(env, ["skills", "check"]);
    assert.equal(result.status, 0);
    // Both agents share the canonical directory, so the copy appears once,
    // and the line names every agent the library says reads it.
    assert.match(result.stdout, /^seams-orient\n  \[ok\] \.agents\/skills\/ \(.*codex.*pi.*\)$/m);
    // The bundled source is stated once, at the bottom, as a sentence. From
    // source the package bundles a stamped temporary copy of the repository
    // skills, so the path is not pinned here.
    assert.match(result.stdout, /\n\nThe running package bundles its skills from .+\.\n\nChecked 1 copies: 1 ok\./);
  });

  it("exits 0 when every copy is ok, 1 on any finding, and repairs with update", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const check = () => run(env, ["skills", "check"]);

    // Nothing present yet: the disk is the only record.
    let result = check();
    assert.equal(result.status, 0);
    assert.match(result.stdout, /No seams skills are present in the project scope\./);

    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    result = check();
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^seams-orient\n  \[ok\] \.agents\/skills\/ \(.*pi.*\)$/m);

    // The JSON envelope mirrors the disk-only scan.
    const json = runJson(env, ["--json", "skills", "check"]);
    assert.equal(json.schemaVersion, 1);
    assert.equal(json.command, "skills check");
    assert.equal(json.scope, "project");
    assert.equal(json.metaPath, undefined);
    assert.deepEqual(
      json.entries.map((e: { skill: string; state: string }) => [e.skill, e.state]),
      [["seams-orient", "ok"]],
    );

    // A hand edit is a finding.
    const installed = path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md");
    writeFileSync(installed, readFileSync(installed, "utf8") + "\n<!-- hand edit -->\n");
    result = check();
    assert.equal(result.status, 1);
    assert.match(result.stdout, /^seams-orient\n  \[modified\] \.agents\/skills\/ \(/m);
    // Update never touches the modified copy, and the same update adds the
    // required shared skill the explicit-skill installation lacks.
    result = run(env, ["skills", "update"]);
    assert.equal(result.status, 1);
    assert.ok(readFileSync(installed, "utf8").includes("hand edit"));
    assert.match(result.stdout, /Left for manual reconciliation:/);
    assert.match(result.stdout, /\| seams-review \| pi \| added \(required shared skill\) \|/);

    // A deleted copy is invisible to the disk-only check, but update still
    // sees the record and repairs it. The backfilled shared skills remain.
    rmSync(path.join(env.project, ".agents", "skills", "seams-orient"), { recursive: true });
    result = check();
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Checked 2 copies: 2 ok\./);
    result = run(env, ["skills", "update"]);
    assert.equal(result.status, 0, `update failed:\n${result.stderr}`);
    assert.match(result.stdout, /\| seams-orient \| pi \| updated \(missing\) \|/);
    result = check();
    assert.equal(result.status, 0);
    // A second update has nothing to do.
    result = run(env, ["skills", "update"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Updated 0, adopted 0, skipped 0, failed 0\./);
  });

  it("checks and repairs the global scope inside the temporary home", () => {
    const before = { agents: realHomeListing(".agents"), claude: realHomeListing(".claude") };
    const env = makeEnv();
    markers(env, { pi: true });
    const args = ["--scope", "global"];

    runJson(env, ["--json", "skills", "install", ...args, "--agent", "pi", "--skill", "seams-orient"]);
    assert.equal(run(env, ["skills", "check", ...args]).status, 0);

    // A deleted copy is invisible to the disk-only check, but update still
    // sees the record and repairs it, without touching the real home.
    const installed = path.join(env.home, ".agents", "skills", "seams-orient");
    rmSync(installed, { recursive: true });
    assert.equal(run(env, ["skills", "check", ...args]).status, 0);
    const dry = runJson(env, ["--json", "skills", "update", ...args, "--dry-run"]);
    assert.equal(dry.dryRun, true);
    assert.deepEqual(
      dry.targets.map((t: { reason: string; action: string }) => [t.reason, t.action]),
      [
        ["missing", "planned"],
        // The explicit-skill installation lacks the other required shared
        // skills: seams-quickstart and seams-review.
        ["required", "planned"],
        ["required", "planned"],
      ],
    );
    assert.ok(!existsSync(installed), "the dry run wrote nothing");

    assert.equal(run(env, ["skills", "update", ...args]).status, 0);
    assert.ok(existsSync(path.join(installed, "SKILL.md")));
    assert.equal(run(env, ["skills", "check", ...args]).status, 0);

    // The project scope stays empty: the global install wrote nothing there.
    assert.deepEqual(readdirSync(env.project).sort(), []);
    assert.deepEqual({ agents: realHomeListing(".agents"), claude: realHomeListing(".claude") }, before);
  });

  it("reports an unmanaged copy and update leaves it in place", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    const stray = path.join(env.project, ".claude", "skills", "seams-legacy");
    mkdirSync(path.dirname(stray), { recursive: true });
    cpSync(path.join(bundledSkillsDir(), "seams-work"), stray, { recursive: true });

    const result = run(env, ["--json", "skills", "check"]);
    assert.equal(result.status, 1);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(
      report.entries.map((e: { skill: string; state: string }) => [e.skill, e.state]),
      [
        ["seams-legacy", "unmanaged"],
        ["seams-orient", "ok"],
      ],
    );
    assert.ok(report.entries[0].bundledHash === undefined, "seams-legacy is not bundled");
    assert.equal(report.entries[0].dir, path.join(env.project, ".claude", "skills"));
    assert.deepEqual(report.entries[0].agents, ["claude-code"]);

    const update = run(env, ["skills", "update"]);
    assert.equal(update.status, 1);
    assert.ok(existsSync(path.join(stray, "SKILL.md")), "the stray copy still exists");
    assert.match(update.stdout, /^  \[unmanaged\] claude-code — seams-legacy: /m);
  });

  it("reports an adoptable copy and update adopts it without writing files", () => {
    const env = makeEnv();
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    const stray = path.join(env.project, ".claude", "skills", "seams-orient");
    mkdirSync(path.dirname(stray), { recursive: true });
    cpSync(path.join(bundledSkillsDir(), "seams-orient"), stray, { recursive: true });
    const strayBefore = readFileSync(path.join(stray, "SKILL.md"), "utf8");

    // The disk-only check sees an identical copy as ok wherever it sits;
    // adoption is update's judgment from the record, so check exits 0.
    const result = run(env, ["skills", "check", "--agent", "claude-code", "--agent", "pi"]);
    assert.equal(result.status, 0);
    assert.match(
      result.stdout,
      /^seams-orient\n  \[ok\] \.agents\/skills\/ \(.*pi.*\)\n  \[ok\] \.claude\/skills\/ \(claude-code\)$/m,
    );
    assert.match(result.stdout, /Checked 2 copies: 2 ok\./);

    // A dry run plans the adoption and writes nothing.
    const metaFile = path.join(env.project, ".agents", "seams-skills.json");
    const metaBefore = readFileSync(metaFile, "utf8");
    const dry = run(env, [
      "skills", "update", "--agent", "claude-code", "--agent", "pi", "--dry-run",
    ]);
    assert.equal(dry.status, 0);
    assert.match(dry.stdout, /\| seams-orient \| claude-code \| would adopt \(identical copy\) \|/);
    assert.match(dry.stdout, /Dry run: nothing written\./);
    assert.equal(readFileSync(metaFile, "utf8"), metaBefore);

    // The real run records the destination and rewrites no skill file.
    const update = run(env, ["skills", "update", "--agent", "claude-code", "--agent", "pi"]);
    assert.equal(update.status, 0, `update failed:\n${update.stderr}`);
    assert.match(
      update.stdout,
      /\| seams-orient \| claude-code \| adopted \(identical copy, no files written\) \|/,
    );
    assert.match(update.stdout, /Updated 2, adopted 1, skipped 0, failed 0\./);
    assert.equal(readFileSync(path.join(stray, "SKILL.md"), "utf8"), strayBefore);
    const meta = JSON.parse(readFileSync(metaFile, "utf8"));
    assert.deepEqual(meta.skills["seams-orient"].agents, ["claude-code", "pi"]);

    assert.equal(run(env, ["skills", "check", "--agent", "claude-code", "--agent", "pi"]).status, 0);
  });

  it("plans no adoption the real run would not do, and says why", () => {
    // Review regression (roborev 2678, findings 1 and 2): the record says
    // symlink mode, and claude has a byte-identical real folder where the
    // symlink would sit. The dry run plans the same skip the real run
    // does, with the reason, so the plan never promises an adoption that
    // rewrites the copy later.
    const env = makeEnv();
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--symlink", "--skill", "seams-orient"]);
    const stray = path.join(env.project, ".claude", "skills", "seams-orient");
    mkdirSync(path.dirname(stray), { recursive: true });
    cpSync(path.join(bundledSkillsDir(), "seams-orient"), stray, { recursive: true });
    const metaFile = path.join(env.project, ".agents", "seams-skills.json");
    const metaBefore = readFileSync(metaFile, "utf8");

    const dry = run(env, ["skills", "update", "--agent", "claude-code", "--agent", "pi", "--dry-run"]);
    assert.equal(dry.status, 0);
    assert.match(
      dry.stdout,
      /\| seams-orient \| claude-code \| would skip \(adoptable\) \(the copy's layout does not match the install mode seams would record; run seams skills install to convert it\) \|/,
    );
    assert.equal(readFileSync(metaFile, "utf8"), metaBefore);

    const update = run(env, ["skills", "update", "--agent", "claude-code", "--agent", "pi"]);
    assert.equal(update.status, 1);
    assert.match(
      update.stdout,
      /\| seams-orient \| claude-code \| skipped \(adoptable\) \(the copy's layout does not match the install mode seams would record; run seams skills install to convert it\) \|/,
    );
    assert.match(update.stdout, /Updated 2, adopted 0, skipped 1, failed 0\./);
    // The adoption was skipped, but the required shared skill was recorded.
    const metaAfter = JSON.parse(readFileSync(metaFile, "utf8")) as {
      skills: Record<string, unknown>;
    };
    const metaOld = JSON.parse(metaBefore) as { skills: Record<string, unknown> };
    assert.deepEqual(metaAfter.skills["seams-orient"], metaOld.skills["seams-orient"]);
    assert.deepEqual(Object.keys(metaAfter.skills).sort(), [
      "seams-orient",
      "seams-quickstart",
      "seams-review",
    ]);

    // The folder was not recorded, so update still plans its adoption.
    const check = run(env, ["--json", "skills", "check", "--agent", "claude-code", "--agent", "pi"]);
    assert.equal(check.status, 0, "the disk sees only identical copies");
    assert.deepEqual(
      JSON.parse(check.stdout).entries.map(
        (e: { skill: string; state: string; dir: string }) => [e.skill, e.state, e.dir],
      ),
      [
        ["seams-orient", "ok", path.join(env.project, ".agents", "skills")],
        ["seams-orient", "ok", path.join(env.project, ".claude", "skills")],
        ["seams-quickstart", "ok", path.join(env.project, ".agents", "skills")],
        ["seams-review", "ok", path.join(env.project, ".agents", "skills")],
      ],
    );
  });

  it("an explicit --agent selection limits check to that agent", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    const stray = path.join(env.project, ".claude", "skills", "seams-legacy");
    mkdirSync(path.dirname(stray), { recursive: true });
    cpSync(path.join(bundledSkillsDir(), "seams-work"), stray, { recursive: true });

    const result = runJson(env, ["--json", "skills", "check", "--agent", "pi"]);
    assert.deepEqual(
      result.entries.map((e: { skill: string; state: string }) => [e.skill, e.state]),
      [["seams-orient", "ok"]],
    );
    // The filter selects locations, it does not rewrite what the disk says
    // reads each folder: the entry still names every agent that reads it.
    assert.ok(result.entries[0].agents.includes("codex"));
    assert.ok(result.entries[0].agents.includes("pi"));
  });

  it("exits 2 for usage errors", () => {
    const env = makeEnv();
    assert.equal(run(env, ["skills", "check", "--scope", "bogus"]).status, 2);
    // The check knows every agent the library supports, so cursor is valid
    // where the update command's allowlist still rejects it (seams#4exy).
    assert.equal(run(env, ["skills", "check", "--agent", "cursor"]).status, 0);
    assert.equal(run(env, ["skills", "check", "--agent", "nosuchagent"]).status, 2);
    assert.equal(run(env, ["skills", "check", "--wat"]).status, 2);
    assert.equal(run(env, ["skills", "check", "extra"]).status, 2);
    assert.equal(run(env, ["skills", "update", "--scope", "bogus"]).status, 2);
    assert.equal(run(env, ["skills", "update", "--agent", "cursor"]).status, 2);
    assert.equal(run(env, ["skills", "update", "--wat"]).status, 2);
    assert.equal(run(env, ["skills", "update", "extra"]).status, 2);
  });
});

describe("update and retired skills", () => {
  /**
   * A project whose recorded copy belongs to a retired skill: install
   * seams-orient for pi, then rename its folder and record to seams-reconcile,
   * which the running package no longer bundles. The content hash covers only
   * the files inside the folder, so the renamed copy stays unmodified.
   */
  async function retiredProject(): Promise<{ project: string; copy: string }> {
    const project = tempProject();
    await installSkills({ cwd: project, scope: "project", mode: "copy", agents: ["pi"], skills: ["seams-orient"] });
    const from = (await skillDestination(project, "project", "copy", "pi", "seams-orient")).content;
    const copy = (await skillDestination(project, "project", "copy", "pi", "seams-reconcile")).content;
    renameSync(from, copy);
    const metaFile = path.join(project, ".agents", "seams-skills.json");
    const meta = JSON.parse(readFileSync(metaFile, "utf8"));
    meta.skills["seams-reconcile"] = meta.skills["seams-orient"];
    delete meta.skills["seams-orient"];
    writeFileSync(metaFile, JSON.stringify(meta, null, 2) + "\n");
    return { project, copy };
  }

  it("leaves an unmodified copy in place and reports how to remove it", async () => {
    const { project, copy } = await retiredProject();
    try {
      const report = await updateSkills({ cwd: project, scope: "project" });
      assert.deepEqual(
        report.retired.map((r) => [r.skill, r.agent, r.replacement, r.action, r.command]),
        [["seams-reconcile", "pi", "seams-review", "reported", "seams skills update --scope project"]],
      );
      assert.ok(existsSync(path.join(copy, "SKILL.md")), "the copy stays");
      assert.ok(readMeta(project, "project").skills["seams-reconcile"], "the record stays");
      assert.equal(report.kept.some((entry) => entry.skill === "seams-reconcile"), false);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("removes an unmodified copy and its record when the caller agreed", async () => {
    const { project, copy } = await retiredProject();
    try {
      const report = await updateSkills({ cwd: project, scope: "project", removeRetired: ["seams-reconcile"] });
      assert.deepEqual(report.retired.map((r) => [r.skill, r.action]), [["seams-reconcile", "removed"]]);
      assert.equal(existsSync(copy), false, "the copy is gone");
      assert.equal(readMeta(project, "project").skills["seams-reconcile"], undefined, "the record is gone");
      assert.equal(report.metaUpdated, true);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("plans the removal in a dry run and writes nothing", async () => {
    const { project, copy } = await retiredProject();
    try {
      const metaBefore = readFileSync(path.join(project, ".agents", "seams-skills.json"), "utf8");
      const report = await updateSkills({
        cwd: project,
        scope: "project",
        dryRun: true,
        removeRetired: ["seams-reconcile"],
      });
      assert.deepEqual(report.retired.map((r) => [r.skill, r.action]), [["seams-reconcile", "planned"]]);
      assert.ok(existsSync(path.join(copy, "SKILL.md")));
      assert.equal(readFileSync(path.join(project, ".agents", "seams-skills.json"), "utf8"), metaBefore);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("keeps a modified copy with a note, even when the caller agreed", async () => {
    const { project, copy } = await retiredProject();
    try {
      appendFileSync(path.join(copy, "SKILL.md"), "\nA local edit.\n");
      const report = await updateSkills({ cwd: project, scope: "project", removeRetired: ["seams-reconcile"] });
      assert.deepEqual(report.retired, []);
      const kept = report.kept.find((entry) => entry.skill === "seams-reconcile");
      assert.ok(kept);
      assert.equal(kept.state, "modified");
      assert.match(kept.note ?? "", /retired and replaced by seams-review/);
      assert.ok(existsSync(path.join(copy, "SKILL.md")), "the modified copy stays");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("never prompts when an agent runs update, and reports the retired copy", async () => {
    const { project } = await retiredProject();
    try {
      const result = spawnSync(process.execPath, [CLI, "--agent", "skills", "update"], {
        cwd: project,
        encoding: "utf8",
        env: { ...process.env, HOME: tmpdir() },
      });
      assert.match(result.stdout, /^Retired skills:$/m);
      assert.match(
        result.stdout,
        /`seams-reconcile` \(pi\) at `.+`: retired and replaced by seams-review; left in place\. To remove it, run `seams skills update --scope project` at a terminal\./,
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});
