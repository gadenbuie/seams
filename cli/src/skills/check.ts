/**
 * The recorded-destination classifier behind `checkSkills`, and `skills
 * update`: compare the installed skill copies with the skills bundled in the
 * running package, and bring the safe ones up to date. (`skills check` now
 * judges from the disk in `scan.ts`; `classifySkills` stays until seams#q43a
 * deletes it.)
 *
 * The classifier's sources of truth are seams' own metadata (`.agents/seams-skills.json`
 * project, `~/.agents/seams-skills.json` global — the library's lock files
 * record only paths, no stable package identity; seams#sn2t) and the bundled
 * skills directory of the running package. Every hash is seams' own
 * (hash.ts, byte-for-byte the library's `computedHash`).
 *
 * Classification per (skill, agent) destination:
 *
 * - `ok`: installed hash == recorded hash == bundled hash.
 * - `modified`: installed hash differs from the recorded one.
 * - `missing`: recorded, but the destination is absent.
 * - `unmanaged`: a seams-named directory sits in an agent's skills dir at
 *   a path seams' metadata does not track (a hand copy, or a copy from a lost
 *   metadata file), and its hash differs from the bundled copy (or the
 *   running package bundles no skill of that name).
 * - `adoptable`: an unmanaged copy that is byte-identical to the bundled
 *   copy of the same name. Check reports it as its own state and it is never
 *   counted in the manual-reconciliation warning; install and update adopt
 *   it by recording its destination in the metadata, without writing files.
 *   An adoption records a mode the destination already matches, and waits
 *   with a reason when none does or the record holds an older hash. A
 *   differing unmanaged copy carries the note that the hash cannot
 *   distinguish an older version from a local edit.
 * - `outdated`: installed == recorded, but the running package bundles a
 *   different hash.
 * - `divergent`: modified and outdated.
 * A recorded destination is classified through an explicit table
 * (DESTINATION_TABLE): every reachable combination of what sits at the
 * content path and at the link path, and how each hashes against the
 * record, maps to one basis; the running bundle then turns that basis into
 * `ok`, `outdated`, `modified`, `divergent`, or `missing`. Whatever sits at
 * either path is a table row, never a crash: a regular file there hashes
 * as a `different` copy and is kept for manual reconciliation, because a
 * repair would delete it.
 *
 * `updateSkills` no longer reads that record (seams#4exy). It works from the
 * disk scan (`scan.ts`): it refreshes the `outdated` copies in any folder that
 * holds seams skills, adds the missing foundation skills there (every bundled
 * foundation skill except `seams-adopt`), names the skills a folder lacks
 * whose group is installed there without installing them, handles retired
 * copies by folder, and deletes the old `.agents/seams-skills.json`. It
 * writes only copies seams can show are unchanged since it wrote them
 * (principles.md, "Prefer safe to run over self-cleaning"): `modified` and
 * `unmanaged` copies are never touched. A retired copy is removed only when
 * the caller agreed: through the library's `removeSkills` when the library's
 * lock file exists (naming every agent that reads the folder, since the
 * library decides by agent), by deleting the folder otherwise. The library's
 * lock file is only written when it already exists.
 */
import { existsSync, readdirSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { bundledSkillsDir, shortSkillName, skillGroupsIn } from "./bundled.ts";
import { skillFolderHash } from "./hash.ts";
import {
  agentSkillsDir,
  library,
  lstatSafe,
  skillDestination,
  UnsupportedAgentError,
  versionOf,
} from "./install.ts";
import type { AgentId, InstallMode, Scope } from "./install.ts";
import type { SkillDestination } from "./install.ts";
import { readSkillsMeta, seamsSkillsMetaPath } from "./meta.ts";
import type { SkillsMeta } from "./meta.ts";
import { libraryLockPath, RETIRED_SKILLS, scanSkills } from "./scan.ts";
import type { ScanEntry } from "./scan.ts";
import type { SkillRelease } from "./history.ts";

type SkillsLibrary = Awaited<ReturnType<typeof library>>;
type SkillSource = Awaited<ReturnType<SkillsLibrary["resolveSource"]>>;

/**
 * Legacy: the record-based classifier below keeps the pre-0016 three-agent
 * allowlist until seams#q43a deletes it. install.ts no longer has one; any
 * agent the skills library supports is accepted there.
 */
const SUPPORTED_AGENTS = ["claude-code", "codex", "pi"] as const;

function isSupportedAgent(id: string): boolean {
  return (SUPPORTED_AGENTS as readonly string[]).includes(id);
}

/** How one (skill, agent) destination compares with the record and the bundle. */
export type CheckState =
  | "ok"
  | "modified"
  | "missing"
  | "unmanaged"
  | "adoptable"
  | "outdated"
  | "divergent";

/** One classified (skill, agent) destination. */
export interface CheckEntry {
  skill: string;
  agent: AgentId;
  state: CheckState;
  /** The installed copy's path the classification refers to. */
  path: string;
  /** Hash of the on-disk copy, when one exists and can be read. */
  installedHash?: string;
  /** Hash the seams metadata records for the skill, when it is recorded. */
  recordedHash?: string;
  /** Hash of the bundled copy, when the running package bundles the skill. */
  bundledHash?: string;
  /** The bundled copy's path, when the running package bundles the skill. */
  bundledPath?: string;
  /** An update that cannot repair the entry says why here. */
  note?: string;
}

/** Options shared by `checkSkills` and `updateSkills`. */
export interface CheckOptions {
  /** Working directory; defaults to `process.cwd()`. */
  cwd?: string;
  scope: Scope;
  /**
   * Explicit agent selection. When omitted, every supported agent is
   * considered: recorded copies of unselected agents would otherwise never be
   * checked.
   */
  agents?: AgentId[];
  /**
   * The directory whose skills are the bundled source of truth. Defaults to
   * the skills bundled with the running package; tests point it at a fixture
   * so a v1 → v2 update can be exercised without repacking the package.
   */
  sourceDir?: string;
}

interface Classification {
  cwd: string;
  scope: Scope;
  agents: AgentId[];
  sourceDir: string;
  metaPath: string;
  meta: SkillsMeta | undefined;
  /** The library-resolved source for `sourceDir`, reused by update's calls. */
  source: SkillSource;
  /** Bundled facts per skill name. */
  bundled: Map<string, { hash: string; version?: string }>;
  entries: CheckEntry[];
}

/** What `lstat` says sits at one of a recorded destination's paths. */
export type PathKind = "absent" | "file" | "symlink" | "directory";

/** The link path's kind; `none` when the destination has no link path. */
export type LinkKind = PathKind | "none";

/** How a path's contents compare with the record; `n/a` for nothing hashable. */
export type HashRelation = "n/a" | "equal" | "different";

/** What one table row classifies a recorded destination as, before the bundle. */
export interface DestinationRow {
  /**
   * `missing`: the recorded destination is absent or the wrong shape, and
   * update may repair it. `equal`: the copy matches the record — `outdated`
   * when the running package bundles a newer hash, `ok` otherwise. Both are
   * repair targets, and repairing is lossless: `missing` rows hold nothing
   * seams recorded, `equal` rows hold exactly what seams last wrote.
   * `different`: the copy is not what the record describes — `divergent`
   * against a newer bundle, `modified` otherwise — and update never passes
   * it to the library.
   */
  basis: "missing" | "equal" | "different";
}

/** lstat one of a destination's paths into a table kind. */
function pathKind(target: string): PathKind {
  const stats = lstatSafe(target);
  if (stats === undefined) return "absent";
  if (stats.isDirectory()) return "directory";
  if (stats.isSymbolicLink()) return "symlink";
  // Anything else that is not a folder (a regular file, a fifo, a device)
  // blocks the destination the way a regular file does.
  return "file";
}

/** The hash of the folder at `target` and how it compares with `recorded`. */
function folderFacts(target: string, recorded: string): { relation: HashRelation; hash?: string } {
  try {
    const hash = skillFolderHash(target);
    return { relation: hash === recorded ? "equal" : "different", hash };
  } catch {
    // Nothing readable sits at the path (a broken symlink, a folder the
    // process cannot read): never equal, so never a repair target.
    return { relation: "different" };
  }
}

/** How the content path of a `mode` destination compares with `recorded`. */
function contentFacts(
  kind: PathKind,
  mode: InstallMode,
  content: string,
  recorded: string,
): { relation: HashRelation; hash?: string } {
  // In copy mode a symlink is never the recorded copy and is never hashed:
  // the table's (symlink, none, n/a) row makes the destination missing, and
  // the library replaces the link without touching its target. In symlink
  // mode the canonical path is hashed through a symlink; an unreadable one
  // (broken, or pointing at a file) hashes as different and is kept.
  if (kind === "directory" || (kind === "symlink" && mode === "symlink")) {
    return folderFacts(content, recorded);
  }
  return { relation: "n/a" };
}

/**
 * The classification table for one recorded (skill, agent) destination:
 * every reachable combination of what sits at the content path, what sits
 * at the link path, and how each hashes against the record, keyed as
 * `<content kind>|<link kind>|<content relation>|<link relation>` and mapped
 * to the basis update's repair/skip selection runs on. The matrix test in
 * test/skills-check-matrix.test.ts walks every row against a real project.
 */
export const DESTINATION_TABLE: Record<string, DestinationRow> = {
  // Destinations with no link path of their own: copy mode, and universal
  // agents in symlink mode, whose content path is the canonical folder.
  "absent|none|n/a|n/a": { basis: "missing" },
  "file|none|n/a|n/a": { basis: "different" },
  // Copy mode: a symlink at the content path is never the recorded copy
  // (relation n/a), so repair replaces it with a real folder. Symlink mode
  // never reaches this key: the symlink is hashed through, so its relation
  // is equal or different.
  "symlink|none|n/a|n/a": { basis: "missing" },
  "symlink|none|equal|n/a": { basis: "equal" },
  "symlink|none|different|n/a": { basis: "different" },
  "directory|none|equal|n/a": { basis: "equal" },
  "directory|none|different|n/a": { basis: "different" },

  // Symlink mode, non-universal agent: the content path decides first, so a
  // content problem outranks whatever sits at the link path. Content absent:
  // nothing seams recorded is left, except a hand copy at the link path.
  "absent|absent|n/a|n/a": { basis: "missing" },
  "absent|file|n/a|n/a": { basis: "different" },
  "absent|symlink|n/a|n/a": { basis: "missing" },
  // A real folder at the link path: kept when it differs from the record,
  // a lossless conversion (repair recreates the content it always shadowed)
  // when it is byte-identical.
  "absent|directory|n/a|equal": { basis: "missing" },
  "absent|directory|n/a|different": { basis: "different" },
  // Content is a regular file: repairing would delete it, so it is kept.
  "file|absent|n/a|n/a": { basis: "different" },
  "file|file|n/a|n/a": { basis: "different" },
  "file|symlink|n/a|n/a": { basis: "different" },
  "file|directory|n/a|equal": { basis: "different" },
  "file|directory|n/a|different": { basis: "different" },
  // Content is a symlink (hashed through; broken hashes as different):
  "symlink|absent|equal|n/a": { basis: "missing" },
  "symlink|absent|different|n/a": { basis: "different" },
  "symlink|file|equal|n/a": { basis: "different" },
  "symlink|file|different|n/a": { basis: "different" },
  "symlink|symlink|equal|n/a": { basis: "equal" },
  "symlink|symlink|different|n/a": { basis: "different" },
  "symlink|directory|equal|equal": { basis: "missing" },
  "symlink|directory|equal|different": { basis: "different" },
  "symlink|directory|different|equal": { basis: "different" },
  "symlink|directory|different|different": { basis: "different" },
  // Content is a directory: the recorded shape for every mode.
  "directory|absent|equal|n/a": { basis: "missing" },
  "directory|absent|different|n/a": { basis: "different" },
  "directory|file|equal|n/a": { basis: "different" },
  "directory|file|different|n/a": { basis: "different" },
  "directory|symlink|equal|n/a": { basis: "equal" },
  "directory|symlink|different|n/a": { basis: "different" },
  "directory|directory|equal|equal": { basis: "missing" },
  "directory|directory|equal|different": { basis: "different" },
  "directory|directory|different|equal": { basis: "different" },
  "directory|directory|different|different": { basis: "different" },
};

/**
 * Classify one recorded destination through the table: lstat both paths,
 * hash what is hashable, look the combination up, then let the bundle turn
 * the row's basis into a state. `installedHash` names the copy that decided
 * the row: the content copy when its relation decided (or the destination
 * simply matches the record), the link folder when the link side decided,
 * and nothing when the decider is a regular file or nothing hashable.
 * Exported for the matrix test, which asserts each setup reaches the row
 * it names (`key`) and pins the reported hash.
 */
export function classifyRecorded(
  mode: InstallMode,
  destination: SkillDestination,
  recordedHash: string,
  bundled: { hash: string } | undefined,
): { state: CheckState; installedHash?: string; key: string } {
  const contentKind = pathKind(destination.content);
  const linkKind: LinkKind = destination.link === undefined ? "none" : pathKind(destination.link);
  const content = contentFacts(contentKind, mode, destination.content, recordedHash);
  const link = destination.link !== undefined && linkKind === "directory"
    ? folderFacts(destination.link, recordedHash)
    : { relation: "n/a" as const, hash: undefined };
  const key = `${contentKind}|${linkKind}|${content.relation}|${link.relation}`;
  const row = DESTINATION_TABLE[key];
  if (row === undefined) {
    throw new Error(`No classification row for destination state: ${key}`);
  }
  const state: CheckState =
    row.basis === "missing" ? "missing"
      : row.basis === "equal"
        ? (bundled !== undefined && bundled.hash !== recordedHash ? "outdated" : "ok")
        : (bundled !== undefined && bundled.hash !== recordedHash ? "divergent" : "modified");
  // The reported hash names the copy that decided: the content copy when
  // its relation did (or the destination matches the record), the link
  // folder when the link side did. A decider that is not hashable (a
  // regular file, an absent path, a missing link) reports nothing — a
  // modified or divergent entry must never show the recorded hash.
  const installedHash =
    row.basis === "equal" ? content.hash
      : row.basis === "missing" ? (link.hash ?? content.hash)
        : content.relation === "different" ? content.hash
          : contentKind === "file" ? undefined
            : link.hash;
  return { state, installedHash, key };
}

/** A directory entry in an agent's skills dir that could be a seams skill. */
function isSeamsNamedEntry(entry: { name: string; isDirectory(): boolean; isSymbolicLink(): boolean }): boolean {
  // Every seams skill carries the `seams-` prefix; the directory scan is the
  // authority for what exists, so the prefix is the only name test.
  return entry.name.startsWith("seams-") && (entry.isDirectory() || entry.isSymbolicLink());
}

/** realpath that falls back to the input when the path cannot be resolved. */
function realpathSafe(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    return target;
  }
}

/** Hash `dir` when it exists and is readable, undefined otherwise. */
function hashSafe(dir: string): string | undefined {
  try {
    return skillFolderHash(dir);
  } catch {
    return undefined;
  }
}

/**
 * Classify every recorded and stray (skill, agent) destination in one scope.
 * Read-only: nothing is written and the library is never asked to install.
 */
async function classifySkills(options: CheckOptions): Promise<Classification> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  let agents: AgentId[];
  if (options.agents !== undefined) {
    const unsupported = options.agents.filter((id) => !isSupportedAgent(id));
    if (unsupported.length > 0) throw new UnsupportedAgentError(unsupported);
    agents = [...new Set(options.agents)];
  } else {
    agents = [...SUPPORTED_AGENTS];
  }

  const lib = await library();
  const sourceDir = options.sourceDir ?? bundledSkillsDir();
  // Throws before anything else when the source directory is missing.
  const source = await lib.resolveSource(sourceDir);
  const bundled = new Map<string, { hash: string; version?: string }>();
  for (const skill of source.skills) {
    bundled.set(skill.name, {
      hash: skillFolderHash(path.join(sourceDir, skill.name)),
      version: versionOf(source, skill.name),
    });
  }

  const meta = readSkillsMeta(cwd, options.scope);
  const entries: CheckEntry[] = [];

  // Recorded skills: classify each recorded agent's destination through
  // the table. The entry reports the agent's own path (`destination.target`)
  // and, when one is hashable, the copy the classification weighed.
  for (const name of Object.keys(meta?.skills ?? {}).sort()) {
    const record = meta!.skills[name];
    const bundledFacts = bundled.get(name);
    for (const agent of record.agents) {
      if (!isSupportedAgent(agent) || !agents.includes(agent)) continue;
      const destination = await skillDestination(cwd, options.scope, record.mode, agent, name);
      const { state, installedHash } = classifyRecorded(
        record.mode,
        destination,
        record.hash,
        bundledFacts,
      );
      const entry: CheckEntry = {
        skill: name,
        agent,
        state,
        path: destination.target,
        recordedHash: record.hash,
        bundledHash: bundledFacts?.hash,
        bundledPath: bundledFacts === undefined ? undefined : path.join(sourceDir, name),
      };
      if (installedHash !== undefined) entry.installedHash = installedHash;
      entries.push(entry);
    }
  }

  // Untracked: a seams-named directory in a considered agent's skills dir at
  // a path the metadata does not track. Tracked paths come from every
  // recorded agent, not just the selected ones, so filtering agents never
  // turns a tracked copy into a false unmanaged finding.
  // Tracked real paths across every recorded skill and agent: a location
  // seams' metadata covers never appears as unmanaged, whatever the
  // SKILL.md frontmatter inside it claims its name is (the library's listing
  // names skills by frontmatter, the directory scan by folder name).
  const trackedRealPaths = new Set<string>();
  for (const [name, record] of Object.entries(meta?.skills ?? {})) {
    for (const agent of record.agents) {
      if (!isSupportedAgent(agent)) continue;
      const destination = await skillDestination(cwd, options.scope, record.mode, agent, name);
      trackedRealPaths.add(realpathSafe(destination.content));
      if (destination.link !== undefined) trackedRealPaths.add(realpathSafe(destination.link));
    }
  }

  // One physical location yields one entry per agent: dedupe by
  // (agent, path) in real-path form, so the library's listing (which names
  // skills by their SKILL.md frontmatter and returns real paths) can only
  // add locations the scan did not see, never a second name for the same
  // directory.
  const seenUntracked = new Set<string>();
  const addUntracked = (agent: AgentId, name: string, at: string): void => {
    const real = realpathSafe(at);
    const key = `${agent}\0${real}`;
    if (seenUntracked.has(key)) return;
    if (trackedRealPaths.has(real)) return;
    seenUntracked.add(key);
    const bundledFacts = bundled.get(name);
    const installedHash = hashSafe(at);
    // The unmanaged split: a copy byte-identical to the bundled copy of the
    // same name is adoptable (install and update can record it without
    // writing files); anything else stays unmanaged, for manual
    // reconciliation. When a bundled copy exists to compare with, the note
    // states what the comparison cannot tell: an older version and a local
    // edit both hash differently from the bundle.
    const adoptable = bundledFacts !== undefined && installedHash !== undefined &&
      installedHash === bundledFacts.hash;
    const entry: CheckEntry = {
      skill: name,
      agent,
      state: adoptable ? "adoptable" : "unmanaged",
      path: at,
      bundledHash: bundledFacts?.hash,
      bundledPath: bundledFacts === undefined ? undefined : path.join(sourceDir, name),
    };
    if (installedHash !== undefined) entry.installedHash = installedHash;
    if (adoptable) {
      entry.note = "identical to the bundled copy; install or update adopts it";
    } else if (bundledFacts !== undefined) {
      entry.note = "the hash cannot distinguish an older version from a local edit";
    }
    entries.push(entry);
  };

  // The directory scan is the authority: it sees every seams-named entry,
  // including ones the library's listing skips.
  for (const agent of agents) {
    const dir = await agentSkillsDir(cwd, options.scope, agent);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (isSeamsNamedEntry(entry)) addUntracked(agent, entry.name, path.join(dir, entry.name));
    }
  }
  // The library's listing cross-checks the scan and may add entries the scan
  // cannot reach (it lists strays with no `source` field; seams#sn2t).
  const listed = await lib.listSkills({ cwd, scope: options.scope, agents });
  for (const skill of listed.skills) {
    if (!skill.name.startsWith("seams-")) continue;
    for (const agent of skill.agents) {
      if (!isSupportedAgent(agent) || !agents.includes(agent)) continue;
      if (skill.path === undefined) continue;
      addUntracked(agent, skill.name, skill.path);
    }
  }

  entries.sort((a, b) => (a.skill === b.skill ? a.agent.localeCompare(b.agent) : a.skill.localeCompare(b.skill)));
  return {
    cwd,
    scope: options.scope,
    agents,
    sourceDir,
    metaPath: seamsSkillsMetaPath(cwd, options.scope),
    meta,
    source,
    bundled,
    entries,
  };
}

/** `skills check`: classify every installed copy in one scope. Read-only. */
export interface CheckReport {
  scope: Scope;
  /** The agents considered. */
  agents: AgentId[];
  /** The bundled skills directory compared against. */
  source: string;
  /** Where the seams skills metadata lives for this scope. */
  metaPath: string;
  entries: CheckEntry[];
}

export async function checkSkills(options: CheckOptions): Promise<CheckReport> {
  const classification = await classifySkills(options);
  return {
    scope: classification.scope,
    agents: classification.agents,
    source: classification.sourceDir,
    metaPath: classification.metaPath,
    entries: classification.entries,
  };
}

/**
 * Why update wrote a copy: it was outdated, or it is a required shared skill
 * (a foundation skill) its folder lacked.
 */
export type UpdateReason = "outdated" | "required";

/**
 * The skills update backfills where other seams skills live: the foundation
 * skills of the bundle update reads from, except `seams-adopt`, which runs
 * once and a project-scope install leaves out on purpose.
 */
function requiredSharedSkills(sourceDir: string): string[] {
  return [...skillGroupsIn(sourceDir)]
    .filter(([name, group]) => group === "foundation" && name !== "seams-adopt")
    .map(([name]) => name);
}

/** One copy update writes (or, in a dry run, would write) in one folder. */
export interface UpdateTarget {
  skill: string;
  /** The skill folder the copy goes into. */
  dir: string;
  /** The agents that read `dir`. */
  agents: string[];
  reason: UpdateReason;
  action: "planned" | "updated" | "failed";
  /** The failure message, for a failed write. */
  detail?: string;
}

/** A retired copy the caller agreed to remove: the skill and the folder it sits in. */
export interface RetiredRemoval {
  skill: string;
  dir: string;
}

export interface UpdateOptions {
  /** Working directory; defaults to `process.cwd()`. */
  cwd?: string;
  scope: Scope;
  /** Only folders at least one of these agents reads are updated. */
  agents?: string[];
  /**
   * The directory whose skills are the bundled source of truth. Defaults to
   * the skills bundled with the running package; tests point it at a fixture
   * so a v1 → v2 update can be exercised without repacking the package.
   */
  sourceDir?: string;
  /** Hash history of earlier releases; defaults to the package's own. */
  history?: Map<string, SkillRelease[]>;
  dryRun?: boolean;
  /**
   * Retired copies the caller agreed to remove. Any other retired copy is
   * left in place and reported.
   */
  removeRetired?: RetiredRemoval[];
}

/**
 * The retired skills, re-exported for the callers that import them from the
 * check module today; the list itself lives in scan.ts, the disk-only judge.
 */
export { RETIRED_SKILLS } from "./scan.ts";

/** One retired skill folder update removed, would remove, or left in place. */
export interface RetiredCopy {
  skill: string;
  /** The folder holding the copy. */
  dir: string;
  /**
   * Every agent that reads the folder: the agents of its location, and of
   * every location whose symlink points at it.
   */
  agents: string[];
  /** What took over the retired skill's guidance. */
  replacement: string;
  /**
   * `removed`: the folder (and the links to it) are gone. `planned`: a dry
   * run would remove it. `reported`: left in place, because nobody agreed to
   * remove it. `kept`: left in place, because it no longer matches what seams
   * wrote. `failed`: removal was attempted and the folder is still there.
   */
  action: "removed" | "planned" | "reported" | "kept" | "failed";
  /** The command that removes a copy left in place. */
  command?: string;
  /** Why a copy was kept or a removal failed, or how to remove a reported one. */
  note?: string;
}

/** A bundled skill missing from a folder whose group is installed there. */
export interface AbsentSkill {
  skill: string;
  dir: string;
  /** The command that installs it. */
  command: string;
}

export interface UpdateReport {
  scope: Scope;
  dryRun: boolean;
  /** The bundled skills directory updated from. */
  source: string;
  /** The library's warnings during the update. */
  warnings: string[];
  /** The planned or executed copy writes. */
  targets: UpdateTarget[];
  /** The modified and unmanaged copies update left alone. */
  kept: ScanEntry[];
  /** Retired copies, by folder. */
  retired: RetiredCopy[];
  /** Bundled skills absent from a folder whose group is installed there. */
  absent: AbsentSkill[];
  /**
   * The old `.agents/seams-skills.json` update deleted (or, in a dry run,
   * would delete); null when none exists.
   */
  removedTrackingFile: { path: string; planned: boolean } | null;
}

/** The `seams skills install` command that adds `skill` where update found it absent. */
function installCommand(skill: string, scope: Scope): string {
  return `seams skills install --skill ${shortSkillName(skill)}${scope === "global" ? " --scope global" : ""}`;
}

/** One retired skill folder: its owner entry plus every entry that is the same folder. */
interface RetiredGroup {
  owner: ScanEntry;
  entries: ScanEntry[];
}

/**
 * Group the retired entries by the folder they resolve to, so one folder
 * shared by several locations (a copy and the symlinks to it) is one item.
 * A real folder owns its group; a group of links alone is owned by its first.
 */
function retiredGroups(entries: ScanEntry[]): RetiredGroup[] {
  const groups = new Map<string, ScanEntry[]>();
  for (const entry of entries) {
    if (entry.state !== "retired") continue;
    const key = `${entry.skill}\0${realpathSafe(entry.path)}`;
    const group = groups.get(key) ?? [];
    group.push(entry);
    groups.set(key, group);
  }
  return [...groups.values()].map((group) => ({
    owner: group.find((entry) => !entry.link) ?? group[0]!,
    entries: group,
  }));
}

/**
 * Refresh the outdated copies and add the missing foundation skills in every
 * folder that holds seams skills, name the skills absent from a folder whose
 * group is installed there, handle retired copies by folder, and delete the
 * old tracking file. Everything is judged from the disk (`scanSkills`); no
 * record is read. Update writes only copies it can show are unchanged since
 * seams wrote them: modified and unmanaged copies are never touched, and a
 * retired copy is removed only when the caller agreed to it.
 */
export async function updateSkills(options: UpdateOptions): Promise<UpdateReport> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const scope = options.scope;
  const dryRun = options.dryRun === true;
  const sourceDir = options.sourceDir ?? bundledSkillsDir();
  const entries = await scanSkills({
    cwd,
    scope,
    sourceDir,
    agents: options.agents,
    history: options.history,
  });
  const groupOf = skillGroupsIn(sourceDir);
  const required = requiredSharedSkills(sourceDir);
  const lockfile = existsSync(libraryLockPath(cwd, scope));

  const warnings: string[] = [];
  const report: UpdateReport = {
    scope,
    dryRun,
    source: sourceDir,
    warnings,
    targets: [],
    kept: entries.filter((entry) => entry.state === "modified" || entry.state === "unmanaged"),
    retired: [],
    absent: [],
    removedTrackingFile: null,
  };

  // Entries by folder, in location order.
  const byLocation = new Map<string, ScanEntry[]>();
  for (const entry of entries) {
    const group = byLocation.get(entry.dir) ?? [];
    group.push(entry);
    byLocation.set(entry.dir, group);
  }

  // Copies that are the same folder as another entry (a symlink to a scanned
  // copy) are refreshed through that copy's own location.
  const realOwners = new Set(
    entries.filter((entry) => !entry.link).map((entry) => `${entry.skill}\0${realpathSafe(entry.path)}`),
  );
  const refreshedThroughTarget = (entry: ScanEntry): boolean =>
    entry.link && realOwners.has(`${entry.skill}\0${realpathSafe(entry.path)}`);

  // Plan the writes.
  interface Write {
    target: UpdateTarget;
    mode: InstallMode;
  }
  const writes: Write[] = [];
  for (const [dir, located] of byLocation) {
    const agents = located[0]!.agents;
    // A folder holds seams skills when it holds a copy of a bundled skill or
    // of one seams retired; a stranger like `seams-foo` does not count.
    const seams = located.filter((entry) => entry.bundledHash !== undefined || entry.state === "retired");
    if (seams.length === 0) continue;

    for (const entry of located) {
      if (entry.state !== "outdated" || refreshedThroughTarget(entry)) continue;
      writes.push({
        target: { skill: entry.skill, dir, agents, reason: "outdated", action: "planned" },
        mode: entry.link ? "symlink" : "copy",
      });
    }

    // The mode most of the folder's copies use; a tie prefers a copy.
    const links = located.filter((entry) => entry.link).length;
    const mode: InstallMode = links > located.length - links ? "symlink" : "copy";
    const present = (name: string): boolean =>
      located.some((entry) => entry.skill === name) || existsSync(path.join(dir, name));
    for (const name of required) {
      if (present(name)) continue;
      writes.push({
        target: { skill: name, dir, agents, reason: "required", action: "planned" },
        mode,
      });
    }

    // Skills of an installed group that the folder lacks are named, never added.
    const groups = new Set<string>();
    for (const entry of seams) {
      const group = groupOf.get(entry.skill);
      if (group !== undefined) groups.add(group);
    }
    for (const [name, group] of groupOf) {
      if (group === undefined || !groups.has(group)) continue;
      if (required.includes(name) || name === "seams-adopt" || present(name)) continue;
      report.absent.push({ skill: name, dir, command: installCommand(name, scope) });
    }
  }
  report.targets = writes.map((write) => write.target);

  // Plan the retired copies.
  const removals = (options.removeRetired ?? []).map((item) => ({
    skill: item.skill,
    dir: path.resolve(cwd, item.dir),
  }));
  const retired = retiredGroups(entries);
  for (const group of retired) {
    const { owner } = group;
    const agents = [...new Set(group.entries.flatMap((entry) => entry.agents))].sort();
    const item: RetiredCopy = {
      skill: owner.skill,
      dir: owner.dir,
      agents,
      replacement: owner.replacement ?? "",
      action: "reported",
    };
    report.retired.push(item);
    if (!owner.unchanged) {
      item.action = "kept";
      item.note = `modified; replaced by ${item.replacement}`;
      continue;
    }
    const requested = removals.some((removal) =>
      removal.skill === owner.skill && group.entries.some((entry) => entry.dir === removal.dir)
    );
    if (!requested) {
      item.command = "seams skills update";
      item.note = "run `seams skills update` at a terminal to remove it";
    } else if (dryRun) {
      item.action = "planned";
    }
  }

  const trackingFile = seamsSkillsMetaPath(cwd, scope);
  if (existsSync(trackingFile)) {
    report.removedTrackingFile = { path: trackingFile, planned: dryRun };
  }
  if (dryRun) return report;

  // Write: install through the library, one agent and one skill at a time, so
  // each copy's outcome is its own.
  if (writes.length > 0) {
    const lib = await library();
    const source = await lib.resolveSource(sourceDir);
    for (const write of writes) {
      const { target } = write;
      const agent = target.agents[0];
      if (agent === undefined) {
        Object.assign(target, { action: "failed", detail: "no agent reads this folder" });
        continue;
      }
      let result;
      try {
        result = await lib.installSkills(source, {
          cwd,
          scope,
          mode: write.mode,
          agents: [agent],
          skills: [target.skill],
          telemetry: false,
          lockfile,
          duplicates: "error",
          symlinks: "reject",
          onWarning: (warning: { message?: string }) => {
            warnings.push(warning.message ?? JSON.stringify(warning));
          },
        });
      } catch (error) {
        // A whole-call error is thrown before any write: the copy stayed as it was.
        const message = error instanceof Error ? error.message : String(error);
        Object.assign(target, { action: "failed", detail: message });
        continue;
      }
      const same = (entry: { agent: string; skill: string }): boolean =>
        entry.agent === agent && entry.skill === target.skill;
      const failed = (result.failed ?? []).find(same);
      const skipped = (result.skipped ?? []).find(same);
      if ((result.installed ?? []).some(same)) {
        target.action = "updated";
      } else if (failed !== undefined) {
        Object.assign(target, { action: "failed", detail: failed.message });
      } else if (skipped !== undefined) {
        Object.assign(target, { action: "failed", detail: skipped.reason });
      } else {
        Object.assign(target, { action: "failed", detail: "The library reported no outcome for this copy." });
      }
    }
  }

  // Remove the retired copies the caller agreed to, a skill at a time: the
  // library decides by agent, so one call names every agent that reads any of
  // the skill's folders being removed.
  const agreed = new Map<string, { group: RetiredGroup; item: RetiredCopy }[]>();
  for (const group of retired) {
    const item = report.retired.find((candidate) =>
      candidate.skill === group.owner.skill && candidate.dir === group.owner.dir
    )!;
    if (item.action !== "reported" || item.command !== undefined) continue;
    const forSkill = agreed.get(item.skill) ?? [];
    forSkill.push({ group, item });
    agreed.set(item.skill, forSkill);
  }
  for (const [skill, removing] of agreed) {
    const failures = await removeRetiredFolders(skill, removing.map((entry) => entry.group), {
      cwd,
      scope,
      lockfile,
      warnings,
    });
    removing.forEach((entry, index) => {
      const failure = failures[index];
      entry.item.action = failure === undefined ? "removed" : "failed";
      if (failure !== undefined) entry.item.note = failure;
    });
  }

  if (report.removedTrackingFile !== null) rmSync(trackingFile, { force: true });
  return report;
}

/**
 * Remove retired folders of one skill, and the symlinks that point at them.
 * When the library's lock file exists the library removes them, so the lock
 * stays current: the library decides by agent, not by folder, so one call
 * names every agent that reads any of the folders (removed one location at a
 * time, a folder that another location's agent still reads would stay).
 * Otherwise the folders are deleted directly. Returns, per folder, a failure
 * message when the folder is still there afterwards.
 */
async function removeRetiredFolders(
  skill: string,
  groups: RetiredGroup[],
  context: { cwd: string; scope: Scope; lockfile: boolean; warnings: string[] },
): Promise<(string | undefined)[]> {
  if (!context.lockfile) {
    for (const group of groups) {
      for (const entry of group.entries) {
        if (entry !== group.owner) rmSync(entry.path, { recursive: true, force: true });
      }
      rmSync(group.owner.path, { recursive: true, force: true });
    }
    return groups.map(() => undefined);
  }
  const agents = [...new Set(groups.flatMap((group) => group.entries.flatMap((entry) => entry.agents)))].sort();
  let message: string | undefined;
  try {
    const lib = await library();
    const result = await lib.removeSkills([skill], {
      cwd: context.cwd,
      scope: context.scope,
      agents,
      lockfile: true,
      telemetry: false,
      onWarning: (warning: { message?: string }) => {
        context.warnings.push(warning.message ?? JSON.stringify(warning));
      },
    });
    const problem = result.failed.find((failure) => failure.skill === skill);
    if (problem !== undefined) message = problem.message;
    else if (result.notFound.includes(skill)) message = "the library found no installed copy to remove";
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  return groups.map((group) => {
    const left = group.entries.find((entry) => lstatSafe(entry.path) !== undefined);
    if (left !== undefined) return message ?? `the library left ${left.path} in place`;
    return undefined;
  });
}
