/**
 * `seams read`: print a whole document, one section, or one inclusive line
 * range. `seams read outline <document>` prints the document's headings with
 * their line ranges and byte sizes as a Markdown table.
 *
 * A document is a repo-relative path, or a path inside any configured home.
 * A repo-relative path that exists is the document; a bare name that then
 * matches several shared homes is ambiguous, and the command exits 1 listing
 * them, while the notes home matches only when no shared home does.
 * A resolution that leaves the repository root, directly or through a symlink,
 * is rejected. Every output carries the document's path, its authority label,
 * and the exact line range returned, so a later read can target the same
 * passage. Reads never write files and never touch the network.
 */
import { readFileSync, realpathSync, statSync } from "node:fs";
import { parseArgs } from "node:util";
import path from "node:path";
import { findRoot, loadProject, PATH_KEYS, SHARED_PATH_KEYS, type Project } from "../config.ts";
import { authorityOf, type DocType } from "../docs/discover.ts";
import { parseFrontmatter } from "../docs/frontmatter.ts";
import { outline, type DocLine, type Heading } from "../docs/outline.ts";
import { jsonEnvelope, formatBytes, printJson, printText } from "../output.ts";
import type { Command, CommandContext } from "./index.ts";

const USAGE = [
  "Usage: seams read <document> [--section <heading> | --lines <a-b>]",
  "       seams read outline <document>",
].join("\n");

const HOME_TYPES: Record<(typeof PATH_KEYS)[number], DocType> = {
  design: "canon",
  overviews: "overview",
  proposals: "proposal",
  plans: "plan",
  notes: "note",
};

function usageError(message: string): number {
  process.stderr.write(`${message}\n${USAGE}\n`);
  return 2;
}

function runtimeError(message: string): number {
  process.stderr.write(`${message}\n`);
  return 1;
}

/** The document's repo-relative path with forward slashes. */
function repoRelative(root: string, file: string): string {
  return path.relative(root, file).split(path.sep).join("/");
}

/**
 * Resolve a document argument: a repo-relative path, or a path inside any
 * configured home. Resolutions that leave the repository root, including
 * through a symlink, throw. A bare name that matches several homes resolves
 * to all of them, so the caller can report the ambiguity.
 */
export function resolveDocuments(project: Project, input: string): string[] {
  const root = realpathSync(project.root);
  const outside = (candidate: string): boolean => {
    const rel = path.relative(root, candidate);
    return rel.startsWith("..") || path.isAbsolute(rel);
  };

  /** The candidate's real path when it is a readable file, else null. */
  const asFile = (candidate: string): string | null => {
    let real: string;
    try {
      real = realpathSync(candidate);
    } catch {
      return null; // this candidate does not exist; the next may
    }
    if (outside(real)) {
      throw new Error(`'${input}' resolves outside the repository root.`);
    }
    return statSync(real).isFile() ? real : null;
  };

  /**
   * The candidate folder's `index.md` when it holds one, else null. The same
   * existence, root, and symlink checks apply to the index file itself.
   */
  const asFolderIndex = (candidate: string): string | null =>
    asFile(path.join(candidate, "index.md"));

  /**
   * The homes where a document may be a folder's `index.md`. Only proposals
   * and plans have the folder form; the other homes keep their flat shape.
   */
  const folderHomeKeys = ["proposals", "plans"] as const;
  const folderIndexInHomes = (candidate: string): string | null => {
    for (const key of folderHomeKeys) {
      let home: string;
      try {
        home = realpathSync(project.paths[key]);
      } catch {
        continue; // the home does not exist; nothing inside it can resolve
      }
      const rel = path.relative(home, candidate);
      if (rel.startsWith("..") || path.isAbsolute(rel)) continue;
      const index = asFolderIndex(candidate);
      if (index !== null) return index;
    }
    return null;
  };

  const direct = path.resolve(project.root, input);
  const directRel = path.relative(project.root, direct);
  if (directRel.startsWith("..") || path.isAbsolute(directRel)) {
    throw new Error(`'${input}' resolves outside the repository root.`);
  }

  // A repo-relative path that exists is the document, unambiguously. A
  // repo-relative folder path inside the proposals or plans home resolves to
  // the `index.md` inside it, so a folder document is readable by its folder.
  const directReal = asFile(direct);
  if (directReal !== null) return [directReal];
  const directFolder = folderIndexInHomes(direct);
  if (directFolder !== null) return [directFolder];

  // Bare names resolve in the shared homes first, and the notes home is a
  // fallback only: a note that happens to share a name with a shared
  // document never makes that document ambiguous, because notes appear only
  // when asked for.
  const shared: string[] = [];
  for (const key of SHARED_PATH_KEYS) {
    const home = path.resolve(project.paths[key], input);
    const real = asFile(home);
    if (real !== null && !shared.includes(real)) shared.push(real);
    if (key === "proposals" || key === "plans") {
      const folder = asFolderIndex(home);
      if (folder !== null && !shared.includes(folder)) shared.push(folder);
    }
  }
  if (shared.length > 0) return shared;

  const note = asFile(path.resolve(project.paths.notes, input));
  if (note === null) {
    throw new Error(`Document not found: ${input}`);
  }
  return [note];
}

/**
 * The document's type from the home that contains it, or null outside every
 * home. A navigation index never takes its home's type: it is navigation, not
 * canon, so it is untyped exactly as discovery skips it from catalogs.
 */
function typeOf(project: Project, file: string): DocType | null {
  let best: { type: DocType; length: number } | null = null;
  for (const key of PATH_KEYS) {
    let home: string;
    try {
      home = realpathSync(project.paths[key]);
    } catch {
      continue;
    }
    const rel = path.relative(home, file);
    if (rel.startsWith("..") || path.isAbsolute(rel)) continue;
    if (
      (key === "design" || key === "overviews") &&
      path.basename(file) === "index.md"
    ) {
      continue;
    }
    // The overviews home nests inside the design home, so the longest
    // containing prefix wins.
    if (best === null || home.length > best.length) {
      best = { type: HOME_TYPES[key], length: home.length };
    }
  }
  return best?.type ?? null;
}

/** The authority label a document gets from its home and frontmatter status. */
function authorityOfDoc(project: Project, file: string, text: string): string | null {
  const type = typeOf(project, file);
  if (type === null) return null;
  const { data } = parseFrontmatter(text);
  const status =
    typeof data.status === "string" && data.status.trim().length > 0
      ? data.status.trim()
      : null;
  return authorityOf({ type, status });
}

function sliceLines(text: string, lines: DocLine[], a: number, b: number): string {
  return text.slice(lines[a - 1].start, lines[b - 1].end);
}

function printSelection(
  ctx: CommandContext,
  docPath: string,
  authority: string | null,
  range: [number, number],
  content: string,
): number {
  if (ctx.json) {
    printJson(
      jsonEnvelope("read", { path: docPath, authority, range, text: content }),
    );
    return 0;
  }
  printText(`${docPath} · ${authority ?? "untyped"} · lines ${range[0]}-${range[1]}`);
  process.stdout.write(content);
  if (!content.endsWith("\n")) process.stdout.write("\n");
  return 0;
}

/** Collapse internal whitespace so one heading stays one table row. */
function squashWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function printOutline(
  ctx: CommandContext,
  docPath: string,
  authority: string | null,
  headings: Heading[],
): number {
  if (ctx.json) {
    printJson(
      jsonEnvelope("read outline", {
        path: docPath,
        authority,
        headings: headings.map((h) => ({
          level: h.level,
          title: h.title,
          start: h.start,
          end: h.end,
          bytes: h.bytes,
        })),
      }),
    );
    return 0;
  }
  printText(`${docPath} · ${authority ?? "untyped"}`);
  if (headings.length > 0) {
    printText("| Lines | Bytes | Heading |");
    printText("| --- | --- | --- |");
    for (const h of headings) {
      // The heading level stays visible as its `#`s inside the cell; a `|` in
      // the title is escaped so document text cannot add a column, and the
      // title is squashed so one heading stays one row.
      const title = squashWhitespace(h.title).replace(/\|/g, "\\|");
      printText(`| ${h.start}-${h.end} | ${formatBytes(h.bytes)} | ${"#".repeat(h.level)} ${title} |`);
    }
  }
  return 0;
}

function run(ctx: CommandContext): number {
  let values: { section?: string; lines?: string };
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({
      args: ctx.args,
      options: {
        section: { type: "string" },
        lines: { type: "string" },
      },
      allowPositionals: true,
    }));
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }

  // `outline` is a subcommand only when a second positional follows, so a
  // file literally named `outline` is read on its own, or as `./outline`.
  const isOutline = positionals[0] === "outline" && positionals.length >= 2;

  let document: string;
  if (isOutline) {
    if (values.section !== undefined || values.lines !== undefined) {
      return usageError("--section and --lines do not combine with `read outline`.");
    }
    if (positionals.length > 2) {
      return usageError(`Unexpected argument: ${positionals[2]}`);
    }
    document = positionals[1];
  } else {
    if (positionals.length === 0) {
      return usageError("Missing document.");
    }
    if (positionals.length > 1) {
      return usageError(`Unexpected argument: ${positionals[1]}`);
    }
    if (values.section !== undefined && values.lines !== undefined) {
      return usageError("--section and --lines are mutually exclusive.");
    }
    document = positionals[0];
  }

  const project = loadProject(findRoot(process.cwd()));
  let files: string[];
  try {
    files = resolveDocuments(project, document);
  } catch (error) {
    return runtimeError(error instanceof Error ? error.message : String(error));
  }
  if (files.length > 1) {
    const root = realpathSync(project.root);
    process.stderr.write(
      [
        `The name '${document}' matches ${files.length} documents:`,
        ...files.map((file) => `  ${repoRelative(root, file)}`),
        "",
      ].join("\n"),
    );
    return 1;
  }
  const file = files[0];

  const text = readFileSync(file, "utf8");
  const { headings, lines } = outline(text);
  const docPath = repoRelative(realpathSync(project.root), file);
  const authority = authorityOfDoc(project, file, text);

  if (isOutline) {
    return printOutline(ctx, docPath, authority, headings);
  }

  if (values.section !== undefined) {
    const query = values.section;
    const matches = headings.filter(
      (h) => h.title.toLowerCase() === query.toLowerCase(),
    );
    if (matches.length === 0) {
      return runtimeError(`No heading matches '${query}'.`);
    }
    if (matches.length > 1) {
      process.stderr.write(
        [
          `The heading '${query}' matches ${matches.length} headings:`,
          ...matches.map((h) => `  line ${h.start}: ${"#".repeat(h.level)} ${h.title}`),
          "",
        ].join("\n"),
      );
      return 1;
    }
    const heading = matches[0];
    return printSelection(ctx, docPath, authority, [heading.start, heading.end], sliceLines(text, lines, heading.start, heading.end));
  }

  if (values.lines !== undefined) {
    const spec = values.lines;
    const match = /^(\d+)-(\d+)$/.exec(spec);
    if (match === null) {
      return usageError(`Invalid --lines '${spec}': expected <a>-<b> with whole numbers.`);
    }
    const a = Number(match[1]);
    const b = Number(match[2]);
    // An empty document is readable as one empty line, so the range a whole
    // read prints stays usable as a later --lines selection.
    if (a < 1 || a > b || b > Math.max(lines.length, 1)) {
      return usageError(
        `--lines ${a}-${b} is out of range: ${
          lines.length === 0 ? "the document is empty" : `the document has ${lines.length} lines`
        }.`,
      );
    }
    const content = lines.length === 0 ? "" : sliceLines(text, lines, a, b);
    return printSelection(ctx, docPath, authority, [a, b], content);
  }

  // The whole file, again as one empty line when the document is empty.
  return printSelection(
    ctx,
    docPath,
    authority,
    [1, Math.max(lines.length, 1)],
    text,
  );
}

export const readCommand: Command = {
  summary: "read a whole document, one section, or a line range",
  usage: USAGE,
  options: [
    {
      name: "section",
      value: "<heading>",
      description: "Print the section under one heading, instead of the whole document.",
    },
    {
      name: "lines",
      value: "<a-b>",
      description: "Print the inclusive line range, instead of the whole document.",
    },
  ],
  run,
};
