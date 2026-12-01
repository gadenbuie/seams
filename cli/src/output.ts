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

// --- Status color ---------------------------------------------------------

/**
 * Whether status output may carry ANSI color: `NO_COLOR` set to a non-empty
 * value disables it, agent mode disables it, and otherwise the output has to
 * go to a terminal.
 */
export function colorEnabled(agent: boolean): boolean {
  const noColor = process.env.NO_COLOR;
  if (noColor !== undefined && noColor !== "") return false;
  if (agent) return false;
  return process.stdout.isTTY === true;
}

/** The SGR color code for one status: ok green, warning yellow, error red, and any other state cyan. */
function statusCode(status: string): number {
  switch (status) {
    case "ok":
      return 32;
    case "warning":
      return 33;
    case "error":
      return 31;
    default:
      return 36;
  }
}

/**
 * One `[status]` tag for a plain status line, colorized when enabled. The
 * tag is fixed code text, so it cannot inject structure or color into the
 * message that follows it.
 */
export function statusTag(enabled: boolean, status: string): string {
  return colorText(enabled, statusCode(status), `[${status}]`);
}

/**
 * One plain text line: `text` wrapped in the SGR color code when enabled.
 * The one primitive the plain status reports use for their colorized tags
 * and prefixes.
 */
export function colorText(enabled: boolean, code: number, text: string): string {
  return enabled ? `\x1b[${code}m${text}\x1b[0m` : text;
}

// --- Markdown text output -------------------------------------------------

/**
 * The one authority label every entry shares, or undefined when the entries
 * mix labels.
 */
function sharedAuthority(
  entries: ReadonlyArray<{ authority: string }>,
): string | undefined {
  let shared: string | undefined = undefined;
  for (const entry of entries) {
    if (shared === undefined) shared = entry.authority;
    else if (entry.authority !== shared) return undefined;
  }
  return shared;
}

/**
 * A `##` Markdown group heading with a fixed label from the code, never
 * document text, so the label cannot inject structure. What a whole group
 * shares, such as an authority label, is stated once in a note line or row
 * under the heading rather than in the heading text.
 */
export function markdownHeading(label: string): string {
  return `## ${label}`;
}

/**
 * One Markdown list item. Begin `text` with the value that anchors the item,
 * a backticked path where there is one, so a dynamic value later in the text
 * cannot change the list structure. A caller that nests an item's remaining
 * fields as sub-bullets keeps every value squashed to one line.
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
 * and cannot add structure, the way markdownHeading collapses it. The
 * suffix stays because a reference group's label does not always carry the
 * authority the way a `list` heading does: `### Plans` alone would not say
 * whether the plan is active or abandoned.
 *
 * `headingLevel` picks `##` (top-level groups, the markdownHeading level) or
 * `###` (groups nested under another section's heading, as in reconcile).
 */
export function referenceGroupLines(
  label: string,
  entries: ReadonlyArray<ReferenceGroupEntry>,
  headingLevel: 2 | 3 = 2,
): string[] {
  const shared = sharedAuthority(entries);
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
