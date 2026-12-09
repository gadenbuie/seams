/**
 * `seams skills`: inspect, install, and update the skills bundled with the
 * running package.
 *
 * `skills list` names each bundled skill in a scope, with its group,
 * invocation, and description nested under its name; the installation state
 * stays with `skills check` and the JSON output.
 * `skills get <name>` prints one skill and its bundled references and assets,
 * or returns their contents and paths in JSON, without installing anything.
 * `skills install` installs the bundled skills through the `skills` library,
 * preserving modified copies and never writing without an explicit agent
 * selection. `skills check` judges every installed copy from the disk alone
 * (ok, outdated, modified, retired, or unmanaged — `skills/scan.ts`), in
 * every skill folder the library knows, and exits 1 when anything is not ok.
 * `skills update` works from the same scan: it refreshes outdated copies and
 * adds missing foundation skills in any folder that holds seams skills, names
 * the skills a folder lacks whose group is installed there, deletes the old
 * tracking file, and, at a terminal, asks about each retired copy before it
 * removes anything; modified and unmanaged copies are left alone.
 *
 * The install report lines, JSON payload, and exit codes are shared with
 * `seams install` and `seams init` (./install.ts exports them).
 */
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import os from "node:os";
import path from "node:path";
import { bundledSkillsDir, canonicalSkillName, listBundledSkills, readBundledSkill, shortSkillName } from "../skills/bundled.ts";
import { updateSkills } from "../skills/check.ts";
import type { RetiredCopy, UpdateReport } from "../skills/check.ts";
import { UnknownAgentError, scanSkills } from "../skills/scan.ts";
import type { ScanEntry } from "../skills/scan.ts";
import { DEFAULT_AGENTS, UnsupportedAgentError, installSkills, installationStatuses } from "../skills/install.ts";
import type { AgentId, InstallMode, Scope } from "../skills/install.ts";
import { skillGroupFlags } from "../skills/skillGroups.ts";
import {
  colorEnabled,
  colorText,
  jsonEnvelope,
  markdownBullet,
  markdownTable,
  printJson,
  printText,
  squashWhitespace,
  statusTag,
} from "../output.ts";
import type { Command, CommandContext } from "./index.ts";
import { insideAgentSignals } from "./init.ts";
import { installExitCode, installPayload, installReportLines } from "./install.ts";

/** One `skills` subcommand. Later units add entries to the map. */
interface Subcommand {
  summary: string;
  run(ctx: CommandContext, args: string[]): number | void | Promise<number | void>;
}

const USAGE = "Usage: seams skills <list | get | install | check | update> [options]";

/**
 * The human label for each bundled `metadata.group` value, as the accepted
 * proposals' group tables (0011, "The groups", and 0015, which retired the
 * hand-off group) name them. The JSON payload keeps the machine value; only
 * the text list renders the label. An unknown value falls back to itself.
 */
const GROUP_LABELS: Record<string, string> = {
  foundation: "Shared foundation",
  docs: "Documentation and planning",
  workflow: "Implementation workflow",
};

function groupLabel(group: string): string {
  return GROUP_LABELS[group] ?? group;
}

function usageError(message: string): number {
  const map = subcommandMap();
  const lines = Object.keys(map).sort().map((name) => `  ${name.padEnd(10)} ${map[name].summary}`);
  process.stderr.write(
    [message, USAGE, "", "Subcommands:", ...lines, ""].join("\n"),
  );
  return 2;
}

/** Parse a `--scope` value; undefined means the caller wants the default. */
function parseScope(value: string | undefined): Scope | number {
  if (value === undefined) return "project";
  if (value === "project" || value === "global") return value;
  return usageError(`Invalid --scope: ${value} (expected project or global)`);
}

function runList(ctx: CommandContext, args: string[]): number | Promise<number> {
  let scopeResult: Scope | number;
  try {
    const { values } = parseArgs({
      args,
      options: { scope: { type: "string" } },
      allowPositionals: false,
    });
    scopeResult = parseScope(values.scope);
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }
  if (typeof scopeResult === "number") return scopeResult;
  const scope = scopeResult;

  const skills = listBundledSkills();
  return installationStatuses(process.cwd(), scope, skills.map((skill) => skill.name))
    .then((statuses) => {
      if (ctx.json) {
        printJson(
          jsonEnvelope("skills list", {
            scope,
            skills: skills.map((skill) => {
              const status = statuses.get(skill.name);
              return {
                name: skill.name,
                description: skill.description,
                // Group and invocation carry the stable machine values; the
                // text list below renders the group's human label.
                group: skill.group,
                invocation: skill.invocation,
                installation:
                  status === undefined
                    ? { state: "not-installed" }
                    : { state: status.state, path: status.path, hash: status.hash },
              };
            }),
          }),
        );
        return 0;
      }
      for (const skill of skills) {
        // The name anchors the row and the group, invocation, and description
        // nest under it; the tracking state stays out of the text list, so
        // `skills check` and the JSON envelope are the only places it appears.
        printText(markdownBullet(`\`${skill.name}\``));
        if (skill.group !== undefined) {
          printText(`  ${markdownBullet(`Group: ${groupLabel(skill.group)}`)}`);
        }
        printText(`  ${markdownBullet(`Invocation: ${skill.invocation}`)}`);
        if (skill.description !== "") {
          printText(`  ${markdownBullet(squashWhitespace(skill.description))}`);
        }
      }
      return 0;
    })
    .catch((error: unknown) => {
      process.stderr.write(`seams: ${error instanceof Error ? error.message : String(error)}\n`);
      return 1;
    });
}

function runGet(ctx: CommandContext, args: string[]): number {
  let positionals: string[];
  try {
    ({ positionals } = parseArgs({
      args,
      options: {},
      allowPositionals: true,
    }));
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }
  if (positionals.length === 0) {
    return usageError("Missing skill name.");
  }
  if (positionals.length > 1) {
    return usageError(`Unexpected argument: ${positionals[1]}`);
  }

  // The `seams-` prefix is optional on input; the lookup and every output
  // use the full name.
  const typed = positionals[0];
  const valid = listBundledSkills().map((s) => s.name);
  const skill = readBundledSkill(canonicalSkillName(typed, valid));
  if (skill === undefined) {
    process.stderr.write(
      `Unknown skill: ${typed}\nValid names: ${valid.map(shortSkillName).join(", ")} (the seams- prefix is optional)\n`,
    );
    return 1;
  }

  if (ctx.json) {
    printJson(jsonEnvelope("skills get", { name: skill.name, files: skill.files }));
    return 0;
  }

  process.stdout.write(formatBundledSkill(skill));
  return 0;
}

/** Print SKILL.md first, then each reference and asset under its path. */
export function formatBundledSkill(
  skill: NonNullable<ReturnType<typeof readBundledSkill>>,
): string {
  let text = "";
  for (const file of skill.files) {
    if (file.path !== "SKILL.md") text += `\n=== ${file.path} ===\n`;
    text += file.content;
    if (!file.content.endsWith("\n")) text += "\n";
  }
  return text;
}

const INSTALL_OPTIONS = {
  scope: { type: "string" },
  docs: { type: "boolean" },
  workflow: { type: "boolean" },
  agent: { type: "string", multiple: true },
  skill: { type: "string", multiple: true },
  symlink: { type: "boolean" },
  "dry-run": { type: "boolean" },
} as const;

async function runInstall(ctx: CommandContext, args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: INSTALL_OPTIONS,
      allowPositionals: false,
    }));
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }

  const scopeResult = parseScope(values.scope);
  if (typeof scopeResult === "number") return scopeResult;
  const mode: InstallMode = values.symlink ? "symlink" : "copy";
  const agents = (values.agent ?? []) as AgentId[];

  let report;
  try {
    report = await installSkills({
      scope: scopeResult,
      mode,
      groups: skillGroupFlags(values.docs === true, values.workflow === true),
      agents: values.agent === undefined ? undefined : agents,
      skills: values.skill === undefined ? undefined : values.skill,
      dryRun: values["dry-run"] === true,
    });
  } catch (error) {
    if (error instanceof UnsupportedAgentError) {
      return usageError(error.message);
    }
    process.stderr.write(
      `seams: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return 1;
  }

  if (report.agents.length === 0) {
    process.stderr.write(
      `No supported agents detected; pass --agent to choose one (${DEFAULT_AGENTS.join(", ")}).\n`,
    );
    return 1;
  }

  if (ctx.json) {
    printJson(jsonEnvelope("skills install", installPayload(report)));
    return installExitCode(report);
  }

  for (const line of installReportLines(report)) printText(line);
  return installExitCode(report);
}

const CHECK_OPTIONS = {
  scope: { type: "string" },
  agent: { type: "string", multiple: true },
} as const;

/**
 * A path as the plain reports show it: relative to the working directory
 * when the copy sits inside it, `~/`-relative when it sits in the home
 * directory, and as given otherwise. Absolute paths repeat poorly in a
 * list of copies that mostly share one root.
 */
function displayPath(value: string): string {
  const slashes = (p: string): string => p.split(path.sep).join("/");
  const under = (home: string, mark: string): string | undefined => {
    if (value === home) return mark === "" ? "." : mark;
    if (!value.startsWith(home + path.sep)) return undefined;
    const rest = slashes(path.relative(home, value));
    return mark === "" ? rest : `${mark}/${rest}`;
  };
  return under(process.cwd(), "") ?? under(os.homedir(), "~") ?? value;
}

/**
 * A directory as the plain reports show it, with a trailing slash so it
 * reads as a directory and not a word.
 */
function dirLabel(value: string): string {
  const shown = displayPath(value);
  return shown.endsWith("/") || shown === "~" || shown === "." ? shown : `${shown}/`;
}

/**
 * The check report as plain status lines in doctor's grammar, one item per
 * skill and one `[state]` line per location the skill's copy appears at,
 * naming the directory and every agent that reads it. The notes say where an
 * outdated copy came from, what replaced a retired skill, and when a retired
 * copy no longer matches what seams wrote. Entries arrive sorted by skill,
 * then directory, so same-skill locations stay adjacent. The closing lines
 * state where the running package's bundled skills live and the copy counts.
 * The color follows the same rules as doctor's.
 */
function checkTextLines(entries: ScanEntry[], source: string, color: boolean): string[] {
  const lines: string[] = [];
  let first = true;
  let previous: string | undefined;
  for (const entry of entries) {
    if (entry.skill !== previous) {
      if (!first) lines.push("");
      first = false;
      previous = entry.skill;
      lines.push(entry.skill);
    }
    lines.push(
      `  ${statusTag(color, entry.state)} ${dirLabel(entry.dir)} (${entry.agents.join(", ")})`,
    );
    if (entry.state === "outdated" && entry.fromVersion !== undefined) {
      lines.push(`    ${colorText(color, 36, "note:")} from release ${entry.fromVersion}`);
    }
    if (entry.state === "retired") {
      lines.push(`    ${colorText(color, 36, "note:")} replaced by ${entry.replacement}`);
      if (!entry.unchanged) {
        lines.push(`    ${colorText(color, 36, "note:")} modified`);
      }
    }
  }
  lines.push("");
  lines.push(`The running package bundles its skills from ${dirLabel(source)}.`);
  return lines;
}

/** One indented plain line for a copy update left alone, with its skill and folder named. */
function keptLine(entry: ScanEntry, color: boolean): string {
  return `  ${statusTag(color, entry.state)} ${entry.skill} in ${dirLabel(entry.dir)} (${entry.agents.join(", ")})`;
}

async function runCheck(ctx: CommandContext, args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({ args, options: CHECK_OPTIONS, allowPositionals: false }));
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }
  const scopeResult = parseScope(values.scope);
  if (typeof scopeResult === "number") return scopeResult;
  const scope = scopeResult;

  // The disk is the authority: the scan finds every seams-named copy in
  // every skill folder the library knows and judges it from its content,
  // stamp, the bundled skill, and the hash history. No metadata is read.
  const source = bundledSkillsDir();
  let entries;
  try {
    entries = await scanSkills({
      cwd: process.cwd(),
      scope,
      sourceDir: source,
      agents: values.agent as string[] | undefined,
    });
  } catch (error) {
    if (error instanceof UnknownAgentError) return usageError(error.message);
    process.stderr.write(`seams: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  if (ctx.json) {
    printJson(jsonEnvelope("skills check", { scope, source, entries }));
    return entries.every((entry) => entry.state === "ok") ? 0 : 1;
  }

  if (entries.length === 0) {
    printText(`No seams skills are present in the ${scope} scope.`);
    return 0;
  }
  for (const line of checkTextLines(entries, source, colorEnabled(ctx.agent))) {
    printText(line);
  }
  // The summary follows the list, so a blank line keeps it its own paragraph
  // instead of a lazy continuation of the last bullet.
  printText("");
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.state, (counts.get(entry.state) ?? 0) + 1);
  const summary = [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([state, count]) => `${count} ${state}`)
    .join(", ");
  printText(`Checked ${entries.length} copies: ${summary}.`);
  return counts.get("ok") === entries.length ? 0 : 1;
}

const UPDATE_OPTIONS = {
  scope: { type: "string" },
  agent: { type: "string", multiple: true },
  "dry-run": { type: "boolean" },
} as const;

/** "1 agent" or "3 agents". */
function agentCount(agents: string[]): string {
  return `${agents.length} agent${agents.length === 1 ? "" : "s"}`;
}

/**
 * At a terminal, ask once per retired copy update found and would only
 * report, naming the folder and every agent that uses it, and return the
 * ones the person agreed to remove. The answer defaults to no, and an input
 * that ends answers no.
 */
async function askToRemoveRetired(preview: UpdateReport): Promise<{ skill: string; dir: string }[]> {
  const candidates = preview.retired.filter((copy) => copy.action === "reported");
  if (candidates.length === 0) return [];
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const agreed: { skill: string; dir: string }[] = [];
  try {
    for (const copy of candidates) {
      let answer = "";
      try {
        answer = await rl.question(
          `Remove the retired skill ${copy.skill} from ${dirLabel(copy.dir)}? ` +
            `It is used by ${agentCount(copy.agents)}: ${copy.agents.join(", ")}. ` +
            `It was replaced by ${copy.replacement}. [y/N] `,
        );
      } catch {
        answer = "";
      }
      if (/^y(es)?$/i.test(answer.trim())) agreed.push({ skill: copy.skill, dir: copy.dir });
    }
  } finally {
    rl.close();
  }
  return agreed;
}

/** One retired copy as a bullet, with the follow-up line its action needs. */
function retiredLines(copy: RetiredCopy): string[] {
  const lines = [
    markdownBullet(`${copy.skill} in ${dirLabel(copy.dir)} (used by ${copy.agents.join(", ")}): ${copy.action}`),
  ];
  if (copy.action === "reported") lines.push("  Run `seams skills update` at a terminal to remove it.");
  else if (copy.note !== undefined) lines.push(`  ${squashWhitespace(copy.note)}`);
  return lines;
}

async function runUpdate(ctx: CommandContext, args: string[]): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({ args, options: UPDATE_OPTIONS, allowPositionals: false }));
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }
  const scopeResult = parseScope(values.scope);
  if (typeof scopeResult === "number") return scopeResult;
  const scope = scopeResult;
  const dryRun = values["dry-run"] === true;

  const agents = values.agent as string[] | undefined;

  // Removing a retired skill's folder is the person's call: ask only at a
  // terminal with no agent signal, never in a dry run, with --json, or when
  // an agent or a script runs update. Otherwise the copies stay and the
  // report says how to remove them.
  const interactive =
    !dryRun && !ctx.json && !ctx.agent &&
    process.stdin.isTTY === true && process.stdout.isTTY === true &&
    insideAgentSignals().length === 0;

  let report;
  try {
    // A dry run finds the retired copies the real run would only report, so
    // the question and the write share one account of what is retired.
    const removeRetired = interactive
      ? await askToRemoveRetired(await updateSkills({ scope, agents, dryRun: true }))
      : [];
    report = await updateSkills({ scope, agents, dryRun, removeRetired });
  } catch (error) {
    if (error instanceof UnknownAgentError) return usageError(error.message);
    process.stderr.write(`seams: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  const incomplete = report.targets.some((target) => target.action === "failed") ||
    report.retired.some((copy) => copy.action === "failed" || copy.action === "kept") ||
    report.kept.length > 0;

  if (ctx.json) {
    printJson(
      jsonEnvelope("skills update", {
        scope: report.scope,
        dryRun: report.dryRun,
        source: report.source,
        warnings: report.warnings,
        targets: report.targets,
        kept: report.kept,
        retired: report.retired,
        absent: report.absent,
        removedTrackingFile: report.removedTrackingFile,
      }),
    );
    return report.dryRun || !incomplete ? 0 : 1;
  }

  // Each part prints only when it has something to say, in this order.
  const color = colorEnabled(ctx.agent);
  const parts: string[][] = [];
  const written = report.targets.filter((target) => target.action !== "failed");
  if (written.length > 0) {
    parts.push([
      report.dryRun ? "Would update:" : "Updated:",
      ...written.map((target) => markdownBullet(`${target.skill} in ${dirLabel(target.dir)} (${target.reason})`)),
    ]);
  }
  const failed = report.targets.filter((target) => target.action === "failed");
  if (failed.length > 0) {
    parts.push([
      "Failed:",
      ...failed.map((target) =>
        markdownBullet(
          `${target.skill} in ${dirLabel(target.dir)} (${target.reason}): ${squashWhitespace(target.detail ?? "")}`,
        )
      ),
    ]);
  }
  if (report.retired.length > 0) {
    parts.push(["Retired skills:", ...report.retired.flatMap(retiredLines)]);
  }
  if (report.absent.length > 0) {
    parts.push([
      "Not installed here:",
      ...report.absent.map((item) =>
        markdownBullet(
          `${item.skill} is not installed in ${dirLabel(item.dir)}; add it with \`${item.command}\``,
        )
      ),
    ]);
  }
  if (report.kept.length > 0) {
    parts.push(["Left alone:", ...report.kept.map((entry) => keptLine(entry, color))]);
  }
  if (report.removedTrackingFile !== null) {
    const { path: file, planned } = report.removedTrackingFile;
    parts.push([
      `${planned ? "Would delete" : "Deleted"} ${displayPath(file)}; seams no longer keeps a tracking file.`,
    ]);
  }
  if (parts.length === 0) printText("Nothing to update from the running package.");
  parts.forEach((part, index) => {
    // A blank line keeps each part its own block instead of a lazy
    // continuation of the previous list.
    if (index > 0) printText("");
    for (const line of part) printText(line);
  });
  if (report.dryRun) {
    printText("");
    printText("Dry run: nothing written.");
    return 0;
  }
  return incomplete ? 1 : 0;
}

function subcommandMap(): Record<string, Subcommand> {
  return {
    list: { summary: "list the bundled skills with their groups and invocation", run: runList },
    get: { summary: "print a bundled skill and its references and assets", run: runGet },
    install: { summary: "install the complete collection, selected groups, or explicit skills for agent(s)", run: runInstall },
    check: { summary: "classify every installed skill copy against the running package", run: runCheck },
    update: { summary: "refresh outdated copies, add missing foundation skills, and offer to remove retired skills", run: runUpdate },
  };
}

/** The subcommands of `seams skills`, exported for the generated documentation. */
export function skillsSubcommands(): Record<string, { summary: string }> {
  return subcommandMap();
}

export const skillsCommand: Command = {
  summary: "inspect and install the bundled skills",
  usage: USAGE,
  options: [],
  // The subcommands (list, get, install, check, update) carry their own options:
  // scope, agent, skill, symlink, and dry-run. The generated docs describe them
  // in prose from the subcommand summaries.
  run(ctx) {
    const [name, ...rest] = ctx.args;
    if (name === undefined || name.startsWith("-")) {
      return usageError(name === undefined ? "Missing subcommand." : `Unexpected flag: ${name}`);
    }
    const subcommand = subcommandMap()[name];
    if (subcommand === undefined) {
      return usageError(`Unknown subcommand: ${name}`);
    }
    return subcommand.run(ctx, rest);
  },
};
