/**
 * The upgrade hand-off (proposal 0016, "Two commands with separate jobs").
 *
 * `upgradeInstructions` turns an `UpgradeState` into the Markdown hand-off an
 * agent reads to move a project to the running seams release, the way
 * `seams init` hands off a new project (`agentInstructions` in
 * `commands/init.ts`). The agent works with the operator, so the text asks
 * the agent to show what will change and to ask before it deletes or
 * replaces anything (principles.md, "Prefer safe to run over self-cleaning"),
 * and to explain the conceptual changes first, in short turns, because the
 * operator can read only so much in one sitting ("Account for the strengths
 * and limits of both parties").
 *
 * The steps appear in a fixed order and only when the state calls for them:
 * the changelog, `seams skills update`, modified copies, retired copies,
 * unmanaged copies, drift between the new skill text and the project's
 * documents, the checks, and recording. The changelog sections follow the
 * steps. An up-to-date project gets one line.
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

/** One step: its first line, then the lines that follow it, indented under it. */
interface Step {
  lead: string;
  more: string[];
}

/** `a`, `b`, and `c` as inline code, each skill once and in the order met. */
function skillList(entries: ScanEntry[]): string {
  const names = [...new Set(entries.map((entry) => entry.skill))];
  return names.map((name) => `\`${name}\``).join(", ");
}

/** One copy as a bullet: where it is and which agents read that place. */
function copyBullet(entry: ScanEntry, note?: string): string {
  const count = entry.agents.length;
  const readers =
    count === 0 ? "read by no known agent" : `read by ${count} agent${count === 1 ? "" : "s"}: ${entry.agents.join(", ")}`;
  const link = entry.link ? "; a link to another copy" : "";
  return `- \`${entry.skill}\` at \`${entry.path}\` (${readers}${link})${note === undefined ? "" : `. ${note}`}`;
}

export function upgradeInstructions(state: UpgradeState): string {
  if (state.upToDate) {
    return `seams ${state.runningVersion} is recorded and every seams skill is current.`;
  }
  const all = [...state.skills.project, ...state.skills.global];
  const inState = (wanted: ScanEntry["state"]): ScanEntry[] => all.filter((entry) => entry.state === wanted);
  const outdated = inState("outdated");
  const modified = inState("modified");
  const retired = inState("retired");
  const unmanaged = inState("unmanaged");
  const globalCopies = state.skills.global.length > 0;
  const globalRetired = state.skills.global.some((entry) => entry.state === "retired");

  const steps: Step[] = [];

  if (state.changelog.length > 0) {
    const releases = state.changelog.map((section) => section.version).join(", ");
    steps.push({
      lead: `Read the changelog sections below (${releases}), starting with each "Migration notes" heading.`,
      more: [
        "Explain the conceptual changes to the operator first, in the operator's terms and in a few short paragraphs, not as a list of commands.",
        "Say what each change means for how they and their agents work in this project, and follow `seams-orient` if it is installed.",
        "Answer their questions before you go on.",
      ],
    });
  }

  if (all.length > 0 || state.trackingFiles.length > 0) {
    const more = [
      "Update changes only copies seams wrote and can show are unchanged, so it needs no approval.",
      "It refreshes outdated copies, adds the foundation skills a location lacks (never `seams-adopt`), and deletes the old `seams-skills.json` tracking file where one exists, naming each deletion in its report.",
      "It never touches modified or unmanaged copies.",
      "Add `--dry-run` to show the operator what it would do first.",
      "It asks about retired copies only at a terminal. In your session it only reports them" +
        (retired.length > 0 ? ", so read the report and handle them in the retired step below." : "."),
      "It also names each skill that is missing from a folder where the rest of that skill's group is installed, with the command that installs it.",
      "Tell the operator which skills are missing, and run an install command only if they ask for it.",
    ];
    if (outdated.length > 0) more.unshift(`Outdated now: ${skillList(outdated)}.`);
    if (state.trackingFiles.length > 0) {
      more.push(`Tracking files found: ${state.trackingFiles.map((file) => `\`${file}\``).join(", ")}.`);
    }
    steps.push({
      lead: `Run \`seams skills update\`${globalCopies ? ", and again with `--scope global` for the global copies" : ""}.`,
      more,
    });
  }

  if (modified.length > 0) {
    steps.push({
      lead: `Modified copies (${modified.length}): ${skillList(modified)}.`,
      more: [
        "They carry local edits, and update leaves them alone.",
        "For each one, show the operator the local copy next to the current text from `seams skills get <skill>`, say in plain words what differs, and ask whether to keep it, replace it, or merge the two.",
        "Never replace a copy before the operator answers.",
        ...modified.map((entry) => copyBullet(entry)),
        "To replace a copy after a yes, delete its folder and run `seams skills install --skill <skill>`.",
        "To merge, edit the local copy by hand. A merged copy still shows as modified, because it no longer matches what seams ships.",
      ],
    });
  }

  if (retired.length > 0) {
    steps.push({
      lead: `Retired copies (${retired.length}): ${skillList(retired)}.`,
      more: [
        "seams no longer ships these skills, and a stale copy can mislead an agent.",
        "For each one, tell the operator where it is, which agents read it, and which skill replaced it, then ask whether to remove it.",
        "Removing a folder removes it for every agent that reads it, so name all of them in your question.",
        "Remove only the folders the operator agrees to, and leave the rest.",
        ...retired.map((entry) =>
          copyBullet(
            entry,
            `Replaced by ${entry.replacement ?? "another skill"}${entry.unchanged ? "" : ". It holds local edits, so show its text before you ask"}.`,
          ),
        ),
        "To remove one, delete only the folders the operator agreed to, and the links to them.",
        "Do not run `npx skills remove`: it clears the skill for every agent, including folders the operator wants to keep.",
        "Then run `seams skills check`" +
          (globalRetired ? ", and `seams skills check --scope global` for the global copies" : "") +
          " to confirm the removed folders are gone and every folder the operator kept is still there.",
      ],
    });
  }

  if (unmanaged.length > 0) {
    steps.push({
      lead: `Unmanaged copies (${unmanaged.length}): ${skillList(unmanaged)}.`,
      more: [
        "seams cannot account for them: they have no seams hash line and match no release, for example a copy installed from GitHub between releases, or a folder seams does not ship.",
        "Tell the operator what you found, and leave them alone: do not update, replace, or remove them.",
        ...unmanaged.map((entry) => copyBullet(entry)),
      ],
    });
  }

  if (state.changelog.length > 0 || outdated.length > 0) {
    steps.push({
      lead: "The new skill text may say things the project's documents do not yet, for example the wider meaning of drift.",
      more: [
        "Suggest that the operator run `/seams-review` with no argument to look for those gaps, and run it only when they agree.",
      ],
    });
  }

  steps.push({
    lead: "Run `seams doctor` and `seams check`.",
    more: [
      "Then tell the operator what changed: which skills were refreshed, which copies were kept, replaced, or removed, and anything either command still reports.",
    ],
  });
  steps.push({
    lead: "When the operator confirms the upgrade is complete, run `seams upgrade record`.",
    more: [
      "It changes only `seamsVersion` in `.agents/seams.json`.",
      "Do not run it earlier: if the upgrade stops partway, running `seams upgrade` again starts from the release still recorded.",
    ],
  });

  const lines = [
    `## Upgrade from seams ${state.recordedVersion} to ${state.runningVersion}`,
    "",
    `Move this project from seams ${state.recordedVersion} to ${state.runningVersion} with the operator.`,
    "`seams upgrade` has changed no file, and nothing here changes one until you act.",
    "The operator can read only so much at once and cannot cheaply check a long list of changes, so work in short turns: say what you found, say what you propose, and ask before you delete or replace anything.",
    "Do the steps in order.",
    "",
  ];
  steps.forEach((step, index) => {
    lines.push(`${index + 1}. ${step.lead}`);
    for (const line of step.more) lines.push(`   ${line}`);
  });
  for (const section of state.changelog) {
    lines.push("", `### ${section.version}`, "", section.body);
  }
  return lines.join("\n");
}
