/**
 * Output helpers shared by every command.
 *
 * JSON output (`--json`) is an object
 * `{ "schemaVersion": 1, "command": "<name>", ...payload }`.
 */
export interface JsonEnvelope {
  schemaVersion: 1;
  command: string;
  [key: string]: unknown;
}

export function jsonEnvelope(
  command: string,
  payload: Record<string, unknown> = {},
): JsonEnvelope {
  return { schemaVersion: 1, command, ...payload };
}

/** Write pretty JSON followed by a newline to stdout. */
export function printJson(value: unknown): void {
  process.stdout.write(JSON.stringify(value, null, 2) + "\n");
}

/** Write text followed by a newline to stdout. */
export function printText(text: string): void {
  process.stdout.write(text + "\n");
}

// --- Markdown text output -------------------------------------------------

/**
 * A `##` Markdown group heading with a fixed label from the code, never
 * document text, so the label cannot inject structure.
 *
 * `hoisted` states a value once for the whole group instead of on every row,
 * e.g. the authority every document in the group shares. A hoisted value can
 * be document text, so it is collapsed to one line and cannot add structure;
 * it is left out when it says the same thing as the label:
 * `markdownHeading("Canon", "canon")` is just `## Canon`, because the heading
 * already states the value.
 */
export function markdownHeading(label: string, hoisted?: string): string {
  const collapsed = hoisted !== undefined ? squashWhitespace(hoisted) : undefined;
  const suffix =
    collapsed !== undefined && collapsed !== "" && collapsed.toLowerCase() !== label.toLowerCase()
      ? ` — ${collapsed}`
      : "";
  return `## ${label}${suffix}`;
}

/**
 * One Markdown list item. Begin `text` with the leading value in backticks
 * (a path, a `path:line`), so a dynamic value later in the text cannot change
 * the list structure.
 */
export function markdownBullet(text: string): string {
  return `- ${text}`;
}

/** A human-readable byte size: `512 B`, `1.9 kB`, `2.0 MB`. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

/** Collapse internal whitespace so one dynamic value stays on one line. */
export function squashWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** One document in a grouped reference report, in the shape `impact` and
 *  `reconcile` share. */
export interface ReferenceGroupEntry {
  /** Repo-relative path with forward slashes. */
  path: string;
  /** The authority label the document's type and status give it. */
  authority: string;
  /** The document's referencing lines, in line order. */
  lines: ReadonlyArray<{ line: number; text: string }>;
}

/**
 * The lines of one grouped reference report: a group heading from the fixed
 * group label, one bullet per document beginning with its backticked path,
 * and each document's referencing lines as second-level bullets. Nothing
 * nests deeper.
 *
 * When every entry shares one authority label, the heading states it once
 * (`hoisted`); a group that mixes labels keeps ` — <authority>` on each row.
 * The hoisted value can embed document text, so it is collapsed to one line
 * and cannot add structure, the way markdownHeading collapses it.
 *
 * `headingLevel` picks `##` (top-level groups, the markdownHeading level) or
 * `###` (groups nested under another section's heading, as in reconcile).
 */
export function referenceGroupLines(
  label: string,
  entries: ReadonlyArray<ReferenceGroupEntry>,
  headingLevel: 2 | 3 = 2,
): string[] {
  let shared: string | undefined = undefined;
  for (const entry of entries) {
    if (shared === undefined) shared = entry.authority;
    else if (entry.authority !== shared) {
      shared = undefined;
      break;
    }
  }
  const hashes = "#".repeat(headingLevel);
  const collapsed = shared !== undefined ? squashWhitespace(shared) : undefined;
  const suffix =
    collapsed !== undefined && collapsed !== "" && collapsed.toLowerCase() !== label.toLowerCase()
      ? ` — ${collapsed}`
      : "";
  const lines = [`${hashes} ${label}${suffix}`];
  for (const entry of entries) {
    let row = `\`${entry.path}\``;
    if (shared === undefined) row += ` — ${squashWhitespace(entry.authority)}`;
    lines.push(markdownBullet(row));
    for (const reference of entry.lines) {
      lines.push(`  ${markdownBullet(`\`${reference.line}\` — ${reference.text}`)}`);
    }
  }
  return lines;
}

/**
 * A Markdown table for truly rectangular data, where every row has the same
 * columns. Each cell is collapsed to one line and a `|` in it is escaped, so
 * a dynamic value cannot add a column or break the table.
 */
export function markdownTable(headers: string[], rows: string[][]): string[] {
  const cell = (value: string): string => squashWhitespace(value).replace(/\|/g, "\\|");
  return [
    `| ${headers.map(cell).join(" | ")} |`,
    `| ${headers.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.map(cell).join(" | ")} |`),
  ];
}
