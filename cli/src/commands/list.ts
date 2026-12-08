/**
 * `seams list`: catalog the documents in a project's documentation homes.
 *
 * Text output is Markdown: a `##` heading per document type, one top bullet
 * per document with its details nested as sub-bullets, and what a whole group
 * shares stated once in a note line under the heading. Canon, overviews, and
 * notes lead with the title; proposals and plans lead with the path, because
 * their authority embeds the frontmatter status, which is document text.
 * JSON output is a stable envelope holding the same documents plus
 * warnings about missing homes.
 */
import { parseArgs } from "node:util";
import path from "node:path";
import { findRoot, loadProject, type PathKey, type Project } from "../config.ts";
import { discoverDocuments, TYPE_ORDER, type DocType } from "../docs/discover.ts";
import {
  formatBytes,
  jsonEnvelope,
  markdownBullet,
  markdownHeading,
  printJson,
  printText,
  squashWhitespace,
} from "../output.ts";
import type { Command, CommandContext } from "./index.ts";

const TYPE_FLAGS = ["canon", "overviews", "proposals", "plans", "notes"] as const;

const FLAG_TO_TYPE: Record<(typeof TYPE_FLAGS)[number], DocType> = {
  canon: "canon",
  overviews: "overview",
  proposals: "proposal",
  plans: "plan",
  notes: "note",
};

/** The `##` heading label each document type shows in grouped text output. */
const TYPE_HEADINGS: Record<DocType, string> = {
  canon: "Canon",
  overview: "Overviews",
  proposal: "Proposals",
  plan: "Plans",
  note: "Notes",
};

/**
 * The one-line notes printed around a group's `Base path:` line, stating once
 * what every document in the group shares. `above` sits between the heading
 * and the base path; `after` sits directly under it. Canon needs neither: the
 * heading `## Canon` already says what its documents are. The notes note
 * doubles as the authority label for notes, because a note's authority is fixed
 * text too, and the proposals note carries the acceptance rule that the status
 * row no longer states.
 */
const GROUP_NOTES: Partial<Record<DocType, { above?: string; after?: string }>> = {
  overview: { above: "Note: verify important claims against code." },
  proposal: { after: "Note: work starts only when a proposal is accepted." },
  note: { above: "Note: notes are local working notes kept for a limited time; they are scratch, not decisions." },
};

/** The documentation home each document type lives in. */
const TYPE_PATH_KEYS: Record<DocType, PathKey> = {
  canon: "design",
  overview: "overviews",
  proposal: "proposals",
  plan: "plans",
  note: "notes",
};

/**
 * A documentation home as the `Base path:` line shows it: repo-relative with
 * forward slashes and a trailing slash, so each row can show its document's
 * path relative to the home.
 */
function homeBase(project: Project, key: PathKey): string {
  const relative = path.relative(project.root, path.resolve(project.root, project.paths[key]));
  return `${relative.split(path.sep).join("/")}/`;
}

const USAGE = "Usage: seams list [--type canon|overviews|proposals|plans|notes]";

function usageError(message: string): number {
  process.stderr.write(`${message}\n${USAGE}\n`);
  return 2;
}

/**
 * The fields of one document that `list` shows, in the order the rows show
 * them. Every dynamic value is squashed to one line, so one document stays
 * one top bullet with sub-bullets and cannot change the list structure.
 */
interface DocFields {
  path: string;
  title: string;
  bytes: number;
  description: string | null;
  status?: string | null;
  problems: string[];
}

function rowProblems(doc: DocFields): string {
  return doc.problems.length > 0 ? ` [problems: ${doc.problems.join("; ")}]` : "";
}

/**
 * The rows for one document, under a `Base path:` line that names the home.
 * Every group shares one row shape: the backticked path relative to the base
 * path with its size, then the title on the top bullet, and the remaining
 * fields as sub-bullets. A proposal's or plan's status is document text, so
 * it is squashed to one line; a document without a status shows none.
 */
function docRows(doc: DocFields, basePath: string): string[] {
  const relative = doc.path.startsWith(basePath) ? doc.path.slice(basePath.length) : doc.path;
  const head = markdownBullet(
    `\`${relative}\` (${formatBytes(doc.bytes)}) — ${squashWhitespace(doc.title)}${rowProblems(doc)}`,
  );
  const sub = (text: string): string => `  ${markdownBullet(text)}`;
  const rows: string[] = [head];
  if (doc.status) rows.push(sub(`status: ${squashWhitespace(doc.status)}`));
  if (doc.description !== null) rows.push(sub(squashWhitespace(doc.description)));
  return rows;
}

function run(ctx: CommandContext): number {
  let values: { type?: string };
  try {
    ({ values } = parseArgs({
      args: ctx.args,
      options: { type: { type: "string" } },
      allowPositionals: false,
    }));
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }

  let filter: DocType | undefined;
  if (values.type !== undefined) {
    const flag = values.type as (typeof TYPE_FLAGS)[number];
    if (!TYPE_FLAGS.includes(flag)) {
      return usageError(
        `Unknown type '${values.type}'. Expected one of: ${TYPE_FLAGS.join(", ")}`,
      );
    }
    filter = FLAG_TO_TYPE[flag];
  }

  const project = loadProject(findRoot(process.cwd()));
  const { documents, warnings } = discoverDocuments(project);
  // General listings omit notes, the lowest-weight local memory; only the
  // explicit --type notes selects them.
  const selected =
    filter === undefined
      ? documents.filter((doc) => doc.type !== "note")
      : documents.filter((doc) => doc.type === filter);

  if (ctx.json) {
    printJson(jsonEnvelope("list", { documents: selected, warnings }));
    return 0;
  }

  let firstGroup = true;
  for (const type of TYPE_ORDER) {
    const group = selected.filter((doc) => doc.type === type);
    if (group.length === 0) continue;
    // A blank line sets each group off from the one before it and sets the
    // rows off from the heading block above them.
    if (!firstGroup) printText("");
    firstGroup = false;
    printText(markdownHeading(TYPE_HEADINGS[type]));
    const notes = GROUP_NOTES[type];
    if (notes?.above !== undefined) printText(notes.above);
    printText("");
    // The base path ends with a slash, so each row shows its document's
    // path relative to the home.
    const basePath = homeBase(project, TYPE_PATH_KEYS[type]);
    printText(`Base path: \`${basePath}\``);
    if (notes?.after !== undefined) printText(notes.after);
    printText("");
    for (const doc of group) {
      for (const row of docRows(doc, basePath)) printText(row);
    }
  }
  for (const warning of warnings) {
    process.stderr.write(`warning: ${warning}\n`);
  }
  return 0;
}

export const listCommand: Command = {
  summary: "list the documents in the project's documentation homes",
  usage: USAGE,
  options: [
    {
      name: "type",
      value: "<type>",
      choices: ["canon", "overviews", "proposals", "plans", "notes"],
      description: "List only documents of this type.",
    },
  ],
  run,
};
