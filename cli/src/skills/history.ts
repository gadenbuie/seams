/**
 * The skill-hash history the package ships, `cli/skill-hashes.json`.
 *
 * The file maps every released version to each skill folder's
 * `skillContentHash` in that release's `skills/` tree (retired skills
 * included), so seams can recognize a copy installed by any earlier release,
 * stamped or not. The current release's hashes are never in the file; they
 * are computed from the bundle at run time (`hash.ts`, `bundled.ts`). A
 * release's hashes are recorded after it ships, from its tag, by
 * `scripts/skill-hashes.ts`, which shares this module's version comparison.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { packageRoot } from "../config.ts";

/** One appearance of a content hash in the history: a skill in a release. */
export interface SkillRelease {
  skill: string;
  version: string;
}

/** The shape of `cli/skill-hashes.json` on disk. */
interface HistoryFile {
  schemaVersion: number;
  releases: Record<string, Record<string, string>>;
}

/**
 * Compare two release versions, e.g. `"0.2.0"` or `"0.2.0-beta.1"`: the
 * `major.minor.patch` parts numerically, so `"0.10.0"` sorts after
 * `"0.9.0"`; a pre-release sorts before its own release; and two pre-release
 * suffixes compare lexically. A version that does not match
 * `major.minor.patch[-suffix]` falls back to a plain string comparison.
 */
export function compareSkillVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (left === undefined || right === undefined) return a < b ? -1 : a > b ? 1 : 0;
  for (let index = 0; index < left.core.length; index++) {
    if (left.core[index] !== right.core[index]) return left.core[index] - right.core[index];
  }
  if (left.pre === undefined && right.pre === undefined) return 0;
  if (left.pre === undefined) return 1;
  if (right.pre === undefined) return -1;
  return left.pre < right.pre ? -1 : left.pre > right.pre ? 1 : 0;
}

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/;

function parseVersion(version: string): { core: [number, number, number]; pre?: string } | undefined {
  const match = VERSION_PATTERN.exec(version);
  if (match === null) return undefined;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4],
  };
}

/**
 * Read a skill-hash history into a map from content hash to the releases
 * that carried it, each list in version order. `file` defaults to the
 * package's own `cli/skill-hashes.json`. A missing file gives an empty map:
 * a package or checkout without the history simply recognizes nothing
 * earlier. Several releases can share a hash; each keeps its own entry.
 */
export function readSkillHistory(file?: string): Map<string, SkillRelease[]> {
  const historyFile = file ?? path.join(packageRoot(), "skill-hashes.json");
  const history = new Map<string, SkillRelease[]>();
  if (!existsSync(historyFile)) return history;
  const parsed = JSON.parse(readFileSync(historyFile, "utf8")) as HistoryFile;
  const releases = parsed.releases ?? {};
  for (const version of Object.keys(releases).sort(compareSkillVersions)) {
    for (const [skill, hash] of Object.entries(releases[version] ?? {})) {
      const entries = history.get(hash) ?? [];
      entries.push({ skill, version });
      history.set(hash, entries);
    }
  }
  return history;
}
