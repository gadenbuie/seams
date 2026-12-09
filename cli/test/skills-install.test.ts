/**
 * Tests for `seams skills install` and the install layer: preflight, scopes,
 * modes, dry run, modified-copy preservation, failure isolation, metadata,
 * and the `skills list` installation state.
 *
 * Every CLI run uses a temporary HOME and a temporary project directory, with
 * CLAUDE_CONFIG_DIR, CODEX_HOME, and XDG_STATE_HOME pointed into the
 * temporary home before the child process (and so before the library, which
 * captures the home directory at import time) starts. No test touches the
 * operator's real agent settings or home directory, and no test sends
 * telemetry.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { bundledSkillsDir, listBundledSkills } from "../src/skills/bundled.ts";
import { skillContentHash, skillFolderHash } from "../src/skills/hash.ts";
import { installSkills } from "../src/skills/install.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");
const FIXTURE_V1 = path.join(import.meta.dirname, "fixtures", "skills-v1");
const FIXTURE_V2 = path.join(import.meta.dirname, "fixtures", "skills-v2");

/** Every bundled skill is an install target, so the count follows the source. */
const SKILL_COUNT = listBundledSkills().length;
/** Every bundled skill name, in sorted order. */
const allBundledSkills = listBundledSkills().map((skill) => skill.name).sort();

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

describe("seams skills install", () => {
  it("installs into a project with copy mode and records seams metadata", () => {
    const env = makeEnv();
    const report = runJson(env, [
      "--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient",
    ]);

    const installed = path.join(env.project, ".agents", "skills", "seams-orient");
    assert.ok(existsSync(path.join(installed, "SKILL.md")), "the skill copy exists");
    assert.ok(
      !existsSync(path.join(env.project, ".claude")),
      "claude-code is not touched when it is not selected",
    );

    assert.equal(report.command, "skills install");
    assert.equal(report.scope, "project");
    assert.equal(report.mode, "copy");
    assert.deepEqual(report.agents, ["pi"]);
    assert.equal(report.detected, false);
    assert.deepEqual(
      report.targets.map((t: { skill: string; agent: string; action: string }) => [t.skill, t.agent, t.action]),
      [["seams-orient", "pi", "install"]],
    );

    // With no lock file already present, install creates none (proposal 0016:
    // the library's lock is used only when it exists).
    assert.ok(!existsSync(path.join(env.project, "skills-lock.json")), "no lock file in a fresh project");

    // And no tracking file: the report's hash matches the installed copy's
    // content hash, the value its stamp carries.
    assert.ok(!existsSync(path.join(env.project, ".agents", "seams-skills.json")), "no seams-skills.json");
    const skillMd = readFileSync(path.join(installed, "SKILL.md"), "utf8");
    assert.match(skillMd, /^  seams-hash: [0-9a-f]{64}$/m, "the installed SKILL.md carries its stamp");
    assert.equal(report.targets[0].hash, skillContentHash(installed));
  });

  it("installs into the global scope and changes nothing outside the temporary home", () => {
    const before = { agents: realHomeListing(".agents"), claude: realHomeListing(".claude") };
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, [
      "--json", "skills", "install", "--scope", "global", "--agent", "pi", "--skill", "seams-orient",
    ]);

    assert.equal(report.scope, "global");
    assert.ok(existsSync(path.join(env.home, ".agents", "skills", "seams-orient", "SKILL.md")));
    // XDG_STATE_HOME is set and holds no global lock, so the install creates
    // none: the library's lock is used only when it already exists.
    assert.ok(
      !existsSync(path.join(env.home, ".local", "state", "skills", ".skill-lock.json")),
      "no global lock is created when none exists",
    );
    assert.ok(!existsSync(path.join(env.home, ".agents", "seams-skills.json")), "no seams-skills.json");

    // Nothing changed in the operator's real home.
    assert.deepEqual({ agents: realHomeListing(".agents"), claude: realHomeListing(".claude") }, before);
  });

  it("updates an existing skills-lock.json with the skills it installs", async () => {
    const env = makeEnv();
    // Create a real lock file first, the way an earlier library install
    // would have, so this install has one to keep current.
    const lib = await import("skills");
    const source = await lib.resolveSource(bundledSkillsDir());
    await lib.installSkills(source, {
      cwd: env.project,
      scope: "project",
      mode: "copy",
      agents: ["pi"],
      skills: ["seams-adopt"],
      telemetry: false,
      lockfile: true,
    });
    assert.ok(existsSync(path.join(env.project, "skills-lock.json")), "the library wrote its lock");

    // Remove the copy so the CLI install reinstalls it, and install another
    // skill beside it: the lock must name both afterwards.
    rmSync(path.join(env.project, ".agents", "skills", "seams-adopt"), { recursive: true });
    const report = runJson(env, [
      "--json", "skills", "install", "--agent", "pi", "--skill", "seams-adopt", "--skill", "seams-orient",
    ]);
    assert.ok(report.targets.every((t: { action: string }) => t.action === "install"));

    const lock = JSON.parse(readFileSync(path.join(env.project, "skills-lock.json"), "utf8"));
    const lockSkills = Object.keys(lock.skills ?? {});
    assert.ok(lockSkills.includes("seams-adopt"), "the reinstalled skill is in the lock");
    assert.ok(lockSkills.includes("seams-orient"), "the newly installed skill is in the lock");
  });

  it("detects agents when none is given and targets only the detected set", () => {
    const env = makeEnv();
    markers(env, { claude: true, codex: true, pi: true });
    const report = runJson(env, ["--json", "skills", "install"]);

    assert.equal(report.detected, true);
    assert.deepEqual(report.agents, ["claude-code", "codex", "pi"]);
    assert.ok(existsSync(path.join(env.project, ".claude", "skills", "seams-orient", "SKILL.md")));
    assert.ok(existsSync(path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md")));

    // Exactly the expected agent directories exist; the hazard in seams#sn2t
    // (no agents option targets every supported agent, about 78) does not.
    assert.deepEqual(
      readdirSync(env.project).sort(),
      [".agents", ".claude"],
    );

    // Every bundled skill is installed for every detected agent.
    assert.equal(report.targets.length, SKILL_COUNT * 3);
    for (const target of report.targets) {
      assert.equal(target.action, "install");
    }
    assert.ok(!existsSync(path.join(env.project, ".agents", "seams-skills.json")), "no seams-skills.json");
  });

  it("dry run prints what would be written and writes nothing", () => {
    const env = makeEnv();
    const report = runJson(env, [
      "--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient", "--dry-run",
    ]);

    assert.equal(report.dryRun, true);
    assert.equal(report.targets[0].action, "install");
    assert.equal(
      report.targets[0].path,
      path.join(env.project, ".agents", "skills", "seams-orient"),
    );
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("a second install of an identical copy is unchanged and rewrites nothing", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    const installed = path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md");
    const before = statSync(installed).mtimeMs;

    const report = runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    assert.deepEqual(
      report.targets.map((t: { action: string }) => t.action),
      ["unchanged"],
    );
    assert.equal(statSync(installed).mtimeMs, before, "the ok copy was not rewritten");
  });

  it("preserves a modified copy and never passes it to the library", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    const installed = path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md");
    const original = readFileSync(installed, "utf8");
    writeFileSync(installed, original + "\n<!-- hand edit -->\n");

    const result = run(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    assert.equal(result.status, 1, "a modified copy is a finding");
    const report = JSON.parse(result.stdout);
    assert.deepEqual(
      report.targets.map((t: { action: string }) => t.action),
      ["skipped (modified)"],
    );
    // The hand edit survives: the library never saw the copy.
    assert.ok(readFileSync(installed, "utf8").includes("hand edit"));
  });

  it("installs symlinks with the canonical copy in .agents/skills", () => {
    const env = makeEnv();
    const report = runJson(env, [
      "--json", "skills", "install", "--symlink", "--agent", "claude-code", "--skill", "seams-orient",
    ]);

    assert.equal(report.mode, "symlink");
    const canonical = path.join(env.project, ".agents", "skills", "seams-orient");
    const link = path.join(env.project, ".claude", "skills", "seams-orient");
    assert.ok(existsSync(path.join(canonical, "SKILL.md")), "canonical copy exists");
    assert.ok(lstatSync(link).isSymbolicLink(), "claude-code gets a symlink");
    assert.equal(report.targets[0].path, link);

    assert.ok(!existsSync(path.join(env.project, ".agents", "seams-skills.json")), "no seams-skills.json");
  });

  // The library's eve and promptscript agents have no global skills folder;
  // that must only stop a global install.
  it("installs into a project for an agent with no global skills folder", () => {
    const env = makeEnv();
    const eve = runJson(env, [
      "--json", "skills", "install", "--agent", "eve", "--skill", "seams-orient",
    ]);
    assert.deepEqual(eve.agents, ["eve"]);
    assert.ok(existsSync(path.join(env.project, "agent", "skills", "seams-orient", "SKILL.md")));

    const promptscript = runJson(env, [
      "--json", "skills", "install", "--agent", "promptscript", "--skill", "seams-orient",
    ]);
    assert.deepEqual(promptscript.agents, ["promptscript"]);
    assert.ok(existsSync(path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md")));
  });

  it("a global install for an agent with no global skills folder fails", () => {
    const env = makeEnv();
    const result = run(env, [
      "--json", "skills", "install", "--scope", "global", "--agent", "eve", "--skill", "seams-orient",
    ]);
    assert.notEqual(result.status, 0);
    assert.match(result.stdout + result.stderr, /no global skills directory for eve/);
  });

  // Windows does not enforce read-only directory modes.
  it("a failed target does not stop the run and is never recorded as installed", { skip: process.platform === "win32" }, () => {
    const env = makeEnv();
    markers(env, { claude: true, pi: true });
    // Make claude-code's skills directory exist but read-only, so its write
    // fails while pi's universal target installs normally.
    const claudeSkills = path.join(env.project, ".claude", "skills");
    mkdirSync(claudeSkills, { recursive: true });
    chmodSync(claudeSkills, 0o555);
    try {
      const result = run(env, ["--json", "skills", "install", "--agent", "claude-code", "--agent", "pi", "--skill", "seams-orient"]);
      assert.equal(result.status, 1, "a failed target is a finding");
      const report = JSON.parse(result.stdout);
      const actions = new Map(report.targets.map((t: { agent: string; action: string }) => [t.agent, t.action]));
      assert.equal(actions.get("pi"), "install");
      assert.equal(actions.get("claude-code"), "failed");

      // The other target is installed; the failed one is not.
      assert.ok(existsSync(path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md")));
      assert.ok(!existsSync(path.join(env.project, ".claude", "skills", "seams-orient")), "the failed target wrote nothing");
    } finally {
      chmodSync(claudeSkills, 0o755);
    }
  });

  it("exits 1 with a clear message when nothing is detected and no agent is given", () => {
    if (existsSync("/etc/codex")) return; // codex would still be detected
    const env = makeEnv();
    const result = run(env, ["skills", "install"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No supported agents detected/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("exits 2 for an agent the library does not know and writes nothing", () => {
    const env = makeEnv();
    const result = run(env, ["skills", "install", "--agent", "cursorr"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Unsupported agent: cursorr/);
    assert.match(result.stderr, /the skills library supports/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("installs for any agent the library supports, e.g., cursor", () => {
    const env = makeEnv();
    const report = runJson(env, [
      "--json", "skills", "install", "--agent", "cursor", "--skill", "seams-orient",
    ]);
    assert.deepEqual(report.agents, ["cursor"]);
    // cursor is a universal agent: its project skills directory is the
    // canonical .agents/skills, and the copy is there.
    assert.ok(existsSync(path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md")));
    assert.deepEqual(
      report.targets.map((t: { agent: string; action: string }) => [t.agent, t.action]),
      [["cursor", "install"]],
    );
  });

  it("installs into a non-universal agent's own folder, e.g., windsurf", () => {
    const env = makeEnv();
    const report = runJson(env, [
      "--json", "skills", "install", "--agent", "windsurf", "--skill", "seams-orient",
    ]);
    assert.ok(
      existsSync(path.join(env.project, ".windsurf", "skills", "seams-orient", "SKILL.md")),
      "the copy is in windsurf's own skills folder",
    );
    assert.ok(!existsSync(path.join(env.project, ".agents", "skills")), "the canonical folder is not created for one agent");
  });

  it("exits 1 with the valid names without the prefix for an unknown skill", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["skills", "install", "--agent", "pi", "--skill", "nope"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Unknown skill: nope/);
    assert.match(result.stderr, /\bwork\b/);
    assert.match(result.stderr, /\(the seams- prefix is optional\)/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("installs seams-orient when the skill is named without the seams- prefix", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, [
      "--json", "skills", "install", "--agent", "pi", "--skill", "orient",
    ]);
    assert.deepEqual(
      report.targets.map((t: { skill: string }) => t.skill),
      ["seams-orient"],
    );
    const copy = path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md");
    assert.ok(existsSync(copy), copy);
  });

  it("a second symlink install is unchanged for claude-code and a universal agent", () => {
    const env = makeEnv();
    const once = (args: string[]) => runJson(env, ["--json", "skills", "install", ...args]);
    once(["--symlink", "--agent", "claude-code", "--skill", "seams-orient"]);
    const again = once(["--symlink", "--agent", "claude-code", "--skill", "seams-orient"]);
    assert.deepEqual(
      again.targets.map((t: { agent: string; action: string }) => [t.agent, t.action]),
      [["claude-code", "unchanged"]],
    );

    once(["--symlink", "--agent", "pi", "--skill", "seams-orient"]);
    const piAgain = once(["--symlink", "--agent", "pi", "--skill", "seams-orient"]);
    assert.deepEqual(
      piAgain.targets.map((t: { agent: string; action: string }) => [t.agent, t.action]),
      [["pi", "unchanged"]],
    );
  });

  it("never hands a modified copy at the link path to a symlink install", () => {
    // A hand-copied skill sits where claude-code's symlink would go, with
    // edits the bundled copy does not have. A symlink-mode install must
    // report it skipped (modified) instead of letting the library replace
    // the folder with a symlink and lose the changes.
    const env = makeEnv();
    const linkPath = path.join(env.project, ".claude", "skills", "seams-orient");
    mkdirSync(path.dirname(linkPath), { recursive: true });
    cpSync(path.join(bundledSkillsDir(), "seams-orient"), linkPath, { recursive: true });
    const edited = readFileSync(path.join(linkPath, "SKILL.md"), "utf8");
    writeFileSync(path.join(linkPath, "SKILL.md"), edited + "\n<!-- hand edit -->\n");

    const result = run(env, [
      "--json", "skills", "install", "--symlink", "--agent", "claude-code", "--skill", "seams-orient",
    ]);
    assert.equal(result.status, 1, "a modified copy is a finding");
    const report = JSON.parse(result.stdout);
    assert.deepEqual(
      report.targets.map((t: { action: string }) => t.action),
      ["skipped (modified)"],
    );
    assert.ok(readFileSync(path.join(linkPath, "SKILL.md"), "utf8").includes("hand edit"));
    // No canonical copy was created either: the run stopped before writing.
    assert.ok(!existsSync(path.join(env.project, ".agents", "skills", "seams-orient")));
  });

  it("exits 2 for usage errors", () => {
    const env = makeEnv();
    assert.equal(run(env, ["skills", "install", "--scope", "bogus"]).status, 2);
    assert.equal(run(env, ["skills", "install", "--wat"]).status, 2);
    assert.equal(run(env, ["skills", "install", "extra"]).status, 2);
  });
});

describe("group selection", () => {
  // The closures the accepted proposal fixes (0011, "The groups"), pinned
  // here so a frontmatter change that moves a skill between groups fails a
  // test instead of silently changing what an installation selects.
  const docsGroup = [
    "seams-adopt",
    "seams-orient",
    "seams-overview",
    "seams-plan",
    "seams-propose",
    "seams-quickstart",
    "seams-review",
  ].sort();
  const workflowGroup = [
    "seams-adopt",
    "seams-orient",
    "seams-quickstart",
    "seams-review",
    "seams-route",
    "seams-track",
    "seams-work",
  ].sort();

  /** The distinct skills an install report targets, sorted. */
  function selected(report: { targets: { skill: string }[] }): string[] {
    return [...new Set(report.targets.map((target) => target.skill))].sort();
  }

  it("the default and both flags select every bundled skill", async () => {
    const project = mkdtempSync(path.join(tmpdir(), "seams-groups-"));
    try {
      const defaults = await installSkills({ cwd: project, scope: "project", mode: "copy", agents: ["pi"] });
      assert.deepEqual(selected(defaults), allBundledSkills);
      rmSync(project, { recursive: true, force: true });

      mkdirSync(project, { recursive: true });
      const both = await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        groups: ["docs", "workflow"],
      });
      assert.deepEqual(selected(both), allBundledSkills);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("each single flag selects exactly its closure", async () => {
    const project = mkdtempSync(path.join(tmpdir(), "seams-groups-"));
    try {
      const docs = await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        groups: ["docs"],
      });
      assert.deepEqual(selected(docs), docsGroup);
      rmSync(project, { recursive: true, force: true });

      mkdirSync(project, { recursive: true });
      const workflow = await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        groups: ["workflow"],
      });
      assert.deepEqual(selected(workflow), workflowGroup);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("a dry run through the CLI reports the workflow closure", () => {
    const env = makeEnv();
    const report = runJson(env, ["--json", "skills", "install", "--workflow", "--agent", "pi", "--dry-run"]);
    assert.deepEqual(
      [...new Set(report.targets.map((t: { skill: string }) => t.skill))].sort(),
      workflowGroup,
    );
    assert.deepEqual(readdirSync(env.project).sort(), [], "a dry run writes nothing");
  });

  it("repeated --skill joins the closure and deduplicates against it", () => {
    const env = makeEnv();
    const report = runJson(env, [
      "--json", "skills", "install", "--workflow",
      "--skill", "seams-track", "--skill", "seams-overview",
      "--agent", "pi", "--dry-run",
    ]);
    assert.deepEqual(
      [...new Set(report.targets.map((t: { skill: string }) => t.skill))].sort(),
      [...workflowGroup, "seams-overview"].sort(),
    );
  });

  it("explicit skills join a group selection by union, and unknown names still fail", async () => {
    const project = mkdtempSync(path.join(tmpdir(), "seams-groups-"));
    try {
      const report = await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        groups: ["workflow"],
        skills: ["seams-overview", "seams-track"],
        dryRun: true,
      });
      assert.deepEqual(selected(report), [...workflowGroup, "seams-overview"].sort());
      await assert.rejects(
        installSkills({ cwd: project, scope: "project", mode: "copy", groups: ["docs"], skills: ["nope"] }),
        /Unknown skill: nope/,
      );
      await assert.rejects(
        installSkills({ cwd: project, scope: "project", mode: "copy", groups: ["bogus"] }),
        /Unknown skill group: bogus/,
      );
      assert.deepEqual(readdirSync(project).sort(), [], "nothing was written");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("an install never removes an unselected or previously installed skill", async () => {
    const env = makeEnv();
    runJson(env, ["--json", "skills", "install", "--agent", "pi"]);
    runJson(env, ["--json", "skills", "install", "--docs", "--agent", "pi"]);

    const installed = path.join(env.project, ".agents", "skills");
    assert.deepEqual(readdirSync(installed).sort(), allBundledSkills);
  });

  // Windows does not enforce read-only directory modes.
  it("a run that writes nothing leaves no tracking file in a fresh project", { skip: process.platform === "win32" }, () => {
    const env = makeEnv();
    markers(env, { claude: true, pi: true });
    // Both destinations exist but are read-only, so every write fails.
    const claudeSkills = path.join(env.project, ".claude", "skills");
    const canonical = path.join(env.project, ".agents");
    mkdirSync(claudeSkills, { recursive: true });
    mkdirSync(canonical, { recursive: true });
    chmodSync(claudeSkills, 0o555);
    chmodSync(canonical, 0o555);
    try {
      const result = run(env, ["--json", "skills", "install", "--agent", "claude-code", "--agent", "pi"]);
      assert.equal(result.status, 1, "failed targets are findings");
      const report = JSON.parse(result.stdout);
      assert.ok(report.targets.length > 0);
      assert.ok(report.targets.every((t: { action: string }) => t.action === "failed"));
      assert.ok(!existsSync(path.join(env.project, ".agents", "seams-skills.json")), "no tracking file without a write");
    } finally {
      chmodSync(claudeSkills, 0o755);
      chmodSync(canonical, 0o755);
    }
  });
});

describe("seams skills list installation state", () => {
  it("reports installed, outdated, modified, unmanaged, and not installed by scope", () => {
    const env = makeEnv();
    const list = (args: string[]) =>
      runJson(env, ["--json", "skills", "list", ...args]).skills as {
        name: string;
        installation: { state: string; path?: string; hash?: string };
      }[];
    const stateOf = (rows: ReturnType<typeof list>, name: string) =>
      rows.find((row) => row.name === name)?.installation.state;

    // Nothing installed anywhere yet.
    assert.equal(stateOf(list([]), "seams-orient"), "not-installed");
    assert.equal(stateOf(list(["--scope", "global"]), "seams-orient"), "not-installed");

    // Install in project scope for pi.
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    let rows = list([]);
    assert.equal(stateOf(rows, "seams-orient"), "installed");
    assert.equal(stateOf(rows, "seams-work"), "not-installed");
    assert.equal(stateOf(list(["--scope", "global"]), "seams-orient"), "not-installed");
    const installedRow = rows.find((row) => row.name === "seams-orient");
    assert.match(installedRow!.installation.path!, /\.agents[/\\]skills[/\\]seams-orient$/);

    // A copy the disk holds but the bundle differs from is unmanaged: the
    // disk alone judges, so an identical copy of a bundled skill is simply
    // installed, wherever it sits.
    mkdirSync(path.join(env.project, ".claude", "skills"), { recursive: true });
    cpSync(path.join(bundledSkillsDir(), "seams-work"), path.join(env.project, ".claude", "skills", "seams-work"), { recursive: true });
    rows = list([]);
    assert.equal(stateOf(rows, "seams-work"), "installed");
    writeFileSync(
      path.join(env.project, ".claude", "skills", "seams-work", "SKILL.md"),
      "an edited stray copy\n",
    );
    rows = list([]);
    assert.equal(stateOf(rows, "seams-work"), "unmanaged");

    // A modified copy is reported: the stamp no longer matches the content.
    const installedFile = path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md");
    writeFileSync(installedFile, readFileSync(installedFile, "utf8") + "\nhand edit\n");
    assert.equal(stateOf(list([]), "seams-orient"), "modified");

    // A copy that is gone is not installed: the disk is the only record.
    rmSync(path.join(env.project, ".agents", "skills", "seams-orient"), { recursive: true });
    assert.equal(stateOf(list([]), "seams-orient"), "not-installed");

    // Text output leaves the tracking state out of the list entirely; the
    // JSON envelope and `skills check` report it.
    const text = run(env, ["skills", "list"]).stdout;
    assert.match(text, /^- `seams-orient`$/m);
    assert.doesNotMatch(text, /not-installed/);
  });
});

describe("install layer internals", () => {
  it("matches the library's computedHash byte for byte (lock cross-check)", async () => {
    const project = mkdtempSync(path.join(tmpdir(), "seams-xcheck-"));
    try {
      const lib = await import("skills");
      const source = await lib.resolveSource(bundledSkillsDir());
      await lib.installSkills(source, {
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        skills: ["seams-route"],
        telemetry: false,
      });
      const installed = path.join(project, ".agents", "skills", "seams-route");
      const lock = JSON.parse(readFileSync(path.join(project, "skills-lock.json"), "utf8"));
      assert.equal(lock.skills["seams-route"].computedHash, skillFolderHash(installed));
      assert.equal(
        skillFolderHash(path.join(bundledSkillsDir(), "seams-route")),
        skillFolderHash(installed),
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("makes no network calls and disables telemetry", async () => {
    const project = mkdtempSync(path.join(tmpdir(), "seams-net-"));
    const calls: unknown[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (...args: unknown[]) => {
      calls.push(args);
      throw new Error("network disabled in test");
    }) as typeof fetch;
    try {
      const report = await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        skills: ["seams-orient"],
      });
      assert.equal(process.env.DISABLE_TELEMETRY, "1");
      assert.deepEqual(calls, []);
      assert.deepEqual(
        report.targets.map((t) => t.action),
        ["install"],
      );
      assert.ok(existsSync(path.join(project, ".agents", "skills", "seams-orient", "SKILL.md")));
    } finally {
      globalThis.fetch = originalFetch;
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("installs from the bundled directory and reports it", async () => {
    const project = mkdtempSync(path.join(tmpdir(), "seams-src-"));
    try {
      const report = await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
      });
      assert.equal(report.source, bundledSkillsDir());
      assert.equal(report.targets.length, SKILL_COUNT);
      assert.equal(report.detected, false);
      for (const target of report.targets) {
        assert.ok(existsSync(path.join(target.path, "SKILL.md")), target.path);
      }
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("a stray byte-identical copy is unchanged and another agent's older copy is left alone", async () => {
    // With no record to adopt into, the disk alone decides: a copy that
    // matches the bundle is already installed and is not rewritten, and an
    // older copy installed for another agent is not this install's to touch.
    const project = mkdtempSync(path.join(tmpdir(), "seams-adopt-"));
    try {
      await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["pi"],
        skills: ["seams-orient"],
        sourceDir: FIXTURE_V1,
      });
      const piCopy = path.join(project, ".agents", "skills", "seams-orient", "SKILL.md");
      const piBefore = statSync(piCopy).mtimeMs;
      const stray = path.join(project, ".claude", "skills", "seams-orient");
      mkdirSync(path.dirname(stray), { recursive: true });
      cpSync(path.join(FIXTURE_V2, "seams-orient"), stray, { recursive: true });

      const report = await installSkills({
        cwd: project,
        scope: "project",
        mode: "copy",
        agents: ["claude-code"],
        skills: ["seams-orient"],
        sourceDir: FIXTURE_V2,
      });
      assert.deepEqual(
        report.targets.map((t) => [t.agent, t.action]),
        [["claude-code", "unchanged"]],
      );
      assert.equal(statSync(piCopy).mtimeMs, piBefore, "pi's older copy is untouched");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("rejects an unsupported agent or unknown skill before writing", async () => {
    const project = mkdtempSync(path.join(tmpdir(), "seams-reject-"));
    try {
      await assert.rejects(
        installSkills({ cwd: project, scope: "project", mode: "copy", agents: ["cursorr"] }),
        /Unsupported agent: cursorr/,
      );
      await assert.rejects(
        installSkills({ cwd: project, scope: "project", mode: "copy", agents: ["pi"], skills: ["nope"] }),
        /Unknown skill: nope/,
      );
      assert.deepEqual(readdirSync(project).sort(), []);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });
});
