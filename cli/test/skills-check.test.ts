/**
 * Tests for `seams skills check` and `seams skills update`: the recorded-
 * destination classifier behind `checkSkills` (deleted by seams#q43a), the
 * check command's output, and `skills update` on the disk scan: refreshing
 * outdated copies, the foundation backfill, absent skills, modified and
 * unmanaged copies, retired copies by folder (with and without the library's
 * lock file), the old tracking file, dry run, and the interactive prompt run
 * under a pseudo-terminal.
 *
 * Every CLI run uses a temporary HOME and a temporary project directory, with
 * CLAUDE_CONFIG_DIR, CODEX_HOME, and XDG_STATE_HOME pointed into the
 * temporary home before the child process (and so before the library, which
 * captures the home directory at import time) starts. The in-process update
 * tests run in project scope with a temporary working directory against
 * stamped fixture bundles, so no test touches the operator's real agent
 * settings or home directory, and no test sends telemetry.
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
import { skillContentHash, skillFolderHash, stampSkill } from "../src/skills/hash.ts";
import type { SkillRelease } from "../src/skills/history.ts";
import { scanSkills } from "../src/skills/scan.ts";
import { stampedFixture } from "./helpers.ts";
import { installSkills, library, lstatSafe, skillDestination } from "../src/skills/install.ts";
import { writeLegacyRecord } from "./helpers.ts";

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
  writeLegacyRecord(cwd, report);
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
      const linkedReport = await installSkills({
        cwd: linked,
        scope: "project",
        mode: "symlink",
        agents: ["claude-code", "pi"],
        sourceDir: FIXTURE_V1,
      });
      writeLegacyRecord(linked, linkedReport);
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
    // foundation skills the explicit-skill installation lacks. The install
    // above no longer writes a tracking file; write one the way an installed
    // 0.2.x left it, so the update still shows the deletion the migration
    // notes describe.
    writeFileSync(
      path.join(env.project, ".agents", "seams-skills.json"),
      JSON.stringify({
        schemaVersion: 1,
        package: "@grrrck/seams",
        packageVersion: "0.2.0",
        scope: "project",
        skills: {},
      }) + "\n",
    );
    result = run(env, ["skills", "update"]);
    assert.equal(result.status, 1);
    assert.ok(readFileSync(installed, "utf8").includes("hand edit"));
    assert.match(result.stdout, /^Updated:\n- seams-quickstart in \.agents\/skills\/ \(required\)\n- seams-review in \.agents\/skills\/ \(required\)$/m);
    assert.match(result.stdout, /^Left alone:\n  \[modified\] seams-orient in \.agents\/skills\/ \(/m);
    assert.match(result.stdout, /^Deleted \.agents\/seams-skills\.json; seams no longer keeps a tracking file\.$/m);
    assert.ok(!existsSync(path.join(env.project, ".agents", "seams-skills.json")));

    // A deleted foundation copy comes back: update adds the foundation skills
    // wherever other seams skills live.
    rmSync(path.join(env.project, ".agents", "skills", "seams-orient"), { recursive: true });
    result = check();
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Checked 2 copies: 2 ok\./);
    result = run(env, ["skills", "update"]);
    assert.equal(result.status, 0, `update failed:\n${result.stderr}`);
    assert.match(result.stdout, /^Updated:\n- seams-orient in \.agents\/skills\/ \(required\)$/m);
    result = check();
    assert.equal(result.status, 0);
    // A second update has nothing to do.
    result = run(env, ["skills", "update"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^Nothing to update from the running package\.$/m);
  });

  it("checks and repairs the global scope inside the temporary home", () => {
    const before = { agents: realHomeListing(".agents"), claude: realHomeListing(".claude") };
    const env = makeEnv();
    markers(env, { pi: true });
    const args = ["--scope", "global"];

    runJson(env, [
      "--json", "skills", "install", ...args, "--agent", "pi", "--skill", "seams-orient", "--skill", "seams-work",
    ]);
    assert.equal(run(env, ["skills", "check", ...args]).status, 0);

    // A deleted foundation copy is invisible to the disk-only check, but
    // update adds it back with the other foundation skills, without touching
    // the real home.
    const installed = path.join(env.home, ".agents", "skills", "seams-orient");
    rmSync(installed, { recursive: true });
    assert.equal(run(env, ["skills", "check", ...args]).status, 0);
    // The install above no longer writes a tracking file; write one the way
    // an installed 0.2.x left it, so the dry run only plans its deletion.
    writeFileSync(
      path.join(env.home, ".agents", "seams-skills.json"),
      JSON.stringify({
        schemaVersion: 1,
        package: "@grrrck/seams",
        packageVersion: "0.2.0",
        scope: "global",
        skills: {},
      }) + "\n",
    );
    const dry = runJson(env, ["--json", "skills", "update", ...args, "--dry-run"]);
    assert.equal(dry.dryRun, true);
    assert.deepEqual(
      dry.targets.map((t: { skill: string; reason: string; action: string }) => [t.skill, t.reason, t.action]),
      [
        // The installation lacks the foundation skills seams-orient
        // (deleted), seams-quickstart, and seams-review; seams-work stays
        // where it is and marks the folder as one that holds seams skills.
        ["seams-orient", "required", "planned"],
        ["seams-quickstart", "required", "planned"],
        ["seams-review", "required", "planned"],
      ],
    );
    assert.deepEqual(dry.removedTrackingFile, {
      path: path.join(env.home, ".agents", "seams-skills.json"),
      planned: true,
    });
    assert.ok(existsSync(path.join(env.home, ".agents", "seams-skills.json")));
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
    assert.match(update.stdout, /^Left alone:\n  \[unmanaged\] seams-legacy in \.claude\/skills\/ \(claude-code\)$/m);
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
    // Check and update know every agent the library supports, so cursor is
    // valid, and a name the library does not know is a usage error.
    assert.equal(run(env, ["skills", "check", "--agent", "cursor"]).status, 0);
    assert.equal(run(env, ["skills", "check", "--agent", "nosuchagent"]).status, 2);
    assert.equal(run(env, ["skills", "check", "--wat"]).status, 2);
    assert.equal(run(env, ["skills", "check", "extra"]).status, 2);
    assert.equal(run(env, ["skills", "update", "--scope", "bogus"]).status, 2);
    assert.equal(run(env, ["skills", "update", "--agent", "cursor"]).status, 0);
    assert.equal(run(env, ["skills", "update", "--agent", "nosuchagent"]).status, 2);
    assert.equal(run(env, ["skills", "update", "--wat"]).status, 2);
    assert.equal(run(env, ["skills", "update", "extra"]).status, 2);
  });
});

// ---------------------------------------------------------------------------
// `skills update` on the disk scan (seams#4exy)
// ---------------------------------------------------------------------------

const scratchDirs: string[] = [];
after(() => {
  for (const dir of scratchDirs) rmSync(dir, { recursive: true, force: true });
});

/** A fresh temporary directory, in real-path form, removed after the file's tests. */
function scratch(): string {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "seams-upd-")));
  scratchDirs.push(dir);
  return dir;
}

/** A fresh stamped copy of a skills fixture bundle, as a `sourceDir`. */
function stampedBundle(name: string): string {
  const dir = stampedFixture(name);
  scratchDirs.push(dir);
  return dir;
}

/** A bundle of small skills with groups, stamped, as a `sourceDir`. */
function groupedBundle(skills: Record<string, string | undefined>): string {
  const root = scratch();
  for (const [name, group] of Object.entries(skills)) {
    const dir = path.join(root, name);
    mkdirSync(dir, { recursive: true });
    const metadata = group === undefined ? "" : `  group: ${group}\n`;
    writeFileSync(
      path.join(dir, "SKILL.md"),
      `---\nname: ${name}\ndescription: "Test skill ${name}."\nmetadata:\n  version: "1"\n${metadata}---\n\n# ${name}\n\nBody.\n`,
    );
    stampSkill(dir);
  }
  return root;
}

/** Copy one skill folder of `source` into `<project>/<dir>/<as>`. */
function putCopy(project: string, source: string, name: string, dir = ".agents/skills", as = name): string {
  const target = path.join(project, dir, as);
  mkdirSync(path.dirname(target), { recursive: true });
  cpSync(path.join(source, name), target, { recursive: true });
  return target;
}

/** A relative symlink at `<project>/<dir>/<name>` to `<project>/.agents/skills/<name>`. */
function putLink(project: string, name: string, dir = ".claude/skills"): string {
  const link = path.join(project, dir, name);
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync(path.relative(path.dirname(link), path.join(project, ".agents", "skills", name)), link);
  return link;
}

/** Skill name → state for the entries a scan finds at one location. */
async function statesAt(
  project: string,
  sourceDir: string,
  dir: string,
  history?: Map<string, SkillRelease[]>,
): Promise<[string, string][]> {
  const entries = await scanSkills({ cwd: project, scope: "project", sourceDir, history });
  return entries.filter((entry) => entry.dir === path.join(project, dir)).map((entry) => [entry.skill, entry.state]);
}

describe("skills update on the disk scan", () => {
  it("refreshes an outdated stamped copy and an unstamped copy the history knows", async () => {
    const project = scratch();
    const v1 = stampedBundle("skills-v1");
    const v2 = stampedBundle("skills-v2");
    putCopy(project, v1, "seams-orient");
    // An unstamped copy of the v1 text, known only through the history.
    const orientV1Hash = skillContentHash(path.join(FIXTURE_V1, "seams-orient"));
    putCopy(project, FIXTURE_V1, "seams-orient", ".claude/skills");
    const history = new Map<string, SkillRelease[]>([
      [orientV1Hash, [{ skill: "seams-orient", version: "0.2.0" }]],
    ]);
    assert.deepEqual(await statesAt(project, v2, ".agents/skills", history), [["seams-orient", "outdated"]]);
    assert.deepEqual(await statesAt(project, v2, ".claude/skills", history), [["seams-orient", "outdated"]]);

    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: v2, history });
    const outdated = report.targets.filter((target) => target.reason === "outdated");
    assert.deepEqual(
      outdated.map((target) => [target.skill, path.relative(project, target.dir), target.action]),
      [
        ["seams-orient", ".agents/skills", "updated"],
        ["seams-orient", ".claude/skills", "updated"],
      ],
    );
    assert.ok(outdated[0]!.agents.includes("pi") && outdated[0]!.agents.includes("codex"));
    assert.deepEqual(report.kept, []);
    for (const dir of [".agents/skills", ".claude/skills"]) {
      const states = await statesAt(project, v2, dir, history);
      assert.deepEqual(states.find(([name]) => name === "seams-orient"), ["seams-orient", "ok"], dir);
      assert.ok(!lstatSync(path.join(project, dir, "seams-orient")).isSymbolicLink());
    }
    // A second update has nothing left to write.
    const again = await updateSkills({ cwd: project, scope: "project", sourceDir: v2, history });
    assert.deepEqual(again.targets, []);
  });

  it("refreshes a copy through the folder a symlink points at, once", async () => {
    const project = scratch();
    const v1 = stampedBundle("skills-v1");
    const v2 = stampedBundle("skills-v2");
    putCopy(project, v1, "seams-orient");
    putLink(project, "seams-orient");
    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: v2 });
    assert.deepEqual(
      report.targets.filter((target) => target.skill === "seams-orient").map((target) => target.dir),
      [path.join(project, ".agents", "skills")],
    );
    assert.ok(lstatSync(path.join(project, ".claude", "skills", "seams-orient")).isSymbolicLink());
    assert.deepEqual(await statesAt(project, v2, ".claude/skills"), [
      ["seams-orient", "ok"],
      ["seams-review", "ok"],
    ]);
  });

  it("leaves modified and unmanaged copies byte for byte and lists them under kept", async () => {
    const project = scratch();
    const v1 = stampedBundle("skills-v1");
    const v2 = stampedBundle("skills-v2");
    const modified = putCopy(project, v1, "seams-orient");
    appendFileSync(path.join(modified, "SKILL.md"), "\nA local edit.\n");
    const unmanaged = putCopy(project, FIXTURE_V1, "seams-orient", ".claude/skills");
    const before = [skillFolderHash(modified), skillFolderHash(unmanaged)];

    const report = await updateSkills({
      cwd: project,
      scope: "project",
      sourceDir: v2,
      history: new Map(),
    });
    assert.deepEqual(
      report.kept.map((entry) => [entry.skill, path.relative(project, entry.dir), entry.state]),
      [
        ["seams-orient", ".agents/skills", "modified"],
        ["seams-orient", ".claude/skills", "unmanaged"],
      ],
    );
    assert.deepEqual(report.targets.filter((target) => target.skill === "seams-orient"), []);
    assert.deepEqual([skillFolderHash(modified), skillFolderHash(unmanaged)], before);
  });

  it("adds a missing foundation skill to a folder that holds other seams skills, in its mode", async () => {
    const project = scratch();
    const v2 = stampedBundle("skills-v2");
    putCopy(project, v2, "seams-work");
    // A folder whose only seams copy is a link gets links; a stranger makes no folder a target.
    putLink(project, "seams-work");
    putCopy(project, v2, "seams-work", ".windsurf/skills", "seams-foo");
    assert.deepEqual(await statesAt(project, v2, ".agents/skills"), [["seams-work", "ok"]]);

    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: v2 });
    assert.deepEqual(
      report.targets.map((target) => [target.skill, path.relative(project, target.dir), target.reason, target.action]),
      [
        ["seams-review", ".agents/skills", "required", "updated"],
        ["seams-review", ".claude/skills", "required", "updated"],
      ],
    );
    assert.ok(!lstatSync(path.join(project, ".agents", "skills", "seams-review")).isSymbolicLink());
    assert.ok(lstatSync(path.join(project, ".claude", "skills", "seams-review")).isSymbolicLink());
    assert.ok(!existsSync(path.join(project, ".windsurf", "skills", "seams-review")));
    assert.deepEqual(await statesAt(project, v2, ".agents/skills"), [
      ["seams-review", "ok"],
      ["seams-work", "ok"],
    ]);
  });

  it("names the skills a folder lacks from an installed group, and installs none of them", async () => {
    const project = scratch();
    const bundle = groupedBundle({
      "seams-adopt": "foundation",
      "seams-review": "foundation",
      "seams-plan": "docs",
      "seams-propose": "docs",
      "seams-overview": "docs",
      "seams-route": "workflow",
    });
    putCopy(project, bundle, "seams-plan");
    putCopy(project, bundle, "seams-overview");
    putCopy(project, bundle, "seams-review");

    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: bundle });
    // Only the docs group is installed here, so only a docs skill is named:
    // not the workflow skill, and not `seams-adopt`, which update never adds.
    assert.deepEqual(report.absent, [
      {
        skill: "seams-propose",
        dir: path.join(project, ".agents", "skills"),
        command: "seams skills install --skill propose",
      },
    ]);
    assert.deepEqual(report.targets, []);
    assert.ok(!existsSync(path.join(project, ".agents", "skills", "seams-propose")));
  });

  it("a dry run plans the writes and writes nothing", async () => {
    const project = scratch();
    const v1 = stampedBundle("skills-v1");
    const v2 = stampedBundle("skills-v2");
    putCopy(project, v1, "seams-orient");
    writeFileSync(path.join(project, ".agents", "seams-skills.json"), "{}\n");
    const folder = path.join(project, ".agents", "skills");
    const before = [skillFolderHash(path.join(folder, "seams-orient")), readdirSync(folder).join()];

    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: v2, dryRun: true });
    assert.deepEqual(
      report.targets.map((target) => [target.skill, target.reason, target.action]),
      [
        ["seams-orient", "outdated", "planned"],
        ["seams-review", "required", "planned"],
      ],
    );
    assert.deepEqual(report.removedTrackingFile, {
      path: path.join(project, ".agents", "seams-skills.json"),
      planned: true,
    });
    assert.deepEqual([skillFolderHash(path.join(folder, "seams-orient")), readdirSync(folder).join()], before);
    assert.ok(existsSync(path.join(project, ".agents", "seams-skills.json")));
  });

  it("deletes the old tracking file and reports it", async () => {
    const project = scratch();
    const v2 = stampedBundle("skills-v2");
    const file = path.join(project, ".agents", "seams-skills.json");
    const none = await updateSkills({ cwd: project, scope: "project", sourceDir: v2 });
    assert.equal(none.removedTrackingFile, null);

    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, '{"schemaVersion":1}\n');
    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: v2 });
    assert.deepEqual(report.removedTrackingFile, { path: file, planned: false });
    assert.ok(!existsSync(file));
  });

  it("an update from a bundle it cannot read fails before writing anything", async () => {
    const project = scratch();
    await assert.rejects(() => updateSkills({ cwd: project, scope: "project", sourceDir: path.join(project, "nope") }));
  });
});

describe("update and retired skills", () => {
  /** A stamped copy of `seams-work`'s text under the retired name `seams-shape`. */
  function retiredProject(): { project: string; bundle: string; folder: string; link: string } {
    const project = scratch();
    const bundle = stampedBundle("skills-v2");
    const folder = putCopy(project, bundle, "seams-work", ".agents/skills", "seams-shape");
    const link = putLink(project, "seams-shape");
    return { project, bundle, folder, link };
  }

  it("reports an unchanged copy without asking, naming every agent that reads the folder", async () => {
    const { project, bundle, folder, link } = retiredProject();
    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: bundle });
    assert.equal(report.retired.length, 1, "the symlink to the folder is part of its one item");
    const [copy] = report.retired;
    assert.equal(copy!.skill, "seams-shape");
    assert.equal(copy!.dir, path.join(project, ".agents", "skills"));
    assert.equal(copy!.action, "reported");
    assert.equal(copy!.command, "seams skills update");
    assert.equal(copy!.replacement, "seams-plan and seams-route");
    for (const agent of ["codex", "pi", "claude-code"]) assert.ok(copy!.agents.includes(agent), agent);
    assert.ok(existsSync(folder) && lstatSync(link).isSymbolicLink(), "nothing is removed");
  });

  it("removes the folder and the link to it when the caller agreed", async () => {
    const { project, bundle, folder, link } = retiredProject();
    const removeRetired = [{ skill: "seams-shape", dir: path.join(project, ".agents", "skills") }];
    const dry = await updateSkills({ cwd: project, scope: "project", sourceDir: bundle, dryRun: true, removeRetired });
    assert.deepEqual(dry.retired.map((copy) => copy.action), ["planned"]);
    assert.ok(existsSync(folder), "a dry run removes nothing");

    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: bundle, removeRetired });
    assert.deepEqual(report.retired.map((copy) => copy.action), ["removed"]);
    assert.ok(!existsSync(folder), "the folder is gone");
    assert.equal(lstatSafe(link), undefined, "the link to it is gone");
    assert.ok(!existsSync(path.join(project, "skills-lock.json")), "no lock file appears");
  });

  it("keeps a modified copy with a note, even when the caller agreed", async () => {
    const { project, bundle, folder } = retiredProject();
    appendFileSync(path.join(folder, "SKILL.md"), "\nA local edit.\n");
    const report = await updateSkills({
      cwd: project,
      scope: "project",
      sourceDir: bundle,
      removeRetired: [{ skill: "seams-shape", dir: path.join(project, ".agents", "skills") }],
    });
    assert.deepEqual(
      report.retired.map((copy) => [copy.action, copy.note]),
      [["kept", "modified; replaced by seams-plan and seams-route"]],
    );
    assert.ok(existsSync(folder));
  });

  /** Install the retired `seams-shape` through the library, as `npx skills add` would. */
  async function libraryInstall(
    project: string,
    mode: "copy" | "symlink",
    agents: string[],
    lockfile: boolean,
  ): Promise<string> {
    const bundle = groupedBundle({ "seams-shape": undefined, "seams-work": undefined });
    const lib = await library();
    const source = await lib.resolveSource(bundle);
    const result = await lib.installSkills(source, {
      cwd: project,
      scope: "project",
      mode,
      agents,
      skills: ["seams-shape"],
      lockfile,
      telemetry: false,
    });
    assert.deepEqual(result.failed, []);
    return bundle;
  }

  const lockSkills = (project: string): string[] =>
    Object.keys(JSON.parse(readFileSync(path.join(project, "skills-lock.json"), "utf8")).skills);

  it("removes through the library when its lock file exists, so the lock no longer lists the skill", async () => {
    const project = scratch();
    const bundle = await libraryInstall(project, "symlink", ["pi", "claude-code"], true);
    assert.deepEqual(lockSkills(project), ["seams-shape"]);
    const link = path.join(project, ".claude", "skills", "seams-shape");
    assert.ok(lstatSync(link).isSymbolicLink());

    const report = await updateSkills({
      cwd: project,
      scope: "project",
      sourceDir: bundle,
      removeRetired: [{ skill: "seams-shape", dir: path.join(project, ".agents", "skills") }],
    });
    assert.deepEqual(report.retired.map((copy) => copy.action), ["removed"]);
    assert.ok(!existsSync(path.join(project, ".agents", "skills", "seams-shape")));
    assert.equal(lstatSafe(link), undefined);
    assert.deepEqual(lockSkills(project), []);
  });

  it("removes a copy two agents each keep in their own folder when both are agreed", async () => {
    // The library decides by agent: removed one folder at a time, `.agents/skills`
    // would stay because claude-code still uses its own copy. One call names the
    // agents of every folder being removed.
    const project = scratch();
    const bundle = await libraryInstall(project, "copy", ["pi", "claude-code"], true);
    const removeRetired = [
      { skill: "seams-shape", dir: path.join(project, ".agents", "skills") },
      { skill: "seams-shape", dir: path.join(project, ".claude", "skills") },
    ];
    const report = await updateSkills({ cwd: project, scope: "project", sourceDir: bundle, removeRetired });
    assert.deepEqual(report.retired.map((copy) => copy.action), ["removed", "removed"]);
    assert.ok(!existsSync(path.join(project, ".agents", "skills", "seams-shape")));
    assert.ok(!existsSync(path.join(project, ".claude", "skills", "seams-shape")));
    assert.deepEqual(lockSkills(project), []);
  });

  it("fails with the library's reason, and leaves the folder, when it will not remove it", async () => {
    // The library keeps `.agents/skills/seams-shape` while claude-code still
    // has a copy of its own, so agreeing to only that folder cannot work. The
    // library counts an agent as still using a copy only when it detects the
    // agent on the machine, so this runs in a child process whose temporary
    // home holds a claude-code configuration folder.
    const project = scratch();
    const bundle = await libraryInstall(project, "copy", ["pi", "claude-code"], true);
    const home = scratch();
    mkdirSync(path.join(home, ".claude"));
    const script = `
      import { updateSkills } from ${JSON.stringify(path.resolve(import.meta.dirname, "..", "src", "skills", "check.ts"))};
      const [cwd, sourceDir, dir] = process.argv.slice(1);
      const report = await updateSkills({ cwd, scope: "project", sourceDir, removeRetired: [{ skill: "seams-shape", dir }] });
      console.log(JSON.stringify(report.retired));
    `;
    const result = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", script, project, bundle, path.join(project, ".agents", "skills")],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          HOME: home,
          USERPROFILE: home,
          CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
          XDG_STATE_HOME: path.join(home, ".state"),
          DISABLE_TELEMETRY: "1",
        },
      },
    );
    assert.equal(result.status, 0, result.stderr);
    const retired = JSON.parse(result.stdout) as { dir: string; action: string; note?: string }[];
    assert.deepEqual(
      retired.map((copy) => [path.relative(project, copy.dir), copy.action]),
      [
        [".agents/skills", "failed"],
        [".claude/skills", "reported"],
      ],
    );
    assert.match(retired[0]!.note ?? "", /seams-shape/);
    assert.ok(existsSync(path.join(project, ".agents", "skills", "seams-shape", "SKILL.md")));
  });

  it("deletes the folder itself, and writes no lock file, when the library has none", async () => {
    const project = scratch();
    const bundle = await libraryInstall(project, "symlink", ["pi", "claude-code"], false);
    assert.ok(!existsSync(path.join(project, "skills-lock.json")));
    const report = await updateSkills({
      cwd: project,
      scope: "project",
      sourceDir: bundle,
      removeRetired: [{ skill: "seams-shape", dir: path.join(project, ".agents", "skills") }],
    });
    assert.deepEqual(report.retired.map((copy) => copy.action), ["removed"]);
    assert.ok(!existsSync(path.join(project, ".agents", "skills", "seams-shape")));
    assert.equal(lstatSafe(path.join(project, ".claude", "skills", "seams-shape")), undefined);
    assert.ok(!existsSync(path.join(project, "skills-lock.json")), "the library's lock file does not appear");
  });
});

describe("seams skills update (command)", () => {
  /**
   * Python drives the pseudo-terminal (`pty` is in its standard library on
   * macOS and Linux): run the command with the terminal as its stdin and
   * stdout, write the answer once the question has been printed (input
   * written before the program reads the terminal is discarded), and print
   * everything the program wrote.
   */
  const PTY_DRIVER = [
    "import os, pty, select, sys",
    "answer, argv = sys.argv[1].encode().decode('unicode_escape').encode(), sys.argv[2:]",
    "pid, fd = pty.fork()",
    "if pid == 0: os.execvp(argv[0], argv)",
    "out, answered = b'', False",
    "while True:",
    "    ready, _, _ = select.select([fd], [], [], 60)",
    "    if not ready: break",
    "    try: data = os.read(fd, 4096)",
    "    except OSError: break",
    "    if not data: break",
    "    out += data",
    "    if not answered and b'[y/N] ' in out:",
    "        os.write(fd, answer); answered = True",
    "_, status = os.waitpid(pid, 0)",
    "sys.stdout.buffer.write(out)",
    "sys.exit(os.waitstatus_to_exitcode(status))",
  ].join("\n");

  /** Run `seams skills update` at a pseudo-terminal, answering the first question with `answer`. */
  function atTerminal(env: TestEnv, answer: string): { status: number | null; output: string } {
    const clean: NodeJS.ProcessEnv = { ...childEnv(env) };
    // The harness running these tests may itself be an agent; a person at a
    // terminal has none of its signals.
    for (const key of ["AI_AGENT", "CLAUDECODE", "CLAUDE_CODE", "CODEX_SANDBOX", "CODEX_CI", "CODEX_THREAD_ID"]) {
      delete clean[key];
    }
    const result = spawnSync(
      "python3",
      ["-c", PTY_DRIVER, answer.replaceAll("\n", "\\n"), process.execPath, CLI, "skills", "update"],
      { cwd: env.project, env: clean, encoding: "utf8" },
    );
    return { status: result.status, output: result.stdout };
  }

  /** A project with a retired, unchanged `seams-shape` and a link to it. */
  function retiredEnv(): { env: TestEnv; folder: string } {
    const env = makeEnv();
    const bundle = bundledSkillsDir();
    const folder = putCopy(env.project, bundle, "seams-work", ".agents/skills", "seams-shape");
    putLink(env.project, "seams-shape");
    return { env, folder };
  }

  const hasPython = spawnSync("python3", ["-c", "import pty"]).status === 0;

  it("asks at a terminal about the retired folder, and removes it on y", { skip: !hasPython }, () => {
    const { env, folder } = retiredEnv();
    const { output } = atTerminal(env, "y\n");
    assert.match(
      output,
      /Remove the retired skill seams-shape from \.agents\/skills\/\? It is used by \d+ agents: .*claude-code.*codex.*pi.*\. It was replaced by seams-plan and seams-route\. \[y\/N\]/,
    );
    assert.match(output, /- seams-shape in \.agents\/skills\/ \(used by .*\): removed/);
    assert.ok(!existsSync(folder));
    assert.equal(lstatSafe(path.join(env.project, ".claude", "skills", "seams-shape")), undefined);
  });

  it("keeps the folder when the answer is Enter", { skip: !hasPython }, () => {
    const { env, folder } = retiredEnv();
    const { output } = atTerminal(env, "\n");
    assert.match(output, /\[y\/N\]/);
    assert.match(output, /- seams-shape in \.agents\/skills\/ \(used by .*\): reported/);
    assert.ok(existsSync(path.join(folder, "SKILL.md")));
  });

  it("reports the retired copy without asking when no one is at a terminal", () => {
    const { env, folder } = retiredEnv();
    const result = run(env, ["skills", "update"]);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /\[y\/N\]/);
    assert.match(
      result.stdout,
      /^Retired skills:\n- seams-shape in \.agents\/skills\/ \(used by .*\): reported\n  Run `seams skills update` at a terminal to remove it\.$/m,
    );
    assert.ok(existsSync(path.join(folder, "SKILL.md")));
  });

  it("prints Updated, Retired skills, Not installed here, Left alone, and the deletion, in that order", () => {
    const env = makeEnv();
    const bundle = bundledSkillsDir();
    putCopy(env.project, bundle, "seams-plan");
    putCopy(env.project, bundle, "seams-work", ".agents/skills", "seams-shape");
    const modified = putCopy(env.project, bundle, "seams-orient");
    appendFileSync(path.join(modified, "SKILL.md"), "\nA local edit.\n");
    mkdirSync(path.join(env.project, ".agents"), { recursive: true });
    writeFileSync(path.join(env.project, ".agents", "seams-skills.json"), "{}\n");

    const result = run(env, ["skills", "update"]);
    assert.equal(result.status, 1, result.stderr);
    const at = (pattern: RegExp): number => {
      const match = pattern.exec(result.stdout);
      assert.ok(match, `${pattern} in:\n${result.stdout}`);
      return match.index;
    };
    const order = [
      at(/^Updated:$/m),
      at(/^- seams-quickstart in \.agents\/skills\/ \(required\)$/m),
      at(/^Retired skills:$/m),
      at(/^Not installed here:$/m),
      at(/^- seams-overview is not installed in \.agents\/skills\/; add it with `seams skills install --skill overview`$/m),
      at(/^Left alone:$/m),
      at(/^  \[modified\] seams-orient in \.agents\/skills\/ \(/m),
      at(/^Deleted \.agents\/seams-skills\.json; seams no longer keeps a tracking file\.$/m),
    ];
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    // seams-plan is installed and seams-work (workflow) is absent, but no
    // workflow skill is installed here, so it is not named.
    assert.doesNotMatch(result.stdout, /seams-route is not installed/);
    assert.doesNotMatch(result.stdout, /seams-adopt is not installed/);
  });

  it("prints the JSON payload and adds --scope global to the commands it names", () => {
    const env = makeEnv();
    const bundle = bundledSkillsDir();
    const globalFolder = path.join(env.home, ".agents", "skills");
    mkdirSync(globalFolder, { recursive: true });
    cpSync(path.join(bundle, "seams-plan"), path.join(globalFolder, "seams-plan"), { recursive: true });

    const json = runJson(env, ["--json", "skills", "update", "--scope", "global", "--dry-run"]);
    assert.equal(json.command, "skills update");
    assert.equal(json.scope, "global");
    assert.equal(json.dryRun, true);
    assert.deepEqual(
      Object.keys(json).filter((key) => !["schemaVersion", "command"].includes(key)).sort(),
      ["absent", "dryRun", "kept", "removedTrackingFile", "retired", "scope", "source", "targets", "warnings"],
    );
    assert.deepEqual(json.removedTrackingFile, null);
    assert.ok(
      json.absent.some(
        (item: { skill: string; command: string }) =>
          item.skill === "seams-overview" &&
          item.command === "seams skills install --skill overview --scope global",
      ),
    );
    assert.ok(!existsSync(path.join(globalFolder, "seams-review")), "the dry run wrote nothing");
  });
});
