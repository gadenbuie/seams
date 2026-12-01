/**
 * `seams check`: run every mechanical project check and report the findings,
 * grouped by file.
 *
 * Text output is Markdown: a `##` heading per file (the backticked path), one
 * bullet per finding. Exit 1 when any finding has error severity, 0 when
 * there are only warnings or no findings at all. The command does not run
 * formatting or the project's own checks; those stay in the project's
 * tooling.
 */
import { parseArgs } from "node:util";
import { checks } from "../check/index.ts";
import type { Finding } from "../check/types.ts";
import { findRoot, loadProject, ManifestError, MANIFEST_REPO_PATH } from "../config.ts";
import {
  colorEnabled,
  jsonEnvelope,
  printJson,
  printText,
  squashWhitespace,
  statusTag,
} from "../output.ts";
import type { Command, CommandContext } from "./index.ts";

const USAGE = "Usage: seams check [--json]";

function usageError(message: string): number {
  process.stderr.write(`${message}\n${USAGE}\n`);
  return 2;
}

/** Findings order: by file, then line, then check id. */
function compareFindings(a: Finding, b: Finding): number {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  const lineA = a.line ?? Number.MAX_SAFE_INTEGER;
  const lineB = b.line ?? Number.MAX_SAFE_INTEGER;
  if (lineA !== lineB) return lineA - lineB;
  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  return a.message < b.message ? -1 : a.message > b.message ? 1 : 0;
}

/**
 * One plain status line for one finding: the location (when the finding
 * points at one), the colorized severity tag, the check id, and the message.
 * The message is dynamic text, so it is squashed to keep one finding on one
 * line; the fixed `[severity] id:` prefix keeps it from stating a different
 * severity than the tag shows.
 */
function findingRow(finding: Finding, color: boolean): string {
  const at = finding.path === ""
    ? finding.line === undefined ? "" : `\`${finding.line}\` `
    : `\`${finding.path}${finding.line === undefined ? "" : `:${finding.line}`}\` `;
  return `${at}${statusTag(color, finding.severity)} ${finding.id}: ${squashWhitespace(finding.message)}`;
}

function printTextFindings(findings: Finding[], color: boolean): void {
  for (const finding of findings) {
    printText(findingRow(finding, color));
  }
}

function run(ctx: CommandContext): number {
  try {
    parseArgs({ args: ctx.args, allowPositionals: false });
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }

  const root = findRoot(process.cwd());
  let findings: Finding[];
  try {
    const project = loadProject(root);
    findings = checks.flatMap((check) => check.run(project));
  } catch (error) {
    // An invalid manifest leaves the documentation homes unknown, so no other
    // check can run; the issues themselves are this command's findings.
    if (!(error instanceof ManifestError)) throw error;
    findings = error.issues.map((issue) => ({
      id: "manifest",
      severity: "error" as const,
      path: MANIFEST_REPO_PATH,
      message: issue,
    }));
  }

  findings.sort(compareFindings);
  const errors = findings.filter((finding) => finding.severity === "error").length;
  const warnings = findings.length - errors;

  if (ctx.json) {
    printJson(jsonEnvelope("check", { findings, errors, warnings }));
  } else {
    // Plain status lines, not Markdown: one row per finding with its
    // location, severity tag, check id, and message.
    const color = colorEnabled(ctx.agent);
    printTextFindings(findings, color);
    if (findings.length === 0) {
      printText("No findings.");
    } else {
      // The summary follows the list, so a blank line keeps it its own
      // paragraph instead of a lazy continuation of the line above it.
      printText("");
      printText(`${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}.`);
    }
  }
  return errors > 0 ? 1 : 0;
}

export const checkCommand: Command = {
  summary: "run the project's mechanical checks",
  usage: USAGE,
  options: [],
  run,
};
