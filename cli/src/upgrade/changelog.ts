/**
 * Reading the package changelog for the upgrade hand-off (proposal 0016,
 * "A changelog with migration notes").
 *
 * `readChangelogSections` returns the `CHANGELOG.md` sections between the
 * project's recorded release and the running one, in file order, so the
 * hand-off can quote each section's migration notes. It reads only; a
 * missing changelog file yields no sections, because a package or checkout
 * without one has nothing to quote.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { packageRoot } from "../config.ts";
import { compareVersions } from "./version.ts";

/** One `## <version>` section of the changelog. */
export interface ChangelogSection {
  /** The section's version, without the optional `v` prefix. */
  version: string;
  /** The section's text up to the next `## ` line, trimmed. */
  body: string;
}

/** A changelog heading that names a release, optionally `v`-prefixed. */
const VERSION_HEADING = /^v?(\d+\.\d+\.\d+(?:-.+)?)$/;

/**
 * The changelog sections whose version is after `after` and at most `upTo`,
 * in file order. `file` defaults to the package's own `CHANGELOG.md`; a
 * missing file gives no sections.
 *
 * A section starts at a `## <heading>` line whose heading is a release
 * version, optionally `v`-prefixed. `## Unreleased` and any other heading
 * are skipped, but they end the previous section's body. The body is the
 * text up to the next `## ` line, trimmed.
 */
export function readChangelogSections(after: string, upTo: string, file?: string): ChangelogSection[] {
  const changelogFile = file ?? path.join(packageRoot(), "CHANGELOG.md");
  if (!existsSync(changelogFile)) return [];

  const sections: ChangelogSection[] = [];
  let current: { version: string; lines: string[] } | undefined;
  const close = (): void => {
    if (current !== undefined) {
      sections.push({ version: current.version, body: current.lines.join("\n").trim() });
      current = undefined;
    }
  };
  for (const line of readFileSync(changelogFile, "utf8").split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading !== null) {
      close();
      const version = VERSION_HEADING.exec(heading[1])?.[1];
      if (version !== undefined) current = { version, lines: [] };
      continue;
    }
    if (current !== undefined) current.lines.push(line);
  }
  close();

  return sections.filter(
    (section) =>
      compareVersions(section.version, after) > 0 && compareVersions(section.version, upTo) <= 0,
  );
}
