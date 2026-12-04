/**
 * Tests for `seams init`: agent mode (noninteractive, hands adoption to the
 * agent with the seams-adopt skill inlined), the human-mode prompts, mode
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
import { listBundledSkills, readBundledSkill } from "../src/skills/bundled.ts";
import {
  agentInstructions,
  chooseInitMode,
  formatBundledSkill,
  humanNextSteps,
  initSelection,
  initSkillNames,
  insideAgentSignals,
  promptForChoices,
  PromptAbortedError,
} from "../src/commands/init.ts";

const CLI = path.resolve(import.meta.dirname, "..", "src", "cli.ts");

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
  given?: { scope?: "project" | "global"; detected?: string[] },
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

describe("formatBundledSkill", () => {
  it("prints SKILL.md first and each other file under a header, ending every file with a newline", () => {
    // The shared formatter behind `seams skills get` and the inlined skill
    // text in `seams init` agent mode. The second file has no trailing
    // newline, so the formatter must add one.
    const text = formatBundledSkill({
      name: "demo",
      files: [
        { path: "SKILL.md", absolutePath: "/skills/demo/SKILL.md", content: "# Demo skill\n" },
        { path: "reference.md", absolutePath: "/skills/demo/reference.md", content: "no trailing newline" },
        { path: "assets/x.md", absolutePath: "/skills/demo/assets/x.md", content: "trailing newline\n" },
      ],
    });
    assert.equal(
      text,
      "# Demo skill\n\n=== reference.md ===\nno trailing newline\n\n=== assets/x.md ===\ntrailing newline\n",
    );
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
      "seams-document",
      "seams-orient",
      "seams-overview",
      "seams-plan",
      "seams-propose",
      "seams-quickstart",
      "seams-reconcile",
      "seams-shape",
      "seams-track",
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
    const result = run(env, ["init", "--agent"]);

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
    // migrates documents: only the skill installation and its records exist.
    assert.ok(!existsSync(path.join(env.project, ".agents", "seams.json")), "no manifest");
    assert.ok(!existsSync(path.join(env.project, "docs", "design")), "no canon");
    assert.ok(!existsSync(path.join(env.project, "AGENTS.md")), "no AGENTS.md");
    assert.deepEqual(readdirSync(env.project).sort(), [".agents", "skills-lock.json"]);
  });

  it("prints the full seams-adopt skill inline, the same content as skills get", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--agent"]);

    assert.match(result.stdout, /The `seams-adopt` skill now guides adoption of seams\./);
    assert.match(result.stdout, /the same content as `seams skills get seams-adopt`/);
    const skill = readBundledSkill("seams-adopt");
    assert.ok(skill !== undefined, "seams-adopt is bundled");
    const inline = formatBundledSkill(skill);
    const inlineStart = result.stdout.indexOf(inline);
    assert.notEqual(inlineStart, -1, "the instructions carry the skill's full text");
    const footer = result.stdout.slice(inlineStart + inline.length);
    assert.match(footer, /continue adoption in this session/);
    assert.match(footer, /Adoption mode: complete\./);
    assert.match(footer, /Project installs deliberately leave out `seams-adopt`/);
    assert.match(footer, /`seams skills get seams-adopt` with the same launcher as `init`/);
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
    const result = run(env, ["init"]);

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
    const report = runJson(env, ["--json", "init", "--agent", "--dry-run"], {
      env: childEnv(env, ["CODEX_HOME"]),
    });
    assert.deepEqual(report.install.agents, ["claude-code"]);
    rmSync(path.join(env.home, ".claude"), { recursive: true, force: true });

    // codex: CODEX_HOME names an existing directory.
    markers(env, { codex: true });
    const codex = runJson(env, ["--json", "init", "--agent", "--dry-run"], {
      env: childEnv(env, ["CLAUDE_CONFIG_DIR"]),
    });
    assert.deepEqual(codex.install.agents, ["codex"]);
    rmSync(path.join(env.home, ".codex"), { recursive: true, force: true });

    // pi: ~/.pi/agent exists (Pi keeps no config-directory variable).
    markers(env, { pi: true });
    const pi = runJson(env, ["--json", "init", "--agent", "--dry-run"], {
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
    const report = runJson(env, ["--json", "init", "--agent", "--scope", "global"]);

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
    // The handoff still inlines the skill's full text at global scope.
    const skill = readBundledSkill("seams-adopt");
    assert.ok(skill !== undefined);
    assert.ok(report.instructions.includes(formatBundledSkill(skill)));
    assert.doesNotMatch(report.instructions, /Project installs deliberately leave out `seams-adopt`/);
    const meta = JSON.parse(
      readFileSync(path.join(env.home, ".agents", "seams-skills.json"), "utf8"),
    );
    assert.equal(meta.scope, "global");
    assert.deepEqual(readdirSync(env.project).sort(), []);
    // Nothing changed in the operator's real home.
    assert.deepEqual({ agents: realHomeListing(".agents"), claude: realHomeListing(".claude") }, before);
  });

  it("with no detected harness it installs nothing, hands off anyway, and exits 0", () => {
    const env = makeEnv();
    const result = run(env, ["init", "--agent"]);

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
    const result = run(env, ["init", "--agent", "--dry-run"]);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Dry run: nothing written\./);
    assert.match(result.stdout, /seams-adopt/);
    assert.deepEqual(readdirSync(env.project).sort(), []);
  });

  it("dry-run instructions say what would be installed, not that it is installed", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent", "--dry-run"]);

    assert.match(report.instructions, /Dry run: nothing was written; the seams skills would be installed for: pi\./);
    assert.ok(!report.instructions.includes("The seams skills are installed for"),
      "a dry run must not claim the skills are installed");
  });

  it("a dry run reports the same selection as a real install, seams-adopt only at global scope", () => {
    const env = makeEnv();
    markers(env, { pi: true });

    const project = runJson(env, ["--json", "init", "--agent", "--dry-run"]);
    assert.deepEqual(
      [...new Set(project.install.targets.map((target: { skill: string }) => target.skill))].sort(),
      projectSkills,
      "a project-scope dry run reports every bundled skill except seams-adopt",
    );

    const global = runJson(env, ["--json", "init", "--agent", "--scope", "global", "--dry-run"]);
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
    const report = runJson(env, ["--json", "init", "--agent", "--docs", "--scope", "project", "--dry-run"]);
    const selected = [...new Set(report.install.targets.map((target: { skill: string }) => target.skill))].sort();

    assert.deepEqual(selected, [
      "seams-document",
      "seams-orient",
      "seams-overview",
      "seams-plan",
      "seams-propose",
      "seams-quickstart",
      "seams-reconcile",
      "seams-shape",
      "seams-track",
    ]);
    assert.ok(!selected.includes("seams-route"), "seams-route is workflow-only");
    assert.ok(!selected.includes("seams-work"), "seams-work is workflow-only");
    assert.ok(!selected.includes("seams-adopt"), "seams-adopt is never installed at project scope");
    assert.deepEqual(readdirSync(env.project).sort(), [], "a dry run writes nothing");
  });

  it("--docs --workflow selects the complete collection, still without project-scope seams-adopt", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent", "--docs", "--workflow", "--dry-run"]);
    const selected = [...new Set(report.install.targets.map((target: { skill: string }) => target.skill))].sort();
    assert.deepEqual(selected, projectSkills);
  });

  it("a real --docs install writes the closure and never project-scope seams-adopt", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const result = run(env, ["init", "--agent", "--docs"]);
    assert.equal(result.status, 0, result.stderr);
    const installed = readdirSync(path.join(env.project, ".agents", "skills")).sort();
    assert.ok(!installed.includes("seams-adopt"), "seams-adopt is never installed at project scope");
    assert.ok(!installed.includes("seams-route"), "seams-route is not in the docs closure");
    assert.ok(installed.includes("seams-document"), "the documentation skill installs");
    // The metadata records the selected group.
    const meta = JSON.parse(readFileSync(path.join(env.project, ".agents", "seams-skills.json"), "utf8"));
    assert.deepEqual(meta.groups, ["docs"]);
  });

  it("the instructions name the selected mode and its adoption path", () => {
    const instructions = (args: string[]): string => {
      const env = makeEnv();
      markers(env, { pi: true });
      return runJson(env, ["--json", "init", "--agent", ...args]).instructions as string;
    };
    // The hand-off's mode lines sit before the inlined skill text, so the
    // mode lines can be checked on their own.
    const skill = readBundledSkill("seams-adopt");
    assert.ok(skill !== undefined, "seams-adopt is bundled");
    const modeLines = (text: string): string =>
      text.slice(0, text.indexOf(formatBundledSkill(skill)));

    const docs = modeLines(instructions(["--docs"]));
    assert.match(docs, /^Installed skill selection: documentation and planning\.$/m);
    assert.match(docs, /^Adoption mode: documentation-only\.$/m);
    assert.match(docs, /point ready work to the project's existing implementation process/);
    assert.match(docs, /Follow this mode's path in the `seams-adopt` skill below\./);
    assert.ok(!docs.includes("seams-route"), "the docs hand-off never names an uninstalled workflow skill");
    assert.ok(!docs.includes("seams-work"), "the docs hand-off never names an uninstalled workflow skill");

    const workflow = modeLines(instructions(["--workflow"]));
    assert.match(workflow, /^Installed skill selection: implementation workflow\.$/m);
    assert.match(workflow, /^Adoption mode: workflow-only\.$/m);
    assert.match(workflow, /take ready work from the project's existing decision and planning process/);
    assert.ok(
      !workflow.includes("seams-propose"),
      "the workflow hand-off never names an uninstalled planning skill",
    );
    assert.ok(!workflow.includes("seams-plan"), "the workflow hand-off never names an uninstalled planning skill");

    const complete = modeLines(instructions([]));
    assert.match(complete, /^Installed skill selection: complete\.$/m);
    assert.match(complete, /^Adoption mode: complete\.$/m);
    assert.match(complete, /`seams-route` and `seams-work`/);

    const both = modeLines(instructions(["--docs", "--workflow"]));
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

    const result = run(env, ["init", "--agent"]);
    assert.equal(result.status, 1, "a modified copy is a finding");
    assert.match(result.stdout, /The seams skills are installed for: pi\./);
    assert.match(result.stdout, /target\(s\) were skipped or failed; run `seams skills check` to inspect them\./);
    // The hand edit survives.
    assert.ok(readFileSync(installed, "utf8").includes("hand edit"));
  });

  it("JSON output gives the actions and the printed instruction text", () => {
    const env = makeEnv();
    markers(env, { pi: true });
    const report = runJson(env, ["--json", "init", "--agent"]);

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
    const skill = readBundledSkill("seams-adopt");
    assert.ok(skill !== undefined);
    assert.ok(report.instructions.includes(formatBundledSkill(skill)));
    assert.match(report.instructions, /The `seams-adopt` skill now guides adoption of seams\./);
    assert.match(report.instructions, /`seams skills get seams-adopt` with the same launcher as `init`/);
  });

  it("exits 2 for usage errors", () => {
    const env = makeEnv();
    assert.equal(run(env, ["init", "--scope", "bogus"]).status, 2);
    assert.equal(run(env, ["init", "--wat"]).status, 2);
    assert.equal(run(env, ["init", "extra"]).status, 2);
    // --agent is a mode flag without a value; naming an agent is install's job.
    assert.equal(run(env, ["init", "--agent", "pi"]).status, 2);
  });
});

describe("seams init (human mode)", () => {
  it("asks for the scope and the agents", async () => {
    const dialog = scriptedDialog(["global", "pi, codex"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["pi", "codex"] });
    assert.match(dialog.output(), /Install the seams skills for this project or globally\?/);
    assert.match(dialog.output(), /Install the skills for which agent harnesses\?/);
  });

  it("defaults to project and to every supported agent on empty answers", async () => {
    const choices = await scriptedDialog(["", ""]).promise;
    assert.equal(choices.scope, "project");
    assert.deepEqual(choices.agents, ["claude-code", "codex", "pi"]);
  });

  it("defaults the agents answer to the detected harnesses when there are any", async () => {
    // Human mode now also runs with harnesses installed, so the empty
    // agents answer defaults to what is installed, not to every harness.
    const dialog = scriptedDialog(["", ""], { detected: ["claude-code"] });
    const choices = await dialog.promise;
    assert.deepEqual(choices.agents, ["claude-code"]);
    assert.match(dialog.output(), /default: claude-code\)/);
  });

  it("shows default: all in the agents prompt when nothing is detected", async () => {
    const dialog = scriptedDialog(["", "pi"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices.agents, ["pi"]);
    assert.match(dialog.output(), /default: all\)/);
  });

  it("re-asks after an invalid scope answer", async () => {
    const dialog = scriptedDialog(["nowhere", "global", "pi"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["pi"] });
    assert.match(dialog.output(), /Choose project or global\./);
  });

  it("re-asks after an unknown agent name", async () => {
    const dialog = scriptedDialog(["global", "cursor", "claude-code"]);
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["claude-code"] });
    assert.match(dialog.output(), /Unknown agent: cursor \(supported: claude-code, codex, pi\)/);
  });

  it("skips the scope prompt when --scope was given", async () => {
    const dialog = scriptedDialog(["pi"], { scope: "global" });
    const choices = await dialog.promise;
    assert.deepEqual(choices, { scope: "global", agents: ["pi"] });
    assert.ok(!dialog.output().includes("project or globally?"), "the scope prompt never appeared");
  });

  it("aborts with nothing written when the input ends before the answers are complete", async () => {
    await assert.rejects(scriptedDialog(["global"]).promise, PromptAbortedError);
    await assert.rejects(scriptedDialog([]).promise, PromptAbortedError);
  });

  it("human-mode next steps tell the operator to pass the init context to seams-adopt", () => {
    const nextSteps = humanNextSteps({
      scope: "project",
      mode: "copy",
      agents: ["pi"],
      detected: false,
      dryRun: false,
      source: "",
      metaPath: "",
      warnings: [],
      targets: [],
    });
    assert.match(nextSteps, /The seams skills are installed\./);
    assert.match(nextSteps, /ask your agent to read and follow the bundled `seams-adopt` skill/);
    assert.match(nextSteps, /Tell your agent you started adoption with `seams init`/);
    assert.match(nextSteps, /Project installs deliberately leave out `seams-adopt`/);
    assert.match(nextSteps, /`seams skills get seams-adopt` with the same launcher as `init`/);
  });
});
