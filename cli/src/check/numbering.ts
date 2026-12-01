/**
 * The `numbering` check: proposal documents are named `NNNN-slug` in the form
 * they take, `NNNN-slug.md` as a file and `NNNN-slug` as a folder, and no two
 * proposals share a number. Gaps in the numbering are allowed: a missing
 * number only says a proposal was deleted or never written, so it is not a
 * finding.
 */
import path from "node:path";
import type { Project } from "../config.ts";
import { topLevelMarkdownEntries } from "../docs/discover.ts";
import type { Check, Finding } from "./types.ts";

/** The proposal file shape: four digits, a dash, and a non-empty slug. */
const NUMBERED_FILE = /^(\d{4})-.+\.md$/;

/** The proposal folder shape: four digits, a dash, and a non-empty slug. */
const NUMBERED_FOLDER = /^(\d{4})-.+$/;

function run(project: Project): Finding[] {
  const dir = project.paths.proposals;
  let entries;
  try {
    entries = topLevelMarkdownEntries(dir, { folderIndexes: true });
  } catch {
    return []; // The manifest check warns about homes that do not exist.
  }

  const findings: Finding[] = [];

  const numberOwners = new Map<string, string>();
  for (const entry of entries) {
    const repoPath = path.relative(project.root, entry.file).split(path.sep).join("/");
    const name = path.basename(entry.folder ?? entry.file);
    const match = entry.folder ? NUMBERED_FOLDER.exec(name) : NUMBERED_FILE.exec(name);
    if (match === null) {
      findings.push({
        id: "numbering",
        severity: "error",
        path: repoPath,
        message: entry.folder
          ? `proposal folder name is not NNNN-slug, got '${name}'`
          : `proposal file name is not NNNN-slug.md, got '${name}'`,
      });
      continue;
    }
    const number = match[1];
    const owner = numberOwners.get(number);
    if (owner !== undefined) {
      findings.push({
        id: "numbering",
        severity: "error",
        path: repoPath,
        message: `proposal number ${number} is already used by ${owner}`,
      });
    } else {
      numberOwners.set(number, repoPath);
    }
  }
  return findings;
}

export const numberingCheck: Check = {
  id: "numbering",
  run,
};
