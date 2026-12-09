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
 * selection. `skills check` classifies every installed copy (ok, modified,
 * missing, unmanaged, adoptable, outdated, or divergent) and exits 1 when
 * anything is not ok; an unmanaged copy byte-identical to the bundle is
 * adoptable, and a differing one keeps manual reconciliation. `skills update`
 * refreshes the outdated and missing copies and adopts the adoptable ones by
 * recording their destinations without writing files, leaving modified,
 * unmanaged, and divergent copies for manual reconciliation.
 *
 * The install report lines, JSON payload, and exit codes are shared with
 * `seams install` and `seams init` (./install.ts exports them).
 */
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import os from "node:os";
import path from "node:path";
import { canonicalSkillName, listBundledSkills, readBundledSkill, shortSkillName } from "../skills/bundled.ts";
import { checkSkills, RETIRED_SKILLS, updateSkills } from "../skills/check.ts";
import type { CheckEntry, RetiredCopy, UpdateTarget } from "../skills/check.ts";
import { UnsupportedAgentError, installSkills, installationStatuses } from "../skills/install.ts";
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
      "No supported agents detected; pass --agent to choose one (claude-code, codex, pi).\n",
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
 * skill: the skill's name and one indented `[state]` line per destination,
 * with the installed path when the state needs attention and a `note:` line
 * when the classifier left one. Copies that share a state and destination
 * collapse onto one line listing their agents. The closing lines state
 * where the running package's bundled skills live and the copy counts. The
 * color follows the same rules as doctor's.
 */
function checkTextLines(entries: CheckEntry[], source: string, color: boolean): string[] {
  const lines: string[] = [];
  const bySkill = new Map<string, CheckEntry[]>();
  for (const entry of entries) {
    const copies = bySkill.get(entry.skill);
    if (copies === undefined) bySkill.set(entry.skill, [entry]);
    else copies.push(entry);
  }
  let first = true;
  for (const [skill, copies] of bySkill) {
    if (!first) lines.push("");
    first = false;
    lines.push(skill);
    let at = 0;
    while (at < copies.length) {
      const entry = copies[at];
      let end = at + 1;
      while (
        end < copies.length &&
        copies[end].state === entry.state &&
        copies[end].path === entry.path &&
        copies[end].note === entry.note
      ) {
        end++;
      }
      const agents = copies.slice(at, end).map((copy) => copy.agent).join(",");
      // A copy that is ok needs no path: the record and the bundle agree.
      const where = entry.state === "ok" ? "" : `: ${displayPath(entry.path)}`;
      lines.push(`  ${statusTag(color, entry.state)} ${agents}${where}`);
      if (entry.note !== undefined) {
        lines.push(`    ${colorText(color, 36, "note:")} ${squashWhitespace(entry.note)}`);
      }
      at = end;
    }
  }
  lines.push("");
  lines.push(`The running package bundles its skills from ${dirLabel(source)}.`);
  return lines;
}

/** One indented plain line for a copy update left alone, with its skill named. */
function keptLine(entry: CheckEntry, color: boolean): string {
  return `  ${statusTag(color, entry.state)} ${entry.agent} — ${entry.skill}: ${displayPath(entry.path)}`;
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

  let report;
  try {
    report = await checkSkills({
      scope,
      agents: values.agent === undefined ? undefined : (values.agent as AgentId[]),
    });
  } catch (error) {
    if (error instanceof UnsupportedAgentError) return usageError(error.message);
    process.stderr.write(`seams: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  if (ctx.json) {
    printJson(
      jsonEnvelope("skills check", {
        scope: report.scope,
        agents: report.agents,
        source: report.source,
        metaPath: report.metaPath,
        entries: report.entries,
      }),
    );
    return report.entries.every((entry) => entry.state === "ok") ? 0 : 1;
  }

  if (report.entries.length === 0) {
    printText(`No seams skills are recorded or present in the ${report.scope} scope.`);
    return 0;
  }
  for (const line of checkTextLines(report.entries, report.source, colorEnabled(ctx.agent))) {
    printText(line);
  }
  // The summary follows the list, so a blank line keeps it its own paragraph
  // instead of a lazy continuation of the last bullet.
  printText("");
  const counts = new Map<string, number>();
  for (const entry of report.entries) counts.set(entry.state, (counts.get(entry.state) ?? 0) + 1);
  const summary = [...counts.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([state, count]) => `${count} ${state}`)
    .join(", ");
  printText(`Checked ${report.entries.length} copies: ${summary}.`);
  return counts.get("ok") === report.entries.length ? 0 : 1;
}

const UPDATE_OPTIONS = {
  scope: { type: "string" },
  agent: { type: "string", multiple: true },
  "dry-run": { type: "boolean" },
} as const;

/**
 * At a terminal, ask once per retired skill whether to remove its unmodified
 * copies, and return the skills the person agreed to. The answer defaults to
 * no, and an input that ends answers no.
 */
async function askToRemoveRetired(scope: Scope, agents: AgentId[] | undefined): Promise<string[]> {
  const check = await checkSkills({ scope, agents });
  const counts = new Map<string, number>();
  for (const entry of check.entries) {
    if (RETIRED_SKILLS[entry.skill] === undefined || entry.bundledHash !== undefined) continue;
    if (entry.state !== "ok" && entry.state !== "missing") continue;
    counts.set(entry.skill, (counts.get(entry.skill) ?? 0) + 1);
  }
  if (counts.size === 0) return [];
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const agreed: string[] = [];
  try {
    for (const [skill, count] of counts) {
      const where = count === 1 ? "1 location" : `${count} locations`;
      let answer = "";
      try {
        answer = await rl.question(
          `${skill} is retired and replaced by ${RETIRED_SKILLS[skill]}. Remove its copy from ${where}? [y/N] `,
        );
      } catch {
        answer = "";
      }
      if (/^y(es)?$/i.test(answer.trim())) agreed.push(skill);
    }
  } finally {
    rl.close();
  }
  return agreed;
}

/** One retired copy as a bullet, saying what happened and what replaced it. */
function retiredLine(copy: RetiredCopy, dryRun: boolean): string {
  const what = `\`${copy.skill}\` (${copy.agent}) at \`${copy.path}\``;
  if (copy.action === "removed") return markdownBullet(`${what}: removed; replaced by ${copy.replacement}.`);
  if (copy.action === "planned") return markdownBullet(`${what}: would remove; replaced by ${copy.replacement}.`);
  return markdownBullet(
    `${what}: retired and replaced by ${copy.replacement}${dryRun ? "" : "; left in place"}. ` +
      `To remove it, run \`${copy.command}\` at a terminal.`,
  );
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

  const agents = values.agent === undefined ? undefined : (values.agent as AgentId[]);

  // Removing a retired skill's copies is the person's call: ask only at a
  // terminal with no agent signal, never in a dry run, with --json, or when
  // an agent or a script runs update. Otherwise the copies stay and the
  // report says how to remove them.
  const interactive =
    !dryRun && !ctx.json && !ctx.agent &&
    process.stdin.isTTY === true && process.stdout.isTTY === true &&
    insideAgentSignals().length === 0;

  let report;
  try {
    const removeRetired = interactive ? await askToRemoveRetired(scope, agents) : [];
    report = await updateSkills({ scope, agents, dryRun, removeRetired });
  } catch (error) {
    if (error instanceof UnsupportedAgentError) return usageError(error.message);
    process.stderr.write(`seams: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  if (ctx.json) {
    printJson(
      jsonEnvelope("skills update", {
        scope: report.scope,
        agents: report.agents,
        dryRun: report.dryRun,
        source: report.source,
        metaPath: report.metaPath,
        warnings: report.warnings,
        targets: report.targets,
        kept: report.kept,
        retired: report.retired,
        entries: report.entries,
        metaUpdated: report.metaUpdated,
      }),
    );
    if (report.dryRun) return 0;
    const incomplete = report.targets.some((target) => target.action === "skipped" || target.action === "failed");
    return incomplete || report.kept.length > 0 ? 1 : 0;
  }

  if (report.targets.length > 0) {
    // The target list is truly rectangular (skill, agent, action, path), so
    // it is a Markdown table; the blank line keeps it its own block.
    printText(markdownTable(
      ["Skill", "Agent", "Action", "Path"],
      report.targets.map((target) => {
        const detail = target.detail === undefined ? "" : ` (${target.detail})`;
        const action = report.dryRun
          ? target.action === "skipped"
            ? `would skip (${target.reason})${detail}`
            : target.reason === "adoptable"
              ? "would adopt (identical copy)"
              : target.reason === "required"
                ? "would add (required shared skill)"
                : `would update (${target.reason})`
          : target.action === "updated"
            ? target.reason === "required"
              ? "added (required shared skill)"
              : `updated (${target.reason})`
            : target.action === "adopted"
              ? target.reason === "required"
                ? "adopted (required shared skill, identical copy)"
                : "adopted (identical copy, no files written)"
              : `${target.action} (${target.reason})${detail}`;
        return [target.skill, target.agent, action, target.path];
      }),
    ).join("\n"));
    printText("");
  }
  if (report.retired.length > 0) {
    printText("Retired skills:");
    for (const copy of report.retired) printText(retiredLine(copy, report.dryRun));
    printText("");
  }
  if (report.dryRun) {
    if (report.targets.length === 0 && report.retired.length === 0) {
      printText("Nothing to update from the running package.");
    }
    printText("Dry run: nothing written.");
    return 0;
  }
  if (report.kept.length > 0) {
    const color = colorEnabled(ctx.agent);
    printText("Left for manual reconciliation:");
    for (const entry of report.kept) {
      printText(keptLine(entry, color));
      if (entry.note !== undefined) {
        printText(`    ${colorText(color, 36, "note:")} ${squashWhitespace(entry.note)}`);
      }
    }
    // The summary follows the list, so a blank line keeps it its own
    // paragraph instead of a lazy continuation of the last bullet.
    printText("");
  }
  const counts = { updated: 0, adopted: 0, skipped: 0, failed: 0 };
  for (const target of report.targets) {
    if (target.action === "updated") counts.updated += 1;
    else if (target.action === "adopted") counts.adopted += 1;
    else if (target.action === "skipped") counts.skipped += 1;
    else if (target.action === "failed") counts.failed += 1;
  }
  printText(
    `Updated ${counts.updated}, adopted ${counts.adopted}, skipped ${counts.skipped}, failed ${counts.failed}` +
      `${report.kept.length > 0 ? `, kept ${report.kept.length} for manual reconciliation` : ""}.`,
  );
  return counts.skipped > 0 || counts.failed > 0 || report.kept.length > 0 ? 1 : 0;
}

function subcommandMap(): Record<string, Subcommand> {
  return {
    list: { summary: "list the bundled skills with their groups and invocation", run: runList },
    get: { summary: "print a bundled skill and its references and assets", run: runGet },
    install: { summary: "install the complete collection, selected groups, or explicit skills for agent(s)", run: runInstall },
    check: { summary: "classify every installed skill copy against the running package", run: runCheck },
    update: { summary: "refresh recorded copies, add missing shared foundation skills, and offer to remove retired skills", run: runUpdate },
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
