/**
 * `seams upgrade`: the hand-off for moving a project to the running seams
 * release, and the one write that records the upgrade as done.
 *
 * `seams upgrade` collects the state an agent acts on (proposal 0016, "Two
 * commands with separate jobs"): the recorded and running releases, the
 * installed skill copies the disk-only scan judges in both scopes, the
 * seams-skills tracking files that still exist, and the changelog sections
 * between the recorded and running releases. It changes no files: text
 * output is the hand-off itself, and `--json` is the state plus the
 * hand-off as `instructions`.
 *
 * `seams upgrade record` is the one write, and it writes only the manifest's
 * `seamsVersion`, the way `seams reconcile record` records a revision: an
 * equal version changes nothing, a manifest recording a newer release is
 * refused, and otherwise the running release is recorded with the manifest
 * rewritten around that one field.
 *
 * seams#c5ph owns the final hand-off prose; the wording here is this unit's
 * short, working version.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { findRoot, loadProject, manifestPath, MANIFEST_REPO_PATH } from "../config.ts";
import { jsonEnvelope, printJson, printText } from "../output.ts";
import { bundledSkillsDir } from "../skills/bundled.ts";
import type { Scope } from "../skills/install.ts";
import { packageVersion, seamsSkillsMetaPath } from "../skills/package.ts";
import { scanSkills, type ScanEntry } from "../skills/scan.ts";
import type { Command, CommandContext } from "./index.ts";
import { readChangelogSections } from "../upgrade/changelog.ts";
import { upgradeInstructions, type UpgradeState } from "../upgrade/handoff.ts";
import { compareVersions } from "../upgrade/version.ts";

const USAGE = "Usage: seams upgrade [record]";

const NO_MANIFEST = `No manifest at ${MANIFEST_REPO_PATH}; run seams init first.`;

function usageError(message: string): number {
  process.stderr.write(`${message}\n${USAGE}\n`);
  return 2;
}

/**
 * `seams upgrade record`: move the manifest's `seamsVersion` to the running
 * release. Equal changes nothing; a manifest recording a newer release is
 * refused; otherwise the manifest is rewritten with only `seamsVersion`
 * changed. The file was already validated when the project loaded.
 */
function runRecord(ctx: CommandContext, args: string[]): number {
  try {
    parseArgs({ args, options: {}, allowPositionals: false });
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }

  const project = loadProject(findRoot(process.cwd()));
  if (project.manifest === undefined) {
    process.stderr.write(`${NO_MANIFEST}\n`);
    return 1;
  }
  const runningVersion = packageVersion();
  const previous = project.manifest.seamsVersion;
  const comparison = compareVersions(previous, runningVersion);
  if (comparison > 0) {
    process.stderr.write(
      `The manifest records seams ${previous}, newer than the running ${runningVersion}; nothing was recorded.\n`,
    );
    return 1;
  }
  const changed = comparison !== 0;
  if (changed) {
    const file = manifestPath(project.root);
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    raw.seamsVersion = runningVersion;
    try {
      writeFileSync(file, JSON.stringify(raw, null, 2) + "\n");
    } catch (error) {
      process.stderr.write(
        `Could not write ${MANIFEST_REPO_PATH}: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      return 1;
    }
  }

  if (ctx.json) {
    printJson(jsonEnvelope("upgrade record", { previous, recorded: runningVersion, changed }));
    return 0;
  }
  printText(
    changed
      ? `Recorded seams ${runningVersion} in ${MANIFEST_REPO_PATH}.`
      : `seams ${runningVersion} is already recorded; ${MANIFEST_REPO_PATH} was not changed.`,
  );
  return 0;
}

/** The project and global tracking-file paths that exist. */
function trackingFiles(root: string): string[] {
  return (["project", "global"] as const)
    .map((scope) => seamsSkillsMetaPath(root, scope))
    .filter((file) => existsSync(file));
}

/** `seams upgrade`: print the hand-off and, with `--json`, the state. */
async function run(ctx: CommandContext): Promise<number> {
  if (ctx.args[0] === "record") return runRecord(ctx, ctx.args.slice(1));
  try {
    parseArgs({ args: ctx.args, options: {}, allowPositionals: false });
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }

  const project = loadProject(findRoot(process.cwd()));
  if (project.manifest === undefined) {
    process.stderr.write(`${NO_MANIFEST}\n`);
    return 1;
  }

  const runningVersion = packageVersion();
  const recordedVersion = project.manifest.seamsVersion;
  const source = bundledSkillsDir();
  const skills: Record<Scope, ScanEntry[]> = { project: [], global: [] };
  try {
    for (const scope of ["project", "global"] as const) {
      skills[scope] = await scanSkills({ cwd: project.root, scope, sourceDir: source });
    }
  } catch (error) {
    process.stderr.write(`seams: ${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }

  const notCurrent = (entry: ScanEntry): boolean => entry.state === "outdated" || entry.state === "retired";
  const state: UpgradeState = {
    recordedVersion,
    runningVersion,
    upToDate:
      recordedVersion === runningVersion &&
      ![...skills.project, ...skills.global].some(notCurrent),
    skills,
    trackingFiles: trackingFiles(project.root),
    changelog: readChangelogSections(recordedVersion, runningVersion),
  };

  if (ctx.json) {
    printJson(jsonEnvelope("upgrade", { ...state, instructions: upgradeInstructions(state) }));
    return 0;
  }
  printText(upgradeInstructions(state));
  return 0;
}

export const upgradeCommand: Command = {
  summary: "Show what upgrading this project to the running seams release involves",
  usage: USAGE,
  options: [],
  run,
};
