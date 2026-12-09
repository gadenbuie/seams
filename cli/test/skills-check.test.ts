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
    // foundation skills the explicit-skill installation lacks, then deletes
    // the old tracking file the install above still wrote.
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
    // The install above still wrote the old tracking file; the dry run only plans its deletion.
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
