/**
 * Tests for `seams init`: agent mode (noninteractive, hands adoption to the
 * agent to the bundled seams-adopt skill), the human-mode prompts, mode
 * selection from the running-inside environment signals, the non-TTY
 * fallback, and dry runs.
 *
 * A project-scope install selects every bundled skill except `seams-adopt`
 * (the adoption follow-through proposal): the skill runs once in a project
 * and its text reaches the agent in the handoff, so no installed copy is
 * needed. A global-scope install keeps every bundled skill.
 *
 * Every CLI run uses a temporary HOME and a temporary project directory, with
 * the detection variables pointed into the temporary home before the child
 * process (and so before the library, which captures the home directory at
 * import time) starts. The human-mode prompts are tested directly over
 * PassThrough streams (the CLI-level child runs have no TTY, which selects
 * agent mode). No test touches the operator's real agent settings or home
 * directory, and no test sends telemetry.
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
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { after, describe, it } from "node:test";
import { listBundledSkills } from "../src/skills/bundled.ts";
import {
  agentInstructions,
  chooseInitMode,
  humanNextSteps,
  initSelection,
  initSkillNames,
  insideAgentSignals,
  promptForChoices,
  PromptAbortedError,
} from "../src/commands/init.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");

/** The human-mode scope prompt, which offers skipping the installation. */
const SCOPE_PROMPT =
  "Install the seams skills for this project, globally, or skip installation? [project/global/skip] (default: skip) ";

/** Every bundled skill is an install target, so the count follows the source. */
const SKILL_COUNT = listBundledSkills().length;
/** Every bundled skill name, in sorted order. */
const allSkills = listBundledSkills().map((skill) => skill.name).sort();
/** What a project-scope init installs: every bundled skill except seams-adopt. */
const projectSkills = allSkills.filter((name) => name !== "seams-adopt");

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

/**
 * Child-process environment isolating every home path into `env.home`;
 * `unset` removes detection variables (so only the tested signal remains).
 */
function childEnv(env: TestEnv, unset: string[] = []): NodeJS.ProcessEnv {
  const result: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: env.home,
    USERPROFILE: env.home,
    CLAUDE_CONFIG_DIR: path.join(env.home, ".claude"),
    CODEX_HOME: path.join(env.home, ".codex"),
    XDG_STATE_HOME: path.join(env.home, ".local", "state"),
    DISABLE_TELEMETRY: "1",
  };
  for (const key of unset) delete result[key];
  return result;
}

function run(env: TestEnv, args: string[], options: { env?: NodeJS.ProcessEnv } = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    cwd: env.project,
    env: options.env ?? childEnv(env),
    encoding: "utf8",
  });
}

function runJson(env: TestEnv, args: string[], options: { env?: NodeJS.ProcessEnv } = {}) {
  const result = run(env, args, options);
  assert.equal(result.status, 0, `${args.join(" ")} failed:\n${result.stderr}`);
  return JSON.parse(result.stdout);
}

/** Sorted file names of a directory in the operator's real home, or null. */
function realHomeListing(dir: string): string[] | null {
  const target = path.join(homedir(), dir);
  return existsSync(target) ? readdirSync(target).sort() : null;
}

/**
 * Drive `promptForChoices` through a scripted conversation: each time a
 * prompt appears on the output stream, the next answer is written; when the
 * answers run out, the input ends (as Ctrl-D would).
 */
function scriptedDialog(
  answers: string[],
  given?: { scope?: "project" | "global"; detected?: string[]; installSkills?: boolean },
) {
  const input = new PassThrough();
  const output = new PassThrough();
  let index = 0;
  const chunks: string[] = [];
  output.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    chunks.push(text);
    if (text.includes("?")) {
      if (index < answers.length) input.write(answers[index++] + "\n");
      else input.end();
    }
  });
  const promise = promptForChoices(input, output, given);
  return {
    promise,
    output: () => chunks.join(""),
  };
}

describe("init mode selection", () => {
  it("--agent always selects agent mode", () => {
    assert.deepEqual(chooseInitMode({ agentFlag: true, isTty: true, inside: ["CLAUDECODE"] }), {
      mode: "agent",
      reason: "--agent",
      inside: [],
    });
  });

  it("without a TTY the command behaves as agent mode", () => {
    assert.deepEqual(chooseInitMode({ agentFlag: false, isTty: false, inside: ["CLAUDECODE"] }), {
      mode: "agent",
      reason: "no TTY",
      inside: [],
    });
  });

  it("a running-inside signal selects agent mode on a TTY", () => {
    assert.deepEqual(
      chooseInitMode({ agentFlag: false, isTty: true, inside: ["CLAUDECODE", "CODEX_SANDBOX"] }),
      { mode: "agent", reason: "inside agent", inside: ["CLAUDECODE", "CODEX_SANDBOX"] },
    );
  });

  it("a TTY with no inside signal gets human mode", () => {
    assert.deepEqual(chooseInitMode({ agentFlag: false, isTty: true, inside: [] }), {
      mode: "human",
      reason: "interactive",
      inside: [],
    });
  });
});

describe("insideAgentSignals", () => {
  /** The env variable the vendored `skills` library checks for each signal,
   * minus the human-shell variables this list deliberately drops. */
  const CASES: Array<[string, NodeJS.ProcessEnv]> = [
    ["AI_AGENT", { AI_AGENT: " codex " }],
    ["CURSOR_AGENT", { CURSOR_AGENT: "1" }],
    ["CURSOR_EXTENSION_HOST_ROLE", { CURSOR_EXTENSION_HOST_ROLE: "agent-exec" }],
    ["GEMINI_CLI", { GEMINI_CLI: "true" }],
    ["CODEX_SANDBOX", { CODEX_SANDBOX: "1" }],
    ["CODEX_CI", { CODEX_CI: "1" }],
    ["CODEX_THREAD_ID", { CODEX_THREAD_ID: "7" }],
    ["ANTIGRAVITY_AGENT", { ANTIGRAVITY_AGENT: "1" }],
    ["AUGMENT_AGENT", { AUGMENT_AGENT: "1" }],
    ["OPENCODE", { OPENCODE: "1" }],
    ["OPENCODE_CLIENT", { OPENCODE_CLIENT: "ws://x" }],
    ["CLAUDECODE", { CLAUDECODE: "1" }],
    ["CLAUDE_CODE", { CLAUDE_CODE: "1" }],
  ];

  it("matches each running-inside variable the vendored library checks", () => {
    for (const [name, env] of CASES) {
      assert.deepEqual(insideAgentSignals(env), [name], `${name} must be an inside signal`);
    }
  });

  it("does not count near matches or empty values", () => {
    assert.deepEqual(insideAgentSignals({ AI_AGENT: "   " }), []);
    assert.deepEqual(insideAgentSignals({ CURSOR_EXTENSION_HOST_ROLE: "extension" }), []);
    assert.deepEqual(insideAgentSignals({ OPENCODE: "0" }), []);
    assert.deepEqual(
      insideAgentSignals({ CLAUDECODE: "", CLAUDE_CODE: "", CODEX_SANDBOX: "" }),
      [],
    );
  });

  it("human-shell variables are not inside signals, unlike the vendored list", () => {
    // Deliberate divergences from the vendored `skills` library's
    // `isRunningInAgent` (see insideAgentSignals): Cursor's integrated
    // terminal sets CURSOR_TRACE_ID for every command, human-typed included;
    // Replit sets REPL_ID across its workspaces; the COPILOT_* variables are
    // user-exported Copilot CLI settings, one a credential.
    assert.deepEqual(
      insideAgentSignals({
        CURSOR_TRACE_ID: "trace-1",
        REPL_ID: "replid-1",
        COPILOT_MODEL: "gpt-4o",
        COPILOT_ALLOW_ALL: "true",
        COPILOT_GITHUB_TOKEN: "token",
      }),
      [],
    );
  });

  it("installed-harness variables and markers are not inside signals", () => {
    // The installed-harness detection variables the library's `detectAgents`
    // reads (seams#sn2t, "Agent detection and mapping") must not force agent
    // mode on a TTY; the markers (~/.claude, ~/.codex, ~/.pi/agent) are
    // filesystem state and never reach this function at all.
    assert.deepEqual(
      insideAgentSignals({
        CLAUDE_CONFIG_DIR: "/home/u/.claude",
        CODEX_HOME: "/home/u/.codex",
        HOME: "/home/u",
      }),
      [],
    );
  });

  it("an empty environment has no inside signals", () => {
    assert.deepEqual(insideAgentSignals({}), []);
  });
});

describe("initSkillNames", () => {
  it("a project install selects every bundled skill except seams-adopt", () => {
    assert.deepEqual(initSkillNames("project"), projectSkills);
  });

  it("a global install takes every bundled skill, so it passes no list", () => {
    assert.equal(initSkillNames("global"), undefined);
  });

  it("a group selection selects its closure, seams-adopt still only at global scope", () => {
    const docsClosure = [
      "seams-adopt",
      "seams-orient",
      "seams-overview",
      "seams-plan",
      "seams-propose",
      "seams-quickstart",
      "seams-review",
    ].sort();
    assert.deepEqual(initSkillNames("project", ["docs"]), docsClosure.filter((n) => n !== "seams-adopt"));
    assert.deepEqual(initSkillNames("global", ["docs"]), docsClosure);
    // Both flags select the complete collection, still without seams-adopt
    // at project scope.
    assert.deepEqual(initSkillNames("project", ["docs", "workflow"]), projectSkills);
    assert.deepEqual(initSkillNames("global", ["docs", "workflow"]), allSkills);
  });
});

describe("initSelection", () => {
  it("one flag selects its mode; both or neither select the complete collection", () => {
    assert.equal(initSelection(true, false), "docs");
    assert.equal(initSelection(false, true), "workflow");
    assert.equal(initSelection(true, true), "complete");
    assert.equal(initSelection(false, false), "complete");
  });
});

describe("seams init (agent mode)", () => {
  it("installs every bundled skill except seams-adopt, and hands adoption to the agent", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--agent", "--install-skills"]);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Agents detected: pi/);
    assert.match(
      result.stdout,
      new RegExp(`Installed ${projectSkills.length}, unchanged 0, skipped 0, failed 0\\.`),
    );
    assert.ok(
      !existsSync(path.join(env.project, ".agents", "skills", "seams-adopt")),
      "seams-adopt is never installed at project scope",
    );
    assert.deepEqual(
      readdirSync(path.join(env.project, ".agents", "skills")).sort(),
      projectSkills,
      "the other bundled skills are installed",
    );
    // Agent mode never scaffolds canon, writes the project manifest, or
    // migrates documents: only the skill installation exists, with no lock
    // file (none existed) and no tracking file.
    assert.ok(!existsSync(path.join(env.project, ".agents", "seams.json")), "no manifest");
    assert.ok(!existsSync(path.join(env.project, "docs", "design")), "no canon");
    assert.ok(!existsSync(path.join(env.project, "AGENTS.md")), "no AGENTS.md");
    assert.deepEqual(readdirSync(env.project).sort(), [".agents"]);
  });

  it("installs nothing and writes no files by default, even with a detected harness", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--agent"]);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /No skills were installed\./);
    assert.doesNotMatch(result.stdout, /Agents detected/);
    assert.doesNotMatch(result.stdout, /^Installed \d+, unchanged/m);
    assert.deepEqual(readdirSync(env.project).sort(), [], "no project files were written");
    assert.ok(!existsSync(path.join(env.home, ".agents")), "no global skills were written");
    // The handoff still tells the agent how to read the skill.
    assert.match(result.stdout, /Next step: run `seams skills get seams-adopt` now/);
    assert.match(result.stdout, /Consult its references as needed/);
    assert.doesNotMatch(result.stdout, /^# Adopt seams$/m);
  });

  it("reports install: null in JSON by default", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent"]);

    assert.equal(report.command, "init");
    assert.equal(report.mode, "agent");
    assert.equal(report.install, null);
    assert.match(report.instructions, /No skills were installed\./);
    assert.match(report.instructions, /Next step: run `seams skills get seams-adopt` now/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("does not install by default under the global --agent flag or the non-TTY fallback", () => {
    const env = makeEnv();
    markers(env, { pi: true });

    const global = runJson(env, ["--json", "--agent", "init"]);
    assert.equal(global.mode, "agent");
    assert.equal(global.modeReason, "--agent");
    assert.equal(global.install, null);

    const auto = runJson(env, ["--json", "init"]);
    assert.equal(auto.mode, "agent");
    assert.equal(auto.modeReason, "no TTY");
    assert.equal(auto.install, null);

    assert.deepEqual(readdirSync(env.project).sort(), []);
    assert.ok(!existsSync(path.join(env.home, ".agents")));
  });

  it("--install-skills opts in under the global --agent flag too", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "--agent", "init", "--install-skills", "--dry-run"]);
    assert.equal(report.install.scope, "project");
    assert.deepEqual(report.install.agents, ["pi"]);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("a default dry run says no skills would be installed and plans nothing", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent", "--dry-run"]);
    assert.equal(report.dryRun, true);
    assert.equal(report.install, null);
    assert.match(report.instructions, /No skills were installed\./);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("--scope without --install-skills is a usage error in agent mode and writes nothing", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    for (const args of [
      ["init", "--agent", "--scope", "project"],
      ["init", "--agent", "--scope", "global"],
      ["init", "--agent", "--scope", "project", "--dry-run"],
      ["--agent", "init", "--scope", "global"],
      // No TTY selects agent mode, so the same rule applies.
      ["init", "--scope", "project"],
    ]) {
      const result = run(env, args);
      assert.equal(result.status, 2, `${args.join(" ")}: ${result.stdout}${result.stderr}`);
      assert.match(result.stderr, /--scope/);
      assert.match(result.stderr, /--install-skills/);
    }
    assert.deepEqual(readdirSync(env.project).sort(), []);
    assert.ok(!existsSync(path.join(env.home, ".agents")));
  });

  it("--install-skills with --scope is accepted", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--agent", "--install-skills", "--scope", "project", "--dry-run"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Dry run: nothing written\./);
  });

  it("prints a short handoff with an explicit next command instead of the skill body", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--agent", "--install-skills"]);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Start a seams adoption conversation with the operator/);
    assert.match(result.stdout, /get approval before writing, moving, or rewriting project files/);
    assert.match(result.stdout, /Adoption mode: complete\./);
    assert.match(result.stdout, /Project installs deliberately leave out `seams-adopt`/);
    assert.match(result.stdout, /Next step: run `seams skills get seams-adopt` now/);
    assert.match(result.stdout, /Use the same launcher and package as `init`/);
    assert.match(result.stdout, /redirect the command's output to a temporary file/);
    assert.doesNotMatch(result.stdout, /^# Adopt seams$/m);
  });

  it("never reads stdin: it completes with a closed stdin pipe", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    // The stdin pipe stays open for the child (spawnSync closes it only when
    // `input` is given), so a command that waited on stdin would be killed at
    // the timeout instead of exiting.
    const result = spawnSync(process.execPath, [CLI, "init", "--agent"], {
      cwd: env.project,
      env: childEnv(env),
      encoding: "utf8",
      timeout: 30_000,
    });
    assert.equal(result.status, 0, `stderr: ${result.stderr}`);
    assert.equal(result.signal, null);
    assert.match(result.stdout, /seams-adopt/);
  });

  it("behaves as agent mode without a TTY and says so", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--install-skills"]);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /No interactive terminal was detected; continuing in noninteractive agent mode\./);
    assert.match(result.stdout, /Agents detected: pi/);
    const report = runJson(env, ["--json", "init"]);
    assert.equal(report.mode, "agent");
    assert.equal(report.modeReason, "no TTY");
  });

  it("detects each harness through the spike's variables and markers", () => {
    if (existsSync("/etc/codex")) return; // codex would also be detected
    const env = makeEnv();

    // claude-code: CLAUDE_CONFIG_DIR names an existing directory.
    markers(env, { claude: true });
    const report = runJson(env, ["--json", "init", "--agent", "--install-skills", "--dry-run"], {
      env: childEnv(env, ["CODEX_HOME"]),
    });
    assert.deepEqual(report.install.agents, ["claude-code"]);
    rmSync(path.join(env.home, ".claude"), { recursive: true, force: true });

    // codex: CODEX_HOME names an existing directory.
    markers(env, { codex: true });
    const codex = runJson(env, ["--json", "init", "--agent", "--install-skills", "--dry-run"], {
      env: childEnv(env, ["CLAUDE_CONFIG_DIR"]),
    });
    assert.deepEqual(codex.install.agents, ["codex"]);
    rmSync(path.join(env.home, ".codex"), { recursive: true, force: true });

    // pi: ~/.pi/agent exists (Pi keeps no config-directory variable).
    markers(env, { pi: true });
    const pi = runJson(env, ["--json", "init", "--agent", "--install-skills", "--dry-run"], {
      env: childEnv(env, ["CLAUDE_CONFIG_DIR", "CODEX_HOME"]),
    });
    assert.deepEqual(pi.install.agents, ["pi"]);
  });

  it("installs into the global scope when asked, without touching the real home", () => {
    const before = {
      agents: realHomeListing(".agents"),
      claude: realHomeListing(".claude"),
    };
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent", "--install-skills", "--scope", "global"]);

    assert.equal(report.install.scope, "global");
    assert.ok(
      existsSync(path.join(env.home, ".agents", "skills", "seams-adopt", "SKILL.md")),
      "the global copy exists in the temporary home",
    );
    // A global install serves many projects, so it keeps every bundled skill.
    assert.deepEqual(
      [...new Set(report.install.targets.map((target: { skill: string }) => target.skill))].sort(),
      allSkills,
    );
    assert.match(report.instructions, /Next step: run `seams skills get seams-adopt` now/);
    assert.doesNotMatch(report.instructions, /Project installs deliberately leave out `seams-adopt`/);
    assert.ok(!existsSync(path.join(env.home, ".agents", "seams-skills.json")), "no seams-skills.json");
    assert.deepEqual(readdirSync(env.project).sort(), []);
    // Nothing changed in the operator's real home.
    assert.deepEqual({ agents: realHomeListing(".agents"), claude: realHomeListing(".claude") }, before);
  });

  it("with no detected harness it installs nothing, hands off anyway, and exits 0", () => {
    const env = makeEnv();
    const result = run(env, ["init", "--agent", "--install-skills"]);

    assert.equal(result.status, 0, result.stderr);
    assert.match(
      result.stdout,
      /No supported agent harness was detected, so no skills were installed\./,
    );
    assert.match(result.stdout, /seams-adopt/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("dry run writes nothing but prints the instructions", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--agent", "--install-skills", "--dry-run"]);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Dry run: nothing written\./);
    assert.match(result.stdout, /seams-adopt/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("dry-run instructions say what would be installed, not that it is installed", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent", "--install-skills", "--dry-run"]);

    assert.match(report.instructions, /Dry run: nothing was written; the seams skills would be installed for: pi\./);
    assert.ok(!report.instructions.includes("The seams skills are installed for"),
      "a dry run must not claim the skills are installed");
  });

  it("a dry run reports the same selection as a real install, seams-adopt only at global scope", () => {
    const env = makeEnv();
    markers(env, { pi: true });

    const project = runJson(env, ["--json", "init", "--agent", "--install-skills", "--dry-run"]);
    assert.deepEqual(
      [...new Set(project.install.targets.map((target: { skill: string }) => target.skill))].sort(),
      projectSkills,
      "a project-scope dry run reports every bundled skill except seams-adopt",
    );

    const global = runJson(env, ["--json", "init", "--agent", "--install-skills", "--scope", "global", "--dry-run"]);
    assert.deepEqual(
      [...new Set(global.install.targets.map((target: { skill: string }) => target.skill))].sort(),
      allSkills,
      "a global-scope dry run reports every bundled skill",
    );
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("a --docs dry run selects the documentation closure without the workflow skills or seams-adopt", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent", "--install-skills", "--docs", "--scope", "project", "--dry-run"]);
    const selected = [...new Set(report.install.targets.map((target: { skill: string }) => target.skill))].sort();

    assert.deepEqual(selected, [
      "seams-orient",
      "seams-overview",
      "seams-plan",
      "seams-propose",
      "seams-quickstart",
      "seams-review",
    ]);
    assert.ok(!selected.includes("seams-route"), "seams-route is workflow-only");
    assert.ok(!selected.includes("seams-work"), "seams-work is workflow-only");
    assert.ok(!selected.includes("seams-adopt"), "seams-adopt is never installed at project scope");
    assert.deepEqual(readdirSync(env.project).sort(), [], "a dry run writes nothing");
  });

  it("--docs --workflow selects the complete collection, still without project-scope seams-adopt", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent", "--install-skills", "--docs", "--workflow", "--dry-run"]);
    const selected = [...new Set(report.install.targets.map((target: { skill: string }) => target.skill))].sort();
    assert.deepEqual(selected, projectSkills);
  });

  it("a real --docs install writes the closure and never project-scope seams-adopt", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--agent", "--install-skills", "--docs"]);
    assert.equal(result.status, 0, result.stderr);
    const installed = readdirSync(path.join(env.project, ".agents", "skills")).sort();
    assert.ok(!installed.includes("seams-adopt"), "seams-adopt is never installed at project scope");
    assert.ok(!installed.includes("seams-route"), "seams-route is not in the docs closure");
    assert.ok(installed.includes("seams-plan"), "the planning skill installs");
    assert.ok(!existsSync(path.join(env.project, ".agents", "seams-skills.json")), "no seams-skills.json");
  });

  it("the instructions name the selected mode and its adoption path", () => {
    const instructions = (args: string[]): string => {
      const env = makeEnv();
      markers(env, { pi: true });
      return runJson(env, ["--json", "init", "--agent", "--install-skills", ...args]).instructions as string;
    };
    const docs = instructions(["--docs"]);
    assert.match(docs, /^Installed skill selection: documentation and planning\.$/m);
    assert.match(docs, /^Adoption mode: documentation-only\.$/m);
    assert.match(docs, /point ready work to the project's existing implementation process/);
    assert.match(docs, /Next step: run `seams skills get seams-adopt` now/);
    assert.ok(!docs.includes("seams-route"), "the docs hand-off never names an uninstalled workflow skill");
    assert.ok(!docs.includes("seams-work"), "the docs hand-off never names an uninstalled workflow skill");

    const workflow = instructions(["--workflow"]);
    assert.match(workflow, /^Installed skill selection: implementation workflow\.$/m);
    assert.match(workflow, /^Adoption mode: workflow-only\.$/m);
    assert.match(workflow, /take ready work from the project's existing decision and planning process/);
    assert.ok(
      !workflow.includes("seams-propose"),
      "the workflow hand-off never names an uninstalled planning skill",
    );
    assert.ok(!workflow.includes("seams-plan"), "the workflow hand-off never names an uninstalled planning skill");

    const complete = instructions([]);
    assert.match(complete, /^Installed skill selection: complete\.$/m);
    assert.match(complete, /^Adoption mode: complete\.$/m);
    assert.match(complete, /`seams-route` and `seams-work`/);

    const both = instructions(["--docs", "--workflow"]);
    assert.match(both, /^Installed skill selection: complete\.$/m);
    assert.match(both, /^Adoption mode: complete\.$/m);
  });

  it("instructions note skipped or failed targets instead of claiming success", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    runJson(env, ["--json", "skills", "install", "--agent", "pi", "--skill", "seams-orient"]);
    const installed = path.join(env.project, ".agents", "skills", "seams-orient", "SKILL.md");
    const original = readFileSync(installed, "utf8");
    writeFileSync(installed, original + "\n<!-- hand edit -->\n");

    const result = run(env, ["init", "--agent", "--install-skills"]);
    assert.equal(result.status, 1, "a modified copy is a finding");
    assert.match(result.stdout, /The seams skills are installed for: pi\./);
    assert.match(result.stdout, /target\(s\) were skipped or failed; run `seams skills check` to inspect them\./);
    // The hand edit survives.
    assert.ok(readFileSync(installed, "utf8").includes("hand edit"));
  });

  it("JSON output gives the actions and the printed instruction text", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent", "--install-skills"]);

    assert.equal(report.command, "init");
    assert.equal(report.mode, "agent");
    assert.equal(report.modeReason, "--agent");
    assert.equal(report.install.scope, "project");
    assert.equal(report.install.mode, "copy");
    assert.deepEqual(report.install.agents, ["pi"]);
    assert.equal(report.install.targets.length, projectSkills.length);
    for (const target of report.install.targets) {
      assert.equal(target.action, "install");
      assert.notEqual(target.skill, "seams-adopt");
    }
    assert.match(report.instructions, /Next step: run `seams skills get seams-adopt` now/);
    assert.doesNotMatch(report.instructions, /^# Adopt seams$/m);
  });

  it("exits 2 for usage errors", () => {
    const env = makeEnv();
    assert.equal(run(env, ["init", "--scope", "bogus"]).status, 2);
    assert.equal(run(env, ["init", "--wat"]).status, 2);
    assert.equal(run(env, ["init", "extra"]).status, 2);
    // --agent is a mode flag without a value; naming an agent is install's job.
    assert.equal(run(env, ["init", "--agent", "pi"]).status, 2);
    assert.equal(run(env, ["init", "--agent", "--install-skills", "--scope", "bogus"]).status, 2);
  });
});

describe("seams init (human mode)", () => {
  it("asks for the scope and the agents", async () => {
    const dialog = scriptedDialog(["global", "pi, codex"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["pi", "codex"] });
    assert.ok(dialog.output().includes(SCOPE_PROMPT), "the scope prompt offers project, global, or skip");
    assert.match(dialog.output(), /Install the skills for which agent harnesses\?/);
  });

  it("skips installation on a blank scope answer and never asks about agents", async () => {
    const dialog = scriptedDialog([""]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: null, agents: [] });
    assert.ok(dialog.output().includes(SCOPE_PROMPT));
    assert.ok(!dialog.output().includes("agent harnesses?"), "the agent question never appeared");
  });

  it("skips installation on an explicit skip answer", async () => {
    const dialog = scriptedDialog(["skip"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: null, agents: [] });
    assert.ok(!dialog.output().includes("agent harnesses?"));
  });

  it("defaults to every supported agent on an empty agents answer when installing", async () => {
    const choices = await scriptedDialog(["project", ""]).promise;
    assert.equal(choices.scope, "project");
    assert.deepEqual(choices.agents, ["claude-code", "codex", "pi"]);
  });

  it("with --install-skills the blank scope answer defaults to project, and skip is still allowed", async () => {
    const blank = scriptedDialog(["", ""], { installSkills: true });
    const choices = await blank.promise;
    assert.equal(choices.scope, "project");
    assert.deepEqual(choices.agents, ["claude-code", "codex", "pi"]);
    assert.match(blank.output(), /\(default: project\) /);
    assert.ok(!blank.output().includes("(default: skip)"));

    const skip = scriptedDialog(["skip"], { installSkills: true });
    assert.deepEqual(await skip.promise, { scope: null, agents: [] });
    assert.ok(!skip.output().includes("agent harnesses?"));
  });

  it("defaults the agents answer to the detected harnesses when there are any", async () => {
    // Human mode now also runs with harnesses installed, so the empty
    // agents answer defaults to what is installed, not to every harness.
    const dialog = scriptedDialog(["project", ""], { detected: ["claude-code"] });
    const choices = await dialog.promise;
    assert.deepEqual(choices.agents, ["claude-code"]);
    assert.match(dialog.output(), /default: claude-code\)/);
  });

  it("shows default: all in the agents prompt when nothing is detected", async () => {
    const dialog = scriptedDialog(["project", "pi"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices.agents, ["pi"]);
    assert.match(dialog.output(), /default: all\)/);
  });

  it("lists the detected agents instead of saying all when they are not every harness", async () => {
    const dialog = scriptedDialog(["project", ""], { detected: ["cursor", "gemini-cli", "opencode"] });
    await dialog.promise;
    assert.match(dialog.output(), /default: cursor, gemini-cli, opencode\)/);
  });

  it("says all when the detected agents are the three default harnesses", async () => {
    const dialog = scriptedDialog(["project", ""], { detected: ["pi", "claude-code", "codex"] });
    await dialog.promise;
    assert.match(dialog.output(), /default: all\)/);
  });

  it("re-asks after an invalid scope answer", async () => {
    const dialog = scriptedDialog(["nowhere", "global", "pi"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["pi"] });
    assert.match(dialog.output(), /Choose project, global, or skip\./);
  });

  it("re-asks after an agent name the library does not know", async () => {
    const dialog = scriptedDialog(["global", "cursorr", "claude-code"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["claude-code"] });
    assert.match(
      dialog.output(),
      /Unsupported agent: cursorr\. Use an agent name that the skills library supports, e\.g\., claude-code, codex, pi\./,
    );
  });

  it("accepts an agent the library supports beyond the default three", async () => {
    const dialog = scriptedDialog(["global", "windsurf"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["windsurf"] });
  });

  it("skips the scope prompt when --scope was given", async () => {
    const dialog = scriptedDialog(["pi"], { scope: "global" });
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["pi"] });
    assert.ok(!dialog.output().includes("skip installation?"), "the scope prompt never appeared");
  });

  it("aborts with nothing written when the input ends before the answers are complete", async () => {
    await assert.rejects(scriptedDialog(["global"]).promise, PromptAbortedError);
    await assert.rejects(scriptedDialog([]).promise, PromptAbortedError);
    await assert.rejects(scriptedDialog([], { installSkills: true, scope: "global" }).promise, PromptAbortedError);
  });

  it("--scope given with --install-skills still asks for the agents", async () => {
    const dialog = scriptedDialog(["pi"], { scope: "project", installSkills: true });
    assert.deepEqual(await dialog.promise, { scope: "project", agents: ["pi"] });
    assert.ok(!dialog.output().includes("skip installation?"));
  });

  it("human-mode next steps tell the operator to pass the init context to seams-adopt", () => {
    const nextSteps = humanNextSteps({
      scope: "project",
      mode: "copy",
      agents: ["pi"],
      detected: false,
      dryRun: false,
      source: "",
      warnings: [],
      targets: [],
    }, "complete");
    assert.match(nextSteps, /The seams skills are installed\./);
    assert.match(nextSteps, /ask your agent to read and follow the bundled `seams-adopt` skill/);
    assert.match(nextSteps, /Tell your agent you started adoption with `seams init`/);
    assert.match(nextSteps, /Project installs deliberately leave out `seams-adopt`/);
    assert.match(nextSteps, /Have your agent run `seams skills get seams-adopt`/);
    assert.match(nextSteps, /Use the same launcher and package as `init`/);
  });

  it("human-mode next steps after a skipped install say so and still point to seams-adopt", () => {
    const nextSteps = humanNextSteps(undefined, "complete");
    assert.match(nextSteps, /No skills were installed\./);
    assert.doesNotMatch(nextSteps, /The seams skills are installed\./);
    assert.match(nextSteps, /seams skills get seams-adopt/);
  });
});
