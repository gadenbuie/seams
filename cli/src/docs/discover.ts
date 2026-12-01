/**
 * Document discovery: walk the configured documentation homes and read each
 * document's metadata from its frontmatter.
 *
 * Discovery reads frontmatter fields only. It never reads body text beyond the
 * first H1 used as a title fallback, and it never consults hand-maintained
 * index entries, so the catalog cannot inherit descriptions or titles from a
 * stale index.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { PathKey, Project } from "../config.ts";
import { parseFrontmatter } from "./frontmatter.ts";

/** A document's type, named by the home it lives in. */
export type DocType = "canon" | "overview" | "proposal" | "plan" | "note";

/** The display order of document types in catalogs. */
export const TYPE_ORDER: readonly DocType[] = ["canon", "overview", "proposal", "plan", "note"];

/** The metadata of one discovered document. */
export interface DocumentMeta {
  /** Repo-relative path with forward slashes. */
  path: string;
  type: DocType;
  title: string;
  /** Frontmatter description, or null when the document has none. */
  description: string | null;
  bytes: number;
  /** Present for proposals and plans only. */
  status?: string | null;
  /** Present for proposals and plans only. */
  created?: string | null;
  /**
   * Present for a home's own index.md when discovery was asked to include
   * the indexes it would otherwise skip. The index is a navigation page,
   * not a document of the home's type.
   */
  index?: boolean;
  authority: string;
  problems: string[];
}

export interface DiscoveryResult {
  documents: DocumentMeta[];
  warnings: string[];
}

export interface DiscoveryOptions {
  /**
   * Also read the index.md of each home that skips it (canon and overviews).
   * The indexes of the other homes are ordinary documents and are read
   * either way. Index documents keep their home's type and carry `index`;
   * the canon home's index gets the `navigation` authority, because canon is
   * the one home whose index is not a document of the home's kind.
   */
  includeIndexes?: boolean;
}

/** A home to walk: its config key, the document type it holds, and its mode. */
interface Home {
  /** The label used in warnings and text output, matching `--type` values. */
  label: string;
  /** The manifest or conventional path key this home reads. */
  pathKey: PathKey;
  type: DocType;
  /** Overviews and notes nest in subfolders; the other homes list their top level only. */
  recursive: boolean;
  /** Navigation indexes are never documents of their home's type. */
  skipIndex: boolean;
  /** An optional home contributes no documents and no warning when it is missing. */
  optional?: boolean;
  /**
   * The home also accepts the folder form: a direct child folder holding an
   * `index.md` is a document of the home. Only proposals and plans use it.
   */
  folderIndexes?: boolean;
}

const HOMES: readonly Home[] = [
  { label: "canon", pathKey: "design", type: "canon", recursive: false, skipIndex: true },
  { label: "overviews", pathKey: "overviews", type: "overview", recursive: true, skipIndex: true },
  {
    label: "proposals",
    pathKey: "proposals",
    type: "proposal",
    recursive: false,
    skipIndex: false,
    folderIndexes: true,
  },
  {
    label: "plans",
    pathKey: "plans",
    type: "plan",
    recursive: false,
    skipIndex: false,
    folderIndexes: true,
  },
  { label: "notes", pathKey: "notes", type: "note", recursive: true, skipIndex: false, optional: true },
];

/**
 * The authority label a document's type and status give it. Every retrieval
 * command carries this label, so a draft proposal never reads as accepted and
 * an overview never reads as canon.
 */
export function authorityOf(doc: {
  type: DocType;
  status?: string | null;
}): string {
  switch (doc.type) {
    case "canon":
      return "canon";
    case "overview":
      return "memory (verify against code)";
    case "proposal": {
      if (doc.status === "accepted") return "accepted proposal";
      const prefix = doc.status === null || doc.status === undefined ? "" : `${doc.status} `;
      return `${prefix}proposal (not authorization)`;
    }
    case "plan": {
      const prefix = doc.status === null || doc.status === undefined ? "" : `${doc.status} `;
      return `${prefix}plan`;
    }
    case "note":
      return "note (not authorization)";
  }
}

function isMarkdown(name: string): boolean {
  return name.endsWith(".md");
}

/** One Markdown document directly inside a home that lists its top level. */
export interface TopLevelMarkdownEntry {
  /** The document's path: the file itself, or the folder's `index.md`. */
  file: string;
  /** The folder's path when the document is a folder's `index.md`. */
  folder?: string;
}

/**
 * The Markdown documents directly inside `dir`: each top-level Markdown file,
 * and when `folderIndexes` is true, each direct child folder that contains an
 * `index.md` contributes that `index.md` as the document. Subfolders are never
 * walked, so a folder's supporting files are never documents, and a folder
 * without an `index.md` is not a document and produces no warning. Entries are
 * in stable document-path order.
 */
export function topLevelMarkdownEntries(
  dir: string,
  options: { folderIndexes?: boolean } = {},
): TopLevelMarkdownEntry[] {
  const entries: TopLevelMarkdownEntry[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && isMarkdown(entry.name)) {
      entries.push({ file: path.join(dir, entry.name) });
    } else if (options.folderIndexes === true && entry.isDirectory()) {
      const index = path.join(dir, entry.name, "index.md");
      try {
        if (statSync(index).isFile()) {
          entries.push({ file: index, folder: path.join(dir, entry.name) });
        }
      } catch {
        // No index.md here: the folder is not a document and stays silent.
      }
    }
  }
  return entries.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0));
}

/** Markdown files directly inside `dir`, in stable name order. */
export function topLevelMarkdownFiles(dir: string): string[] {
  return topLevelMarkdownEntries(dir).map((entry) => entry.file);
}

/** Markdown files inside `dir` and its subfolders, depth first. */
export function walkMarkdownFiles(dir: string): string[] {
  const files: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const entry of entries) {
    if (entry.isDirectory()) {
      files.push(...walkMarkdownFiles(path.join(dir, entry.name)));
    } else if (entry.isFile() && isMarkdown(entry.name)) {
      files.push(path.join(dir, entry.name));
    }
  }
  return files;
}

/** The document body's first ATX H1 outside a fenced code block, or null. */
function firstHeading(lines: string[], bodyStartLine: number): string | null {
  let fenced = false;
  for (let i = bodyStartLine - 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const match = /^#\s+(.*\S)\s*$/.exec(line);
    if (match) return match[1].trim();
  }
  return null;
}

/**
 * Read one frontmatter string field. Returns null when absent or empty, and
 * reports a problem when the field is present but not a string.
 */
function stringField(
  data: Record<string, unknown>,
  key: string,
  problems: string[],
): string | null {
  const value = data[key];
  if (value === undefined) return null;
  if (typeof value !== "string") {
    problems.push(`'${key}' is not a string`);
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readDocument(project: Project, file: string, type: DocType): DocumentMeta {
  const text = readFileSync(file, "utf8");
  const { data, bodyStartLine, problems } = parseFrontmatter(text);

  // A note's metadata is optional in full: a plain note with no frontmatter
  // is the note's normal state, not a gap to report. A frontmatter block that
  // is present but malformed stays a problem, like any other broken metadata.
  if (type === "note") {
    const plain = problems.indexOf("missing frontmatter");
    if (plain !== -1) problems.splice(plain, 1);
  }

  let title = stringField(data, "title", problems);
  if (title === null) {
    // When frontmatter parsing already reported a problem, that problem says
    // it; a separate "missing title" would only point at the wrong fix.
    // Title is the first field read, so `problems` here is parse-only.
    // Notes need no title: the first H1 or the file name is the note's title,
    // not a fallback that reports a gap.
    if (type !== "note") {
      if (data.title === undefined && problems.length === 0) {
        problems.push("missing title");
      } else if (typeof data.title === "string") {
        problems.push("missing title: 'title' is empty");
      }
    }
    const lines = text.split(/\r?\n/);
    title = firstHeading(lines, bodyStartLine) ?? path.basename(file, ".md");
  }

  const doc: DocumentMeta = {
    path: path.relative(project.root, file).split(path.sep).join("/"),
    type,
    title,
    description: stringField(data, "description", problems),
    bytes: statSync(file).size,
    authority: "",
    problems,
  };

  if (type === "proposal" || type === "plan") {
    doc.status = stringField(data, "status", problems);
    doc.created = stringField(data, "created", problems);
  }

  doc.authority = authorityOf(doc);
  return doc;
}

function repoRelative(project: Project, dir: string): string {
  return path.relative(project.root, dir).split(path.sep).join("/");
}

/**
 * Walk a project's documentation homes and collect each document's metadata.
 *
 * A home folder that does not exist contributes no documents and one warning,
 * except the optional notes home, which stays silent: notes are local and may
 * not exist. A home the manifest disables stays silent for the same reason in
 * stronger form: the manifest says the project does not use it. Canon,
 * proposals, and plans list the top level of their home;
 * proposals and plans also accept a folder document: a direct child folder
 * holding an `index.md` contributes that `index.md` as the document.
 * overviews and notes nest.
 */
export function discoverDocuments(
  project: Project,
  options: DiscoveryOptions = {},
): DiscoveryResult {
  const documents: DocumentMeta[] = [];
  const warnings: string[] = [];

  for (const home of HOMES) {
    // A home the manifest disables contributes no documents and no warning:
    // its absence is deliberate, recorded in the manifest itself.
    if (project.disabled.has(home.pathKey)) continue;
    const dir = project.paths[home.pathKey];
    let stats: ReturnType<typeof statSync>;
    try {
      stats = statSync(dir);
    } catch {
      if (home.optional !== true) {
        warnings.push(`${home.label} home not found: ${repoRelative(project, dir)}`);
      }
      continue;
    }
    if (!stats.isDirectory()) {
      if (home.optional !== true) {
        warnings.push(`${home.label} home is not a directory: ${repoRelative(project, dir)}`);
      }
      continue;
    }

    const entries = home.recursive
      ? walkMarkdownFiles(dir).map((file) => ({ file }))
      : topLevelMarkdownEntries(dir, { folderIndexes: home.folderIndexes === true });
    for (const entry of entries) {
      const file = entry.file;
      if (home.skipIndex && path.basename(file) === "index.md") {
        if (options.includeIndexes === true) {
          const doc = readDocument(project, file, home.type);
          doc.index = true;
          if (home.type === "canon") doc.authority = "navigation";
          documents.push(doc);
        }
        continue;
      }
      documents.push(readDocument(project, file, home.type));
    }
  }

  documents.sort((a, b) => {
    const byType =
      TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type);
    return byType !== 0 ? byType : a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
  });

  return { documents, warnings };
}
