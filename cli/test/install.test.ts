/**
 * Tests for `seams install`: the seam for future integrations, which today
 * does exactly the skills install and says so.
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
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { listBundledSkills } from "../src/skills/bundled.ts";
import { installReportLines } from "../src/commands/install.ts";
import type { InstallReport } from "../src/skills/install.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");

/** Every bundled skill is an install target, so the count follows the source. */
const SKILL_COUNT = listBundledSkills().length;

/** The closures the accepted proposal fixes (0011, "The groups"), pinned here like the skills install tests pin them. */
const docsClosure = [
  "seams-adopt",
  "seams-orient",
  "seams-overview",
  "seams-plan",
  "seams-propose",
  "seams-quickstart",
  "seams-review",
].sort();
const workflowClosure = [
  "seams-adopt",
  "seams-orient",
  "seams-quickstart",
  "seams-review",
  "seams-route",
  "seams-track",
  "seams-work",
].sort();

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

describe("seams install", () => {
  it("installs every bundled skill for a chosen agent and writes no tracking file", () => {
    const env = makeEnv();
    const report = runJson(env, ["--json", "install", "--agent", "pi"]);

    assert.equal(report.command, "install");
    assert.equal(report.scope, "project");
    assert.equal(report.mode, "copy");
    assert.deepEqual(report.agents, ["pi"]);
    assert.equal(report.detected, false);
    assert.equal(report.targets.length, SKILL_COUNT);
    assert.ok(report.targets.every((target: { action: string }) => target.action === "install"));

    assert.ok(!existsSync(path.join(env.project, ".agents", "seams-skills.json")), "no seams-skills.json");
    assert.ok(!existsSync(path.join(env.project, "skills-lock.json")), "no lock file in a fresh project");
    assert.ok(
      existsSync(path.join(env.project, ".agents", "skills", "seams-adopt", "SKILL.md")),
      "the skill copy exists",
    );
  });

  it("says in its text output that it does exactly the skills install", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["install"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /seams install currently does exactly `seams skills install`/);
    assert.match(result.stdout, new RegExp(`Installed ${SKILL_COUNT}, unchanged 0, skipped 0, failed 0\\.`));
  });

  it("detects agents when none is given and targets only the detected set", () => {
    const env = makeEnv();
    markers(env, { claude: true, codex: true, pi: true });
    const report = runJson(env, ["--json", "install"]);

    assert.equal(report.detected, true);
    assert.deepEqual(report.agents, ["claude-code", "codex", "pi"]);
    // Every bundled skill is an install target for each of the three harnesses.
    assert.equal(report.targets.length, SKILL_COUNT * 3);
    assert.ok(
      existsSync(path.join(env.project, ".claude", "skills", "seams-adopt", "SKILL.md")),
    );
    // Exactly the expected agent directories exist; the hazard in seams#sn2t
    // (no agents option targets every supported agent, about 78) does not.
    assert.deepEqual(
      readdirSync(env.project).sort(),
      [".agents", ".claude"],
    );
  });

  it("installs into the global scope without touching the operator's real home", () => {
    const before = {
      agents: realHomeListing(".agents"),
      claude: realHomeListing(".claude"),
    };
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "install", "--scope", "global", "--agent", "pi"]);

    assert.equal(report.scope, "global");
    assert.ok(
      existsSync(path.join(env.home, ".agents", "skills", "seams-adopt", "SKILL.md")),
      "the global copy exists in the temporary home",
    );
    // XDG_STATE_HOME is set and holds no global lock, so the install creates
    // none, and seams writes no tracking file.
    assert.ok(
      !existsSync(path.join(env.home, ".local", "state", "skills", ".skill-lock.json")),
      "no global lock is created when none exists",
    );
    assert.ok(!existsSync(path.join(env.home, ".agents", "seams-skills.json")), "no seams-skills.json");
    // Nothing changed in the operator's real home.
    assert.deepEqual({ agents: realHomeListing(".agents"), claude: realHomeListing(".claude") }, before);
  });

  it("dry run prints what would be written and writes nothing", () => {
    const env = makeEnv();
    const report = runJson(env, ["--json", "install", "--agent", "pi", "--dry-run"]);

    assert.equal(report.dryRun, true);
    assert.equal(report.targets.length, SKILL_COUNT);
    assert.ok(report.targets.every((target: { action: string }) => target.action === "install"));
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("--docs and --workflow select their closures like skills install", () => {
    const docs = runJson(makeEnv(), ["--json", "install", "--agent", "pi", "--docs", "--dry-run"]);
    const workflow = runJson(makeEnv(), ["--json", "install", "--agent", "pi", "--workflow", "--dry-run"]);
    const both = runJson(makeEnv(), ["--json", "install", "--agent", "pi", "--docs", "--workflow", "--dry-run"]);
    const names = (report: { targets: { skill: string }[] }): string[] =>
      [...new Set(report.targets.map((target: { skill: string }) => target.skill))].sort();

    assert.deepEqual(names(docs), docsClosure, "--docs selects the documentation closure");
    assert.deepEqual(names(workflow), workflowClosure, "--workflow selects the workflow closure");
    assert.equal(names(both).length, SKILL_COUNT, "both flags select the complete collection");
  });

  it("exits 1 with a clear message when nothing is detected and no agent is given", () => {
    if (existsSync("/etc/codex")) return; // codex would still be detected
    const env = makeEnv();
    const result = run(env, ["install"]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /No supported agents detected/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("exits 2 for an agent the library does not know and writes nothing", () => {
    const env = makeEnv();
    const result = run(env, ["install", "--agent", "cursorr"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /Unsupported agent: cursorr/);
    assert.match(result.stderr, /Usage: seams install/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("exits 2 for usage errors", () => {
    const env = makeEnv();
    assert.equal(run(env, ["install", "--scope", "bogus"]).status, 2);
    assert.equal(run(env, ["install", "--wat"]).status, 2);
    assert.equal(run(env, ["install", "extra"]).status, 2);
  });
});

describe("installReportLines (text)", () => {
  const baseReport: InstallReport = {
    scope: "project",
    mode: "copy",
    agents: ["pi"],
    detected: true,
    dryRun: false,
    source: "/bundled",
    warnings: [],
    targets: [
      {
        skill: "seams-orient",
        agent: "pi",
        action: "skipped (modified)",
        path: "/project/.agents/skills/seams-orient",
      },
    ],
  };

  it("shows skipped targets with their paths alongside the outcome counts", () => {
    assert.deepEqual(installReportLines(baseReport), [
      "Agents detected: pi",
      "",
      "| Skill | Agent | Action | Path |",
      "| --- | --- | --- | --- |",
      "| seams-orient | pi | skipped (modified) | /project/.agents/skills/seams-orient |",
      "",
      "Installed 0, unchanged 0, skipped 1, failed 0.",
    ]);
  });

  it("lists unique skill names and destination directories for routine installs", () => {
    const lines = installReportLines({
      ...baseReport,
      detected: false,
      agents: ["claude-code", "codex", "pi"],
      targets: [
        { skill: "seams-track", agent: "pi", action: "install", path: "/project/.agents/skills/seams-track" },
        { skill: "seams-track", agent: "codex", action: "install", path: "/project/.agents/skills/seams-track" },
        { skill: "seams-track", agent: "claude-code", action: "install", path: "/project/.claude/skills/seams-track" },
        { skill: "seams-orient", agent: "pi", action: "install", path: "/project/.agents/skills/seams-orient" },
        { skill: "seams-work", agent: "pi", action: "unchanged", path: "/project/.agents/skills/seams-work" },
      ],
    });
    assert.deepEqual(lines, [
      "Installed skills into:",
      "",
      "- `/project/.agents/skills`",
      "- `/project/.claude/skills`",
      "",
      "Installed skills: seams-orient, seams-track",
      "",
      "Installed 4, unchanged 1, skipped 0, failed 0.",
    ]);
  });

  it("reports failed targets with their reasons without listing successful target paths", () => {
    const lines = installReportLines({
      ...baseReport,
      targets: [
        { skill: "seams-track", agent: "pi", action: "install", path: "/project/.agents/skills/seams-track" },
        { skill: "seams-orient", agent: "pi", action: "failed", reason: "permission denied", path: "/project/.agents/skills/seams-orient" },
      ],
    });
    assert.ok(lines.includes("Installed skills: seams-track"));
    assert.ok(lines.includes("| seams-orient | pi | failed (permission denied) | /project/.agents/skills/seams-orient |"));
    assert.ok(!lines.some((line) => line.includes("/skills/seams-track")));
    assert.equal(lines.at(-1), "Installed 1, unchanged 0, skipped 0, failed 1.");
  });

  it("ends a dry run with the nothing-written notice", () => {
    const lines = installReportLines({
      ...baseReport,
      dryRun: true,
      targets: [
        { skill: "seams-track", agent: "pi", action: "install", path: "/project/.agents/skills/seams-track" },
      ],
    });
    assert.ok(lines.includes("Would install skills into:"));
    assert.ok(lines.includes("Would install skills: seams-track"));
    assert.equal(lines.at(-1), "Dry run: nothing written.");
  });
});
