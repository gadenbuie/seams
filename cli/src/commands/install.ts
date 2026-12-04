/**
 * `seams install`: install the skills bundled with the running package.
 *
 * This command is the seam for future integrations; today it does exactly
 * the skills install (the proposal's "`init` and `install`" section) and
 * says so in its output. Installation, hashing, and the seams metadata all
 * stay in the skills install layer (`../skills/install.ts`); this file only
 * parses arguments, calls `installSkills`, and prints the report, with the
 * same outcome text and exit codes as `seams skills install`.
 *
 * `--scope` selects project or global (default: project). `--agent`
 * selects the target harnesses explicitly; without it the supported
 * harnesses are detected. `--dry-run` runs the preflight alone and writes
 * nothing.
 */
import path from "node:path";
import { parseArgs } from "node:util";
import { installSkills, UnsupportedAgentError } from "../skills/install.ts";
import type { AgentId, InstallReport, Scope } from "../skills/install.ts";
import { skillGroupFlags } from "../skills/skillGroups.ts";
import { jsonEnvelope, markdownBullet, markdownTable, printJson, printText } from "../output.ts";
import type { Command, CommandContext } from "./index.ts";

const USAGE =
  "Usage: seams install [--scope project|global] [--docs] [--workflow] [--agent <id>...] [--dry-run]";

function usageError(message: string): number {
  process.stderr.write([message, USAGE, ""].join("\n"));
  return 2;
}

/**
 * Parse a `--scope` value: undefined means the caller did not give one,
 * `"invalid"` marks anything but `project` or `global`.
 */
export function parseScopeValue(
  value: string | undefined,
): Scope | "invalid" | undefined {
  if (value === undefined) return undefined;
  if (value === "project" || value === "global") return value;
  return "invalid";
}

/** Summarize routine installs and show target details only for exceptions. */
export function installReportLines(report: InstallReport): string[] {
  const sections: string[][] = [];
  if (report.detected && report.agents.length > 0) {
    sections.push([`Agents detected: ${report.agents.join(", ")}`]);
  }
  const installed = report.targets.filter((target) => target.action === "install");
  if (installed.length > 0) {
    const verb = report.dryRun ? "Would install" : "Installed";
    const directories = [...new Set(installed.map((target) => path.dirname(target.path)))].sort();
    const skills = [...new Set(installed.map((target) => target.skill))].sort();
    sections.push([
      `${verb} skills into:`,
      "",
      ...directories.map((directory) => markdownBullet(`\`${directory.replace(/[\r\n]/g, " ")}\``)),
    ], [`${verb} skills: ${skills.join(", ")}`]);
  }
  const exceptions = report.targets.filter((target) => target.action !== "install" && target.action !== "unchanged");
  if (exceptions.length > 0) {
    sections.push(markdownTable(
      ["Skill", "Agent", "Action", "Path"],
      exceptions.map((target) => [
        target.skill,
        target.agent,
        target.reason === undefined ? target.action : `${target.action} (${target.reason})`,
        target.path,
      ]),
    ));
  }
  if (report.dryRun) {
    sections.push(["Dry run: nothing written."]);
  } else {
    const unchanged = report.targets.length - installed.length - exceptions.length;
    const failed = exceptions.filter((target) => target.action === "failed").length;
    sections.push([
      `Installed ${installed.length}, unchanged ${unchanged}, skipped ${exceptions.length - failed}, failed ${failed}.`,
    ]);
  }
  return sections.flatMap((lines, index) => index === 0 ? lines : ["", ...lines]);
}

/**
 * The exit code for an install report: a dry run is 0, and a complete
 * install is 0; a skipped or failed target is a finding.
 */
export function installExitCode(report: InstallReport): number {
  if (report.dryRun) return 0;
  const incomplete = report.targets.some(
    (target) =>
      target.action === "skipped" ||
      target.action === "skipped (modified)" ||
      target.action === "failed",
  );
  return incomplete ? 1 : 0;
}

/** The JSON payload of an install report, shared with `seams init`. */
export function installPayload(report: InstallReport): Record<string, unknown> {
  return {
    scope: report.scope,
    mode: report.mode,
    agents: report.agents,
    detected: report.detected,
    dryRun: report.dryRun,
    source: report.source,
    metaPath: report.metaPath,
    warnings: report.warnings,
    targets: report.targets,
  };
}

/** The line `seams install` prints about what it is, before the report. */
export const INSTALL_SAYS_SO =
  "seams install currently does exactly `seams skills install`: installing the bundled seams skills.";

const OPTIONS = {
  scope: { type: "string" },
  docs: { type: "boolean" },
  workflow: { type: "boolean" },
  agent: { type: "string", multiple: true },
  "dry-run": { type: "boolean" },
} as const;

export const installCommand: Command = {
  summary: "install the bundled skills (today: exactly `seams skills install`)",
  usage: USAGE,
  options: [
    {
      name: "scope",
      value: "<scope>",
      choices: ["project", "global"],
      default: "project",
      description: "Install for this project or for the current user.",
    },
    {
      name: "docs",
      description:
        "Select the shared foundation, documentation and planning, and shared shaping and hand-off skills. Giving both flags, or neither, selects the complete collection.",
    },
    {
      name: "workflow",
      description:
        "Select the shared foundation, shared shaping and hand-off, and implementation workflow skills. Giving both flags, or neither, selects the complete collection.",
    },
    {
      name: "agent",
      value: "<id>",
      description: "Install for these harnesses instead of the detected ones, repeating the option for more than one.",
    },
    {
      name: "dry-run",
      description: "Run the preflight and write nothing.",
    },
  ],
  async run(ctx: CommandContext): Promise<number> {
    let values;
    try {
      ({ values } = parseArgs({ args: ctx.args, options: OPTIONS, allowPositionals: false }));
    } catch (error) {
      return usageError(error instanceof Error ? error.message : String(error));
    }
    const scope = parseScopeValue(values.scope);
    if (scope === "invalid") {
      return usageError(`Invalid --scope: ${values.scope} (expected project or global)`);
    }

    let report;
    try {
      report = await installSkills({
        scope: scope ?? "project",
        mode: "copy",
        groups: skillGroupFlags(values.docs === true, values.workflow === true),
        agents: values.agent === undefined ? undefined : (values.agent as AgentId[]),
        dryRun: values["dry-run"] === true,
      });
    } catch (error) {
      if (error instanceof UnsupportedAgentError) return usageError(error.message);
      process.stderr.write(`seams: ${error instanceof Error ? error.message : String(error)}\n`);
      return 1;
    }

    if (report.agents.length === 0) {
      process.stderr.write(
        "No supported agents detected; pass --agent to choose one (claude-code, codex, pi).\n",
      );
      return 1;
    }

    if (ctx.json) {
      printJson(jsonEnvelope("install", installPayload(report)));
      return installExitCode(report);
    }

    printText(INSTALL_SAYS_SO);
    for (const line of installReportLines(report)) printText(line);
    return installExitCode(report);
  },
};
