/**
 * The upgrade hand-off (proposal 0016, "Two commands with separate jobs").
 *
 * `upgradeInstructions` turns an `UpgradeState` into the Markdown hand-off an
 * agent reads to move a project to the running seams release, the way
 * `seams init` hands off a new project. The list keeps only the steps the
 * state calls for: the changelog step when the changelog has sections, the
 * update step when a copy is outdated, the modified-copy step when a copy is
 * modified, and the retired-copy step when a copy is retired. The final two
 * steps, checking and recording, always apply.
 *
 * This unit's wording is deliberately short: seams#c5ph writes the final
 * hand-off prose and replaces this function's body, keeping its signature.
 */
import type { ScanEntry } from "../skills/scan.ts";

/** What `seams upgrade` knows about a project's position in the releases. */
export interface UpgradeState {
  /** The `seamsVersion` the manifest records. */
  recordedVersion: string;
  /** The running package's version. */
  runningVersion: string;
  /** True when the recorded version is the running one and no copy is outdated or retired. */
  upToDate: boolean;
  /** The installed copies the scan judged, per scope. */
  skills: { project: ScanEntry[]; global: ScanEntry[] };
  /** The seams-skills tracking files that exist, absolute paths. */
  trackingFiles: string[];
  /** The changelog sections between the recorded and running releases. */
  changelog: { version: string; body: string }[];
}

export function upgradeInstructions(state: UpgradeState): string {
  if (state.upToDate) {
    return `seams ${state.runningVersion} is recorded and every seams skill is current.`;
  }
  const has = (stateOf: (entry: ScanEntry) => boolean): boolean =>
    [...state.skills.project, ...state.skills.global].some(stateOf);
  const steps: string[] = [];
  if (state.changelog.length > 0) {
    steps.push("Read the changelog sections below and explain their migration notes to the operator.");
  }
  if (has((entry) => entry.state === "outdated")) {
    steps.push("Run `seams skills update` to refresh the outdated copies.");
  }
  if (has((entry) => entry.state === "modified")) {
    steps.push(
      "Show the operator each modified copy next to `seams skills get <skill>`, and ask whether to keep or replace it.",
    );
  }
  if (has((entry) => entry.state === "retired")) {
    steps.push("Ask the operator before removing a retired copy.");
  }
  steps.push("Run `seams doctor` and `seams check`.");
  steps.push("When the operator confirms the upgrade is complete, run `seams upgrade record`.");

  const lines = [`## Upgrade from seams ${state.recordedVersion} to ${state.runningVersion}`, ""];
  steps.forEach((step, index) => lines.push(`${index + 1}. ${step}`));
  for (const section of state.changelog) {
    lines.push("", `### ${section.version}`, "", section.body);
  }
  return lines.join("\n");
}
