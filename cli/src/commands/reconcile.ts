/**
 * `seams reconcile --since`: collect the evidence an agent needs to start a
 * reconciliation, bounded and without judging anything.
 *
 * The command records the current and requested starting revisions, lists the
 * changed files since the starting revision (committed and uncommitted
 * separately), runs the same reference lookup `impact` uses over those files,
 * reports broken links and index coverage problems from the `seams check`
 * units, and lists proposal and plan candidates for review. It returns a
 * bounded summary plus a JSON manifest with exact paths, line numbers, and
 * commands for deeper inspection.
 *
 * Without `--since`, the evidence starts from the manifest's
 * `reconcile.lastReconciledRevision` when one is recorded.
 *
 * Collecting evidence never writes or advances `reconcile.lastReconciledRevision`,
 * never edits a document, and writes no file unless `--manifest-out` is
 * given. It does not interpret drift: the closing line points to the
 * `seams-review` skill for those judgments.
 *
 * `seams reconcile record <revision>` is the one write: it records how far a
 * review of the records reached, as `reconcile.lastReconciledRevision`. It
 * refuses a revision that is not on the local default branch (the manifest's
 * `reconcile.defaultBranch`, or the local branch named by the default branch of
 * the remote in `reconcile.remote`, `origin` when unset) and one that does
 * not come after the revision already recorded.
 *
 * Text output is Markdown: a `##` heading per section, bullets for the
 * changed files and the findings, and the reference groups as `###`
 * headings with one bullet per document and second-level reference-line
 * bullets. JSON output is a stable manifest with exact paths and commands.
 */
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import path from "node:path";
import { indexCoverageCheck } from "../check/indexCoverage.ts";
import { linksCheck } from "../check/links.ts";
import type { Finding } from "../check/types.ts";
import { findRoot, loadProject, manifestPath, MANIFEST_REPO_PATH, type Project } from "../config.ts";
import { discoverDocuments } from "../docs/discover.ts";
import { GROUP_ORDER, groupOf } from "../docs/groups.ts";
import {
  findReferences,
  type DocumentReferences,
  type ReferenceLine,
} from "../docs/references.ts";
import {
  jsonEnvelope,
  markdownBullet,
  markdownHeading,
  printJson,
  printText,
  referenceGroupLines,
  squashWhitespace,
} from "../output.ts";
import type { Command, CommandContext } from "./index.ts";

const DEFAULT_LIMIT = 50;

const USAGE =
  "Usage: seams reconcile [--since <revision>] [--limit N] [--manifest-out <path>] | seams reconcile record <revision>";

const NOTE =
  "No state was changed: reconcile.lastReconciledRevision was not advanced and no document was edited.";

const SKILL_NOTE =
  "This command reports evidence only. Interpret drift and propose corrections with the seams-review skill.";

/** Terminal statuses per document type, from the status check's vocabularies. */
const TERMINAL_STATUSES: Record<"proposal" | "plan", readonly string[]> = {
  proposal: ["accepted", "rejected", "deferred", "withdrawn"],
  plan: ["done", "abandoned"],
};

interface ChangedFile {
  /** The status git reports: M, A, D, R100, or `?` for an untracked file. */
  status: string;
  /** Repo-relative path with forward slashes. */
  path: string;
  /** The old path of a committed rename or copy. */
  origPath?: string;
  command: string;
}

/** One referencing document, in the same shape `impact` reports. */
interface ReferenceEntry {
  path: string;
  authority: string;
  status: string | null;
  lines: ReferenceLine[];
  command: string;
}

interface ReferenceGroup {
  label: string;
  entries: ReferenceEntry[];
}

/** A finding with the deeper-inspection command the manifest promises. */
interface ManifestFinding extends Finding {
  command: string;
}

interface Candidate {
  path: string;
  authority: string;
  status: string | null;
  /** The mechanical reason this document is a candidate, never a verdict. */
  reason: string;
  /** The first referencing line, so a candidate stays bounded on its own. */
  lines: ReferenceLine[];
  /** Referencing lines past the first, reported instead of printed. */
  linesOmitted: number;
  command: string;
}

interface Section<T> {
  items: T[];
  omitted: number;
}

interface Manifest {
  since: { requested: string; resolved: string };
  head: string;
  limit: number;
  changedFiles: { committed: Section<ChangedFile>; uncommitted: Section<ChangedFile> };
  references: { groups: ReferenceGroup[]; shown: number; total: number; omitted: number };
  brokenLinks: Section<ManifestFinding>;
  indexCoverage: Section<ManifestFinding>;
  candidates: Section<Candidate>;
  warnings: string[];
  note: string;
}

function usageError(message: string): number {
  process.stderr.write(`${message}\n${USAGE}\n`);
  return 2;
}

/**
 * Parse a whole number of at least 1, or null when the value is not one.
 * An absent value takes the default.
 */
function positiveInt(value: string | undefined, fallback: number): number | null {
  if (value === undefined) return fallback;
  if (!/^\d+$/.test(value) || Number(value) < 1) return null;
  return Number(value);
}

function git(project: Project, args: string[]): SpawnSyncReturns<string> {
  return spawnSync("git", args, { cwd: project.root, encoding: "utf8" });
}

/** Resolve a revision spec to a full commit id, or an error message when git cannot. */
function resolveRevision(
  project: Project,
  spec: string,
): { resolved?: string; error?: string } {
  const result = git(project, ["rev-parse", "--verify", `${spec}^{commit}`]);
  const stderr = (result.stderr ?? "").trim();
  if (result.error || result.status !== 0) {
    if (/not a git repository|no such (file or )?directory|cannot change to/i.test(stderr)) {
      return { error: `Not inside a git repository: ${project.root}` };
    }
    return { error: `Unknown revision: ${spec}` };
  }
  return { resolved: (result.stdout ?? "").trim() };
}

/** Split NUL-separated git output into non-empty tokens. */
function splitNul(output: string): string[] {
  return output.split("\0").filter((entry) => entry.length > 0);
}

/**
 * Parse `-z` `--name-status` output. Each record holds a status token, one
 * path, and, for renames and copies (R*, C*), a second path first: git emits
 * `status, old path, new path` in that order.
 */
function parseNameStatus(output: string): { status: string; path: string; origPath?: string }[] {
  const tokens = splitNul(output);
  const files: { status: string; path: string; origPath?: string }[] = [];
  let at = 0;
  while (at < tokens.length) {
    const status = tokens[at];
    at++;
    if (/^[RC]/.test(status)) {
      const origPath = tokens[at];
      const path = tokens[at + 1];
      at += 2;
      files.push({ status, path, origPath });
    } else {
      const path = tokens[at];
      at++;
      files.push({ status, path });
    }
  }
  return files;
}

/**
 * The changed files since `since`, split into committed and uncommitted
 * changes. Committed changes come from `git diff --name-status <since>..HEAD`,
 * keeping git's rename and copy statuses. Uncommitted changes are the working
 * tree's changes against HEAD with `--no-renames` (a rename appears by its
 * old and new names) plus untracked files, all labelled separately.
 * `--relative` keeps paths relative to the project root when it sits below
 * the git root, and leaves out changes elsewhere in the repository.
 */
function changedFiles(
  project: Project,
  since: string,
): { committed: ChangedFile[]; uncommitted: ChangedFile[]; error?: string } {
  const command = (file: { status: string; path: string; origPath?: string }): ChangedFile => ({
    ...file,
    command: `seams impact ${file.path}`,
  });

  const committed = git(project, ["diff", "--name-status", "-z", "--relative", `${since}..HEAD`]);
  const committedStderr = (committed.stderr ?? "").trim();
  if (committed.error || committed.status !== 0) {
    return { error: `git diff failed${committedStderr.length > 0 ? `: ${committedStderr}` : ""}`, committed: [], uncommitted: [] };
  }

  const uncommittedDiff = git(project, [
    "diff",
    "--name-status",
    "-z",
    "--relative",
    "--no-renames",
    "HEAD",
  ]);
  if (uncommittedDiff.error || uncommittedDiff.status !== 0) {
    const diffStderr = (uncommittedDiff.stderr ?? "").trim();
    return {
      error: `git diff failed${diffStderr.length > 0 ? `: ${diffStderr}` : ""}`,
      committed: [],
      uncommitted: [],
    };
  }
  const untracked = git(project, ["ls-files", "--others", "--exclude-standard", "-z"]);
  if (untracked.error || untracked.status !== 0) {
    const lsStderr = (untracked.stderr ?? "").trim();
    return {
      error: `git ls-files failed${lsStderr.length > 0 ? `: ${lsStderr}` : ""}`,
      committed: [],
      uncommitted: [],
    };
  }

  return {
    committed: parseNameStatus(committed.stdout ?? "").map(command),
    uncommitted: [
      ...parseNameStatus(uncommittedDiff.stdout ?? "").map(command),
      ...splitNul(untracked.stdout ?? "").map(
        (file): ChangedFile => ({ status: "?", path: file, command: `seams impact ${file}` }),
      ),
    ],
  };
}

/** Bucket the documents into authority groups, keeping discovery order. */
function groupDocuments(documents: DocumentReferences[]): Map<string, ReferenceEntry[]> {
  const buckets = new Map<string, ReferenceEntry[]>();
  for (const doc of documents) {
    const label = groupOf(doc);
    const entries = buckets.get(label) ?? [];
    entries.push({
      path: doc.path,
      authority: doc.authority,
      status: doc.status,
      lines: doc.lines,
      command: `seams read ${doc.path} --lines ${doc.lines[0].line}-${doc.lines[0].line}`,
    });
    buckets.set(label, entries);
  }
  return buckets;
}

/**
 * Apply the reference limit to the grouped entries, walking the groups in
 * report order and the lines in line order, the same bounding as `impact`:
 * an entry stays visible with the references that fit, and everything past
 * the limit is counted as omitted.
 */
function applyLimit(
  buckets: Map<string, ReferenceEntry[]>,
  limit: number,
): { groups: ReferenceGroup[]; shown: number; total: number } {
  let total = 0;
  for (const entries of buckets.values()) {
    for (const entry of entries) total += entry.lines.length;
  }

  let shown = 0;
  const groups: ReferenceGroup[] = [];
  for (const label of GROUP_ORDER) {
    const entries = buckets.get(label);
    if (entries === undefined) continue;
    const kept: ReferenceEntry[] = [];
    for (const entry of entries) {
      const lines: ReferenceLine[] = [];
      for (const line of entry.lines) {
        if (shown >= limit) break;
        lines.push(line);
        shown++;
      }
      if (lines.length > 0) kept.push({ ...entry, lines });
      if (shown >= limit) break;
    }
    if (kept.length > 0) groups.push({ label, entries: kept });
    if (shown >= limit) break;
  }
  return { groups, shown, total };
}

/** Keep the first `limit` items and count the rest, for a bounded section. */
function bound<T>(items: T[], limit: number): Section<T> {
  return { items: items.slice(0, limit), omitted: Math.max(0, items.length - limit) };
}

/** Findings order for the two check sections: by file, then line, then message. */
function compareFindings(a: Finding, b: Finding): number {
  if (a.path !== b.path) return a.path < b.path ? -1 : 1;
  const lineA = a.line ?? Number.MAX_SAFE_INTEGER;
  const lineB = b.line ?? Number.MAX_SAFE_INTEGER;
  if (lineA !== lineB) return lineA - lineB;
  return a.message < b.message ? -1 : a.message > b.message ? 1 : 0;
}

/** Attach the deeper-inspection command a manifest finding carries. */
function manifestFinding(finding: Finding): ManifestFinding {
  const command =
    finding.line === undefined
      ? `seams read ${finding.path}`
      : `seams read ${finding.path} --lines ${finding.line}-${finding.line}`;
  return { ...finding, command };
}

/**
 * The proposal and plan candidates for review, among the documents that name
 * changed files:
 *
 * - Proposals and plans whose status is not terminal: work happened that
 *   touches what they name, and their status may lag behind it.
 * - Accepted proposals with no matching canon change: the proposal names
 *   changed files, but no canon document it also names changed, so the
 *   durable parts may not have reached canon.
 *
 * Both are candidate lists only; the command never says a document is stale.
 */
function candidatesFor(
  project: Project,
  documents: DocumentReferences[],
  changedPaths: string[],
): Candidate[] {
  const canonDocs = new Set(
    discoverDocuments(project).documents.filter((doc) => doc.type === "canon").map((doc) => doc.path),
  );
  const changedCanon = changedPaths.filter((changed) => canonDocs.has(changed));

  // Accepted proposals matched by a canon change: those that name one of the
  // changed canon files. Only the unmatched ones stay candidates.
  let matchedByCanonChange = new Set<string>();
  if (changedCanon.length > 0) {
    matchedByCanonChange = new Set(findReferences(project, changedCanon).documents.map((doc) => doc.path));
  }

  const candidates: Candidate[] = [];
  for (const doc of documents) {
    if (doc.type !== "proposal" && doc.type !== "plan") continue;
    const status = doc.status ?? "";
    let reason: string;
    if (doc.type === "plan") {
      // A plan with a terminal status (done, abandoned) is not a candidate.
      if (TERMINAL_STATUSES.plan.includes(status)) continue;
      reason = `plan status '${status || "missing"}' is not terminal and it names changed files`;
    } else if (status === "accepted") {
      // An accepted proposal with a matching canon change is not a candidate.
      if (matchedByCanonChange.has(doc.path)) continue;
      reason = "accepted proposal names changed files, but no canon document it names changed";
    } else {
      // Rejected, deferred, and withdrawn proposals are terminal.
      if (TERMINAL_STATUSES.proposal.includes(status)) continue;
      reason = `proposal status '${status || "missing"}' is not terminal and it names changed files`;
    }
    candidates.push({
      path: doc.path,
      authority: doc.authority,
      status: doc.status,
      reason,
      // One line keeps each candidate bounded; the omitted count and the
      // read command point at the rest, and the References section holds the
      // bounded detail.
      lines: doc.lines.slice(0, 1),
      linesOmitted: doc.lines.length - 1,
      command: `seams read ${doc.path}`,
    });
  }
  return candidates;
}

/** Resolve a revision spec to a full commit id, or undefined when git cannot. */
function commitOf(project: Project, spec: string): string | undefined {
  const result = git(project, ["rev-parse", "--verify", "--quiet", `${spec}^{commit}`]);
  if (result.error || result.status !== 0) return undefined;
  const id = (result.stdout ?? "").trim();
  return id.length > 0 ? id : undefined;
}

/** Why the recorded revision cannot be found, and what to do about it. */
function missingRecordedRevision(project: Project, recorded: string): string {
  const shallow = git(project, ["rev-parse", "--is-shallow-repository"]);
  if (!shallow.error && shallow.status === 0 && (shallow.stdout ?? "").trim() === "true") {
    return (
      `The recorded revision ${recorded} is not in this clone, which is shallow. ` +
      "Fetch more history, e.g., with 'git fetch --unshallow', and run the command again."
    );
  }
  return (
    `The recorded revision ${recorded} is not in this repository, so its history may have been rewritten. ` +
    `Correct reconcile.lastReconciledRevision in ${MANIFEST_REPO_PATH} by hand.`
  );
}

/** Whether `ancestor` is `descendant` or comes before it, or an error message when git cannot tell. */
function isAncestor(
  project: Project,
  ancestor: string,
  descendant: string,
): { yes?: boolean; error?: string } {
  const result = git(project, ["merge-base", "--is-ancestor", ancestor, descendant]);
  if (!result.error && result.status === 0) return { yes: true };
  if (!result.error && result.status === 1) return { yes: false };
  const stderr = (result.stderr ?? "").trim();
  return { error: `git merge-base failed${stderr.length > 0 ? `: ${stderr}` : ""}` };
}

/**
 * The local branch a recorded revision must be on: the manifest's
 * `reconcile.defaultBranch`, or the local branch named by the default branch of
 * the remote in `reconcile.remote` (`origin` when unset).
 */
function defaultBranch(project: Project): { branch?: string; error?: string } {
  const configured = project.manifest?.reconcile?.defaultBranch;
  if (typeof configured === "string") return { branch: configured };
  const remote = project.manifest?.reconcile?.remote ?? "origin";
  const result = git(project, ["symbolic-ref", "--quiet", "--short", `refs/remotes/${remote}/HEAD`]);
  const remoteBranch = (result.stdout ?? "").trim();
  if (!result.error && result.status === 0 && remoteBranch.startsWith(`${remote}/`)) {
    return { branch: remoteBranch.slice(remote.length + 1) };
  }
  return {
    error:
      `Cannot tell the default branch: the remote '${remote}' has no default branch. ` +
      `Set reconcile.defaultBranch or reconcile.remote in ${MANIFEST_REPO_PATH}, or run 'git remote set-head ${remote} --auto'.`,
  };
}

/** `seams reconcile record <revision>`: record how far a review of the records reached. */
function runRecord(ctx: CommandContext, args: string[]): number {
  let positionals: string[];
  try {
    ({ positionals } = parseArgs({ args, options: {}, allowPositionals: true }));
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }
  if (positionals.length !== 1) {
    return usageError("Give exactly one revision to record.");
  }
  const requested = positionals[0];

  const project = loadProject(findRoot(process.cwd()));
  if (project.manifest === undefined) {
    process.stderr.write(
      `No manifest at ${MANIFEST_REPO_PATH}, so there is nowhere to record the revision.\n`,
    );
    return 1;
  }

  const head = resolveRevision(project, "HEAD");
  if (head.error !== undefined) {
    process.stderr.write(`${head.error}\n`);
    return 1;
  }
  const revision = commitOf(project, requested);
  if (revision === undefined) {
    process.stderr.write(`Unknown revision: ${requested}\n`);
    return 1;
  }

  const target = defaultBranch(project);
  if (target.error !== undefined) {
    process.stderr.write(`${target.error}\n`);
    return 1;
  }
  const defaultCommit = commitOf(project, `refs/heads/${target.branch!}`);
  if (defaultCommit === undefined) {
    process.stderr.write(
      `There is no local branch ${target.branch}; check it out, or set reconcile.defaultBranch in ${MANIFEST_REPO_PATH}.\n`,
    );
    return 1;
  }
  const onDefault = isAncestor(project, revision, defaultCommit);
  if (onDefault.error !== undefined) {
    process.stderr.write(`${onDefault.error}\n`);
    return 1;
  }
  if (!onDefault.yes) {
    process.stderr.write(
      `Revision ${requested} (${revision}) is not on the default branch ${target.branch}; nothing was recorded.\n`,
    );
    return 1;
  }

  const recorded = project.manifest.reconcile?.lastReconciledRevision;
  const previous = typeof recorded === "string" ? recorded : null;
  if (previous !== null) {
    const previousCommit = commitOf(project, previous);
    if (previousCommit === undefined) {
      process.stderr.write(`${missingRecordedRevision(project, previous)}\n`);
      return 1;
    }
    const kept = isAncestor(project, previousCommit, defaultCommit);
    if (kept.error !== undefined) {
      process.stderr.write(`${kept.error}\n`);
      return 1;
    }
    if (!kept.yes) {
      process.stderr.write(
        `The recorded revision ${previous} is no longer in the history of ${target.branch}, so the branch may have been rewritten. ` +
          `Correct reconcile.lastReconciledRevision in ${MANIFEST_REPO_PATH} by hand; nothing was recorded.\n`,
      );
      return 1;
    }
    const after = isAncestor(project, previousCommit, revision);
    if (after.error !== undefined) {
      process.stderr.write(`${after.error}\n`);
      return 1;
    }
    if (!after.yes) {
      process.stderr.write(
        `Revision ${requested} (${revision}) does not come after the recorded revision ${previous}; nothing was recorded.\n`,
      );
      return 1;
    }
  }

  const changed = previous !== revision;
  if (changed) {
    // Rewrite the manifest with only the recorded revision changed. The file
    // was already validated when the project loaded.
    const file = manifestPath(project.root);
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    const reconcile = (raw.reconcile ?? {}) as Record<string, unknown>;
    raw.reconcile = { ...reconcile, lastReconciledRevision: revision };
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
    printJson(
      jsonEnvelope("reconcile record", {
        requested,
        revision,
        previous,
        defaultBranch: target.branch,
        changed,
      }),
    );
    return 0;
  }
  printText(
    changed
      ? `Recorded ${revision} as reconcile.lastReconciledRevision in ${MANIFEST_REPO_PATH}.`
      : `${revision} is already the recorded revision; ${MANIFEST_REPO_PATH} was not changed.`,
  );
  return 0;
}

function run(ctx: CommandContext): number {
  if (ctx.args[0] === "record") return runRecord(ctx, ctx.args.slice(1));

  let values: { since?: string; limit?: string; "manifest-out"?: string };
  try {
    ({ values } = parseArgs({
      args: ctx.args,
      options: {
        since: { type: "string" },
        limit: { type: "string" },
        "manifest-out": { type: "string" },
      },
      allowPositionals: false,
    }));
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }

  const limit = positiveInt(values.limit, DEFAULT_LIMIT);
  if (limit === null) {
    return usageError(`--limit must be a whole number of at least 1, got '${values.limit}'.`);
  }

  const project = loadProject(findRoot(process.cwd()));

  // Without --since, start from the revision a review last recorded.
  const recorded = project.manifest?.reconcile?.lastReconciledRevision;
  const sinceSpec = values.since ?? (typeof recorded === "string" ? recorded : undefined);
  if (sinceSpec === undefined) {
    return usageError(
      "Missing --since. Give the revision to collect evidence from, or record one with 'seams reconcile record <revision>'.",
    );
  }

  const head = resolveRevision(project, "HEAD");
  if (head.error !== undefined) {
    process.stderr.write(`${head.error}\n`);
    return 1;
  }
  const since = resolveRevision(project, sinceSpec);
  if (since.error !== undefined) {
    const fromManifest = values.since === undefined;
    process.stderr.write(
      `${fromManifest ? missingRecordedRevision(project, sinceSpec) : since.error}\n`,
    );
    return 1;
  }

  const changes = changedFiles(project, sinceSpec);
  if (changes.error !== undefined) {
    process.stderr.write(`${changes.error}\n`);
    return 1;
  }

  // The reference lookup runs over every changed path, old and new names
  // alike (the old name of a rename is where stale references hide), the
  // same lookup `impact` performs.
  const targetPaths = [
    ...new Set(
      [...changes.committed, ...changes.uncommitted].flatMap((file) =>
        file.origPath === undefined ? [file.path] : [file.path, file.origPath],
      ),
    ),
  ];
  const references = findReferences(project, targetPaths);
  const warnings = [...new Set(references.warnings)];
  for (const warning of warnings) {
    process.stderr.write(`warning: ${warning}\n`);
  }

  const grouped = applyLimit(groupDocuments(references.documents), limit);

  const brokenLinksAll = linksCheck.run(project).sort(compareFindings);
  const indexCoverageAll = indexCoverageCheck.run(project).sort(compareFindings);
  const brokenLinks = bound(brokenLinksAll.map((finding) => manifestFinding(finding)), limit);
  const indexCoverage = bound(indexCoverageAll.map((finding) => manifestFinding(finding)), limit);

  const candidates = bound(
    candidatesFor(project, references.documents, targetPaths),
    limit,
  );

  const manifest: Manifest = {
    since: { requested: sinceSpec, resolved: since.resolved! },
    head: head.resolved!,
    limit,
    changedFiles: {
      committed: bound(changes.committed, limit),
      uncommitted: bound(changes.uncommitted, limit),
    },
    references: {
      groups: grouped.groups,
      shown: grouped.shown,
      total: grouped.total,
      omitted: grouped.total - grouped.shown,
    },
    brokenLinks,
    indexCoverage,
    candidates,
    warnings,
    note: `${NOTE} ${SKILL_NOTE}`,
  };

  // Exit 1 when the links or index-coverage evidence holds an error finding,
  // the same convention `seams check` follows. References and candidates are
  // evidence, not findings, and never change the exit code.
  const errors = [...brokenLinksAll, ...indexCoverageAll].some(
    (finding) => finding.severity === "error",
  );

  if (values["manifest-out"] !== undefined) {
    const out = path.resolve(process.cwd(), values["manifest-out"]);
    try {
      writeFileSync(out, JSON.stringify(jsonEnvelope("reconcile", { ...manifest }), null, 2) + "\n");
    } catch (error) {
      process.stderr.write(
        `Could not write the manifest to ${out}: ${error instanceof Error ? error.message : String(error)}\n`,
      );
      return 1;
    }
  }

  if (ctx.json) {
    printJson(jsonEnvelope("reconcile", { ...manifest }));
    return errors ? 1 : 0;
  }

  printText(`Reconcile evidence from ${manifest.since.requested} (${manifest.since.resolved}) to HEAD (${manifest.head}).`);

  // The section headings are fixed labels from the code. The summary line
  // above already states the revision range once, so the committed-changes
  // heading does not repeat the requested revision. An empty section is
  // dropped: its absence says what a `none` row would.
  let printedSection = false;
  const printSection = (heading: string, empty: boolean, body: () => void): void => {
    if (empty) return;
    if (printedSection) printText("");
    printedSection = true;
    printText(heading);
    body();
  };
  const changedEmpty = (section: { items: unknown[]; omitted: number }): boolean =>
    section.items.length === 0 && section.omitted === 0;
  printSection(
    markdownHeading("Committed changes"),
    changedEmpty(manifest.changedFiles.committed),
    () => printChangedFiles(manifest.changedFiles.committed),
  );
  printSection(
    markdownHeading("Uncommitted changes"),
    changedEmpty(manifest.changedFiles.uncommitted),
    () => printChangedFiles(manifest.changedFiles.uncommitted),
  );

  printSection(
    markdownHeading("References"),
    grouped.groups.length === 0,
    () => {
      let firstGroup = true;
      for (const group of grouped.groups) {
        // A blank line sets each group off from the one before it. The
        // groups sit under the References heading, so their own headings
        // nest one level deeper than impact's.
        if (!firstGroup) printText("");
        firstGroup = false;
        for (const line of referenceGroupLines(group.label, group.entries, 3)) {
          printText(line);
        }
      }
      if (grouped.total - grouped.shown > 0) {
        // The notice follows the list, so a blank line keeps it its own
        // paragraph instead of a lazy continuation of the last bullet.
        printText("");
        printText(`Showing ${grouped.shown} of ${grouped.total} references.`);
      }
    },
  );

  printSection(markdownHeading("Broken links"), changedEmpty(brokenLinks), () =>
    printFindings(brokenLinks),
  );
  printSection(markdownHeading("Index coverage"), changedEmpty(indexCoverage), () =>
    printFindings(indexCoverage),
  );

  printSection(
    markdownHeading("Candidates for review"),
    manifest.candidates.items.length === 0 && manifest.candidates.omitted === 0,
    () => {
      for (const candidate of manifest.candidates.items) {
        // Candidates are a flat list of proposals and plans whose statuses vary,
        // so every row keeps its authority label.
        printText(markdownBullet(`\`${candidate.path}\` — ${squashWhitespace(candidate.authority)}`));
        printText(`  ${markdownBullet(squashWhitespace(candidate.reason))}`);
        for (const line of candidate.lines) {
          printText(`  ${markdownBullet(`\`${line.line}\` — ${line.text}`)}`);
        }
        if (candidate.linesOmitted > 0) {
          printText(
            `  ${markdownBullet(
              `(${candidate.linesOmitted} more reference line${candidate.linesOmitted === 1 ? "" : "s"})`,
            )}`,
          );
        }
      }
      if (manifest.candidates.omitted > 0) {
        printText("");
        printText(`(${manifest.candidates.omitted} more omitted)`);
      }
    },
  );

  // The closing notices follow whatever sections printed, so a blank line
  // keeps them their own paragraphs instead of lazy continuations of the
  // line above them.
  if (printedSection) printText("");
  if (values["manifest-out"] !== undefined) {
    printText(`Manifest written to ${path.resolve(process.cwd(), values["manifest-out"])}.`);
  }
  printText(NOTE);
  printText(SKILL_NOTE);
  return errors ? 1 : 0;
}

/** One changed-file bullet: `M \`path\``, a rename as `R100 \`old\` -> \`new\``. */
function changedFileRow(file: ChangedFile): string {
  // The status letter is what git reports; the paths are backticked so a
  // path cannot break the bullet.
  return file.origPath !== undefined
    ? `${file.status} \`${file.origPath}\` -> \`${file.path}\``
    : `${file.status} \`${file.path}\``;
}

/** One section's changed files as bullets, or the plain none line. */
function printChangedFiles(section: Section<ChangedFile>): void {
  for (const file of section.items) {
    printText(markdownBullet(changedFileRow(file)));
  }
  if (section.omitted > 0) {
    // The notice follows the list, so a blank line keeps it its own
    // paragraph instead of a lazy continuation of the last bullet.
    printText("");
    printText(`(${section.omitted} more omitted)`);
  }
}

/** One finding as a flat bullet in find's row shape: `path` or `path:line`,
 *  then the severity and the message. */
function findingRow(finding: ManifestFinding): string {
  const at = finding.line === undefined ? finding.path : `${finding.path}:${finding.line}`;
  return `\`${at}\` — [${finding.severity}] ${squashWhitespace(finding.message)}`;
}

/** Print one bounded findings section as flat bullets, or the plain none line. */
function printFindings(section: Section<ManifestFinding>): void {
  for (const finding of section.items) {
    printText(markdownBullet(findingRow(finding)));
  }
  if (section.omitted > 0) {
    printText("");
    printText(`(${section.omitted} more omitted)`);
  }
}

export const reconcileCommand: Command = {
  summary: "collect bounded reconciliation evidence since a revision, or record how far a review of the records reached",
  usage: USAGE,
  options: [
    {
      name: "since",
      value: "<revision>",
      description: "The revision to collect evidence from, which may be a commit, a tag, or `HEAD`. Without it, the evidence starts from the manifest's recorded `reconcile.lastReconciledRevision`.",
    },
    {
      name: "limit",
      value: "<N>",
      description: "The most changed files to report.",
    },
    {
      name: "manifest-out",
      value: "<path>",
      description: "Write the JSON manifest to this path instead of printing only the summary.",
    },
  ],
  run,
};
