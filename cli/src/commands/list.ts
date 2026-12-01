/**
 * `seams list`: catalog the documents in a project's documentation homes.
 *
 * Text output is Markdown: a `##` heading per document type, one bullet per
 * document, and the authority label stated once per group instead of on every
 * row. JSON output is a stable envelope holding the same documents plus
 * warnings about missing homes.
 */
import { parseArgs } from "node:util";
import { findRoot, loadProject } from "../config.ts";
import { discoverDocuments, TYPE_ORDER, type DocType } from "../docs/discover.ts";
import {
  formatBytes,
  jsonEnvelope,
  markdownBullet,
  markdownHeading,
  printJson,
  printText,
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
 * The document types whose authority label is fixed text from the code. Only
 * these hoist the label to the group heading: a proposal's or plan's label
 * embeds its frontmatter status, which is document text, so it stays on the
 * row and the heading text remains fixed code labels.
 */
const HOISTED_TYPES: ReadonlySet<DocType> = new Set<DocType>([
  "canon",
  "overview",
  "note",
]);

const USAGE = "Usage: seams list [--type canon|overviews|proposals|plans|notes]";

function usageError(message: string): number {
  process.stderr.write(`${message}\n${USAGE}\n`);
  return 2;
}

/**
 * The one authority every document in the group shares, or undefined when the
 * group mixes authorities. A shared label hoists to the group heading; the
 * authority label carries the status for proposals and plans, so a draft never
 * reads as accepted and an overview never reads as canon.
 */
function sharedAuthority(group: { authority: string }[]): string | undefined {
  let shared: string | undefined = undefined;
  for (const doc of group) {
    if (shared === undefined) shared = doc.authority;
    else if (doc.authority !== shared) return undefined;
  }
  return shared;
}

/** One Markdown bullet for one document, beginning with its backticked path. */
function docRow(
  doc: {
    path: string;
    title: string;
    bytes: number;
    authority: string;
    description: string | null;
    problems: string[];
  },
  showAuthority: boolean,
): string {
  let row = `\`${doc.path}\` — ${squashWhitespace(doc.title)} (${formatBytes(doc.bytes)})`;
  // Every dynamic value is squashed to one line, so one document stays one
  // bullet and cannot change the list structure.
  if (showAuthority) row += ` · ${squashWhitespace(doc.authority)}`;
  if (doc.description !== null) row += ` · ${squashWhitespace(doc.description)}`;
  if (doc.problems.length > 0) {
    row += ` [problems: ${doc.problems.join("; ")}]`;
  }
  return row;
}

/** Collapse internal whitespace so one document stays on one text line. */
function squashWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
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

  for (const type of TYPE_ORDER) {
    const group = selected.filter((doc) => doc.type === type);
    if (group.length === 0) continue;
    const hoisted = HOISTED_TYPES.has(type) ? sharedAuthority(group) : undefined;
    printText(markdownHeading(TYPE_HEADINGS[type], hoisted));
    for (const doc of group) {
      printText(markdownBullet(docRow(doc, hoisted === undefined)));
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
