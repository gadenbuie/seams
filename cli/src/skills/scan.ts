/**
 * Judging installed skill copies from the disk alone (proposal 0016, "No
 * tracking file").
 *
 * The scanner walks every skill folder the `skills` library knows, at
 * project or global scope, and classifies each `seams-*` folder that holds a
 * `SKILL.md` from four facts: the copy's own content hash (`skillContentHash`,
 * so a stamp in the copy does not change what it hashes to), the stamp line
 * inside the copy, the bundled skill of the same name in the running package,
 * and the package's hash history of earlier releases. No metadata file is
 * read: where skills live, which agents use each folder, and whether a folder
 * is a copy or a symlink all come from the disk.
 *
 * One physical folder can appear at several locations, e.g. the canonical
 * `.agents/skills` copy and the symlink `.claude/skills` points at it. Each
 * location reports its own entry, with `link: true` on the symlink, so every
 * agent that reads the copy sees it judged where that agent reads it.
 *
 * Classification, in order (proposal 0016):
 *
 * - `retired`: the name is one seams retired; `replacement` names what took
 *   over its guidance.
 * - `unmanaged`: the running package bundles no skill of that name, or the
 *   copy carries no stamp and its hash appears in no release.
 * - `ok`: the copy's content matches the bundled skill.
 * - `modified`: the copy has a stamp and its content no longer matches it.
 * - `outdated`: the copy's content matches its stamp, or an earlier release
 *   in the history, but not the bundled skill — so `fromVersion` can name
 *   the release it came from.
 *
 * The bundled side is hashed with `skillContentHash`, never by reading the
 * bundled stamp, so a changed bundle with a stale stamp still compares
 * correctly.
 */
import { existsSync, lstatSync, readdirSync, statSync } from "node:fs";
import type { Stats } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { readSkillHistory } from "./history.ts";
import type { SkillRelease } from "./history.ts";
import { readSkillStamp, skillContentHash } from "./hash.ts";
import { library } from "./install.ts";
import type { Scope } from "./install.ts";

/** The skills seams retired, each with what took over its guidance. */
export const RETIRED_SKILLS: Readonly<Record<string, string>> = {
  "seams-document": "seams-quickstart",
  "seams-reconcile": "seams-review",
  "seams-shape": "seams-plan and seams-route",
};

/** One skill folder's location: a directory on disk and the agents that read it. */
export interface SkillLocation {
  dir: string;
  /** Every library agent whose skills directory for the scope is `dir`. */
  agents: string[];
}

/** How one installed copy compares with the bundle, its stamp, and the history. */
export type ScanState = "ok" | "outdated" | "modified" | "retired" | "unmanaged";

/** One installed copy of a seams skill, judged at one location. */
export interface ScanEntry {
  skill: string;
  state: ScanState;
  /** The copy's path at this location: the link itself for a symlink. */
  path: string;
  /** The location directory the copy sits in. */
  dir: string;
  /** The library agents that read `dir`. */
  agents: string[];
  /** True when `path` is a symlink (its target holds the content). */
  link: boolean;
  /** The copy's content hash: `skillContentHash` of `path`. */
  contentHash: string;
  /** The copy's stamp line value, when it carries one. */
  stamp?: string;
  /** The bundled copy's content hash, when the running package bundles the skill. */
  bundledHash?: string;
  /** The history's latest release whose hash matches the copy, when one does. */
  fromVersion?: string;
  /** What took over the skill's guidance, for a retired copy. */
  replacement?: string;
  /** True when the content matches the stamp or any release in the history. */
  unchanged: boolean;
}

export interface ScanOptions {
  cwd: string;
  scope: Scope;
  /** The directory whose skills are the bundled source of truth. */
  sourceDir: string;
  /** Hash history of earlier releases; defaults to the package's own. */
  history?: Map<string, SkillRelease[]>;
  /** When given, only locations at least one of these agents reads are scanned. */
  agents?: string[];
}

/** The parts of the library's AgentInfo the scanner relies on. */
type AgentInfo = {
  id: string;
  universal: boolean;
  projectSkillsDir: string;
  globalSkillsDir: string | null;
};

let agentInfoPromise: Promise<Map<string, AgentInfo>> | undefined;

/** Every agent the skills library supports, keyed by id. */
function allAgentInfo(): Promise<Map<string, AgentInfo>> {
  agentInfoPromise ??= library().then((lib) => {
    const byId = new Map<string, AgentInfo>(
      lib.getSupportedAgents().map((agent) => [agent.id, agent]),
    );
    return byId;
  });
  return agentInfoPromise;
}

/** An agent id the skills library does not know: a usage error. */
export class UnknownAgentError extends Error {
  readonly unknown: string[];
  constructor(unknown: string[], supported: string[]) {
    super(
      `Unknown agent: ${unknown.join(", ")} (the skills library supports: ${supported.join(", ")})`,
    );
    this.name = "UnknownAgentError";
    this.unknown = unknown;
  }
}

/**
 * The skill folders of `scope`: every library agent's skills directory for
 * the scope (project directories resolve from `cwd`; agents with no global
 * directory are skipped), agents grouped by resolved directory, plus the
 * canonical `.agents/skills` directory the symlink mode installs content
 * into, always present. Locations sort by directory, each agent list by id.
 *
 * An explicit `agents` list selects the locations at least one of those
 * agents reads, and names agents the library does not know as a usage error.
 * It selects locations only: each location's agent list still names every
 * agent the library says reads it, because that is what the disk says.
 */
export async function skillLocations(
  cwd: string,
  scope: Scope,
  agents?: string[],
): Promise<SkillLocation[]> {
  const infos = await allAgentInfo();
  if (agents !== undefined) {
    const unknown = agents.filter((id) => !infos.has(id));
    if (unknown.length > 0) {
      throw new UnknownAgentError(unknown, [...infos.keys()].sort());
    }
  }
  const byDir = new Map<string, string[]>();
  for (const [id, info] of infos) {
    const dir = scope === "project"
      ? path.resolve(cwd, info.projectSkillsDir)
      : info.globalSkillsDir;
    if (dir === null) continue;
    const known = byDir.get(dir);
    if (known === undefined) byDir.set(dir, [id]);
    else known.push(id);
  }
  // The canonical directory the symlink mode installs content into is always
  // a location, so a copy there is judged even when no known agent maps to it.
  const canonical = scope === "project"
    ? path.resolve(cwd, ".agents", "skills")
    : path.join(homedir(), ".agents", "skills");
  if (!byDir.has(canonical)) byDir.set(canonical, []);
  const selected = agents === undefined ? undefined : new Set(agents);
  return [...byDir.entries()]
    .map(([dir, ids]) => ({ dir, agents: ids.sort() }))
    .filter((location) => selected === undefined || location.agents.some((id) => selected.has(id)))
    .sort((a, b) => a.dir.localeCompare(b.dir));
}

/**
 * Where the `skills` library keeps its lock file for `scope`: project
 * `<cwd>/skills-lock.json`; global `$XDG_STATE_HOME/skills/.skill-lock.json`
 * when `XDG_STATE_HOME` is set, else `~/.agents/.skill-lock.json`. seams
 * passes `lockfile: true` to the library only when this file already exists,
 * so an installation that has no lock file never gains one.
 */
export function libraryLockPath(cwd: string, scope: Scope): string {
  if (scope === "project") return path.join(cwd, "skills-lock.json");
  const xdgState = process.env.XDG_STATE_HOME;
  return xdgState !== undefined && xdgState !== ""
    ? path.join(xdgState, "skills", ".skill-lock.json")
    : path.join(homedir(), ".agents", ".skill-lock.json");
}

/** True when `at` is a directory, or a symlink resolving to one, holding `SKILL.md`. */
function isSkillFolder(at: string): boolean {
  const stats = statSafe(at);
  if (stats === undefined || !stats.isDirectory()) return false;
  return existsSync(path.join(at, "SKILL.md"));
}

/** stat that follows symlinks and returns undefined instead of throwing. */
function statSafe(at: string): Stats | undefined {
  try {
    return statSync(at);
  } catch {
    return undefined;
  }
}

/** The history's releases of `skill` whose hash is `hash`, in version order. */
function historyReleases(
  history: Map<string, SkillRelease[]>,
  skill: string,
  hash: string,
): SkillRelease[] {
  return (history.get(hash) ?? []).filter((release) => release.skill === skill);
}

/**
 * Scan every location and judge each seams-named copy from the disk alone.
 * Read-only: nothing is written and the library is never asked to install.
 * Entries sort by skill, then directory.
 */
export async function scanSkills(options: ScanOptions): Promise<ScanEntry[]> {
  const cwd = path.resolve(options.cwd);
  const lib = await library();
  // Throws before anything else when the source directory is missing.
  const source = await lib.resolveSource(options.sourceDir);
  const bundledNames = new Set(source.skills.map((skill) => skill.name));
  const bundledHashes = new Map<string, string>();
  const bundledHash = (name: string): string => {
    let hash = bundledHashes.get(name);
    if (hash === undefined) {
      hash = skillContentHash(path.join(options.sourceDir, name));
      bundledHashes.set(name, hash);
    }
    return hash;
  };

  const history = options.history ?? readSkillHistory();
  const entries: ScanEntry[] = [];
  for (const location of await skillLocations(cwd, options.scope, options.agents)) {
    let dirents;
    try {
      dirents = readdirSync(location.dir, { withFileTypes: true });
    } catch {
      continue; // a location that does not exist or cannot be read holds no copies
    }
    for (const dirent of dirents) {
      if (!dirent.name.startsWith("seams-")) continue;
      const at = path.join(location.dir, dirent.name);
      if (!isSkillFolder(at)) continue;
      const stamp = readSkillStamp(at);
      const contentHash = skillContentHash(at);
      const link = lstatSync(at).isSymbolicLink();
      const bundled = bundledNames.has(dirent.name)
        ? bundledHash(dirent.name)
        : undefined;
      const releases = historyReleases(history, dirent.name, contentHash);

      let state: ScanState;
      let replacement: string | undefined;
      if (RETIRED_SKILLS[dirent.name] !== undefined) {
        state = "retired";
        replacement = RETIRED_SKILLS[dirent.name];
      } else if (bundled === undefined) {
        state = "unmanaged";
      } else if (contentHash === bundled) {
        state = "ok";
      } else if (stamp !== undefined && contentHash !== stamp) {
        state = "modified";
      } else if (stamp === contentHash || releases.length > 0) {
        state = "outdated";
      } else {
        state = "unmanaged";
      }

      const entry: ScanEntry = {
        skill: dirent.name,
        state,
        path: at,
        dir: location.dir,
        agents: location.agents,
        link,
        contentHash,
        unchanged: contentHash === stamp || releases.length > 0,
      };
      if (stamp !== undefined) entry.stamp = stamp;
      if (bundled !== undefined) entry.bundledHash = bundled;
      // The history's lists are in version order, so the latest match is last.
      const fromVersion = releases.at(-1)?.version;
      if (fromVersion !== undefined) entry.fromVersion = fromVersion;
      if (replacement !== undefined) entry.replacement = replacement;
      entries.push(entry);
    }
  }
  return entries.sort((a, b) =>
    a.skill.localeCompare(b.skill) || a.dir.localeCompare(b.dir)
  );
}
