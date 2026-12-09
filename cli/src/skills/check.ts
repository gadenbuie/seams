/**
 * `skills check` and `skills update`: compare the installed skill copies with
 * the skills bundled in the running package, and bring the safe ones up to
 * date.
 *
 * The sources of truth are seams' own metadata (`.agents/seams-skills.json`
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
 * Update replaces only `outdated` and `missing` copies: those destinations
 * are exactly the ones that are absent or still byte-identical to what seams
 * last wrote, so no user edit can be lost.
 *
 * Update also backfills the required shared skills, every bundled foundation
 * skill except `seams-adopt`, when an installation with recorded skills lacks
 * one (seams#039g, proposals 0011 and 0015). The destinations come from the installation's
 * existing records, one per recorded agent, all under one install mode, so
 * the backfill never invents a destination, never detects a new agent, and
 * never installs an unselected group's skills. The
 * recorded selection (`groups`) is neither read nor rewritten: absence stays
 * absence, and a recorded selection stays exactly what it says. At each
 * destination the backfill reuses the same preflight: a byte-identical copy
 * is adopted without writing files, a modified or divergent copy is kept for
 * manual reconciliation, and only an absent destination is installed.
 *
 * Update also adopts `adoptable`
 * copies: the destination is recorded in the metadata, no file is written
 * and the library is never called for it, and only when the destination
 * already classifies `ok` under the mode being recorded (the record's own
 * mode, or the first mode that fits the on-disk layout when there is no
 * record), so an adoption never sets up a later rewrite of the copy.
 * `modified`, `unmanaged`, and
 * `divergent` copies are never passed to the library (it would silently
 * overwrite them; spike-verified); they are reported for manual
 * reconciliation with the paths of both versions. Deleting files is not
 * part of a normal update; it happens only to an unmodified copy of a
 * retired skill, and only when the user agreed. Seams metadata is rewritten only after the library resolves, so a
 * partial write surfaces as `modified` or `missing` on the next check.
 */
import { existsSync, readdirSync, realpathSync, rmSync } from "node:fs";
import path from "node:path";
import { bundledSkillsDir, skillGroupsIn } from "./bundled.ts";
import { skillFolderHash } from "./hash.ts";
import {
  agentSkillsDir,
  isSupportedAgent,
  library,
  lstatSafe,
  skillDestination,
  SUPPORTED_AGENTS,
  UnsupportedAgentError,
  upsertRecord,
  versionOf,
} from "./install.ts";
import type { AgentId, InstallMode, Scope } from "./install.ts";
import type { SkillDestination } from "./install.ts";
import { PACKAGE_NAME, packageVersion, readSkillsMeta, seamsSkillsMetaPath, writeSkillsMeta } from "./meta.ts";
import type { SkillsMeta, SkillRecord } from "./meta.ts";

type SkillsLibrary = Awaited<ReturnType<typeof library>>;
type SkillSource = Awaited<ReturnType<SkillsLibrary["resolveSource"]>>;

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
 * Why update selected a copy: it is outdated, missing, or adoptable, or it is
 * a required shared skill an installation's records lack.
 */
export type UpdateReason = "outdated" | "missing" | "adoptable" | "required";

/**
 * The skills update backfills when an installation's records lack them: the
 * foundation skills of the bundle update reads from, except `seams-adopt`,
 * which runs once and a project-scope install leaves out on purpose.
 */
function requiredSharedSkills(sourceDir: string): string[] {
  return [...skillGroupsIn(sourceDir)]
    .filter(([name, group]) => group === "foundation" && name !== "seams-adopt")
    .map(([name]) => name);
}

/** Why adoption waits: the record holds an older hash for the skill. */
const ADOPT_RECONCILE_DETAIL =
  "the recorded copy of this skill is not at the bundled version; reconcile it first";
/** Why adoption waits: no install mode fits the copy's on-disk layout. */
const ADOPT_LAYOUT_DETAIL =
  "the copy's layout does not match the install mode seams would record; run seams skills install to convert it";

/**
 * The install mode an adoption of `skill` would record, or undefined when no
 * candidate mode fits. Adoption writes no files, so the destination must
 * already classify as `ok` under the mode being recorded: a record whose
 * mode does not match the on-disk layout would relabel the copy `missing` on
 * the next check and let a later update rewrite it, the opposite of
 * adoption's no-write promise. A record's own mode governs when one exists;
 * otherwise the first mode that fits every adoptable destination of the
 * skill in this run is chosen, so the one-mode-per-skill record stays
 * consistent across the agents adopted together. `assumeEqual` names real
 * paths a plan already refreshes: a dry run judges the post-refresh layout,
 * counting the refreshed content as the directory equal to the bundle it
 * will be, the same assumption its hash guard makes.
 */
async function adoptionMode(
  cwd: string,
  scope: Scope,
  skill: string,
  adoptable: readonly UpdateTarget[],
  facts: { hash: string },
  recordMode: InstallMode | undefined,
  assumeEqual?: ReadonlySet<string>,
): Promise<InstallMode | undefined> {
  const candidates: readonly InstallMode[] = recordMode === undefined ? ["copy", "symlink"] : [recordMode];
  for (const mode of candidates) {
    let fits = true;
    for (const target of adoptable) {
      const destination = await skillDestination(cwd, scope, mode, target.agent, skill);
      let ok: boolean;
      if (assumeEqual !== undefined && assumeEqual.has(realpathSafe(destination.content))) {
        // The content path is one this plan refreshes, so after the refresh
        // it is a directory equal to the bundle. Only the link side is left
        // to judge, as it is now, the way the real run will see it.
        const linkKind: LinkKind = destination.link === undefined ? "none" : pathKind(destination.link);
        const link = destination.link !== undefined && linkKind === "directory"
          ? folderFacts(destination.link, facts.hash)
          : { relation: "n/a" as const, hash: undefined };
        ok = DESTINATION_TABLE[`directory|${linkKind}|equal|${link.relation}`]?.basis === "equal";
      } else {
        ok = classifyRecorded(mode, destination, facts.hash, facts).state === "ok";
      }
      if (!ok) {
        fits = false;
        break;
      }
    }
    if (fits) return mode;
  }
  return undefined;
}

/** One (skill, agent) copy update, planned (dry run) or executed. */
export interface UpdateTarget {
  skill: string;
  agent: AgentId;
  reason: UpdateReason;
  /** `planned` in a dry run, or `skipped` when the plan itself declines; the outcome otherwise. */
  action: "planned" | "updated" | "adopted" | "skipped" | "failed";
  /** The destination path the update refers to. */
  path: string;
  /** The bundled copy the update installs from. */
  sourcePath: string;
  /** The library's diagnostic code, for failures. */
  code?: string;
  /** A skip reason or failure message. */
  detail?: string;
}

export interface UpdateOptions extends CheckOptions {
  dryRun?: boolean;
  /**
   * Retired skills whose unmodified copies the caller agreed to remove. Any
   * other retired copy is left in place and reported.
   */
  removeRetired?: string[];
}

/**
 * The skills seams retired, each with what took over its guidance
 * (proposals 0014 and 0015). The running package no longer bundles them, so
 * update never refreshes a copy of one; it removes an unmodified copy only
 * when the caller agreed.
 */
export const RETIRED_SKILLS: Readonly<Record<string, string>> = {
  "seams-document": "seams-quickstart",
  "seams-reconcile": "seams-review",
  "seams-shape": "seams-plan and seams-route",
};

/** One installed copy of a retired skill that update removed or left in place. */
export interface RetiredCopy {
  skill: string;
  agent: AgentId;
  /** The agent's path to the copy. */
  path: string;
  /** What took over the retired skill's guidance. */
  replacement: string;
  /**
   * `removed`: the copy and its record are gone. `planned`: a dry run would
   * remove it. `reported`: left in place, because nobody agreed to remove it.
   */
  action: "removed" | "planned" | "reported";
  /** The command that removes a copy left in place. */
  command?: string;
}

export interface UpdateReport {
  scope: Scope;
  agents: AgentId[];
  dryRun: boolean;
  /** The bundled skills directory updated from. */
  source: string;
  metaPath: string;
  /** The library's warnings during the update. */
  warnings: string[];
  /** The planned or executed updates. */
  targets: UpdateTarget[];
  /**
   * The copies update left alone, with the paths of both versions:
   * modified, unmanaged, and divergent copies, and missing ones the running
   * package cannot repair. Adoptable copies are never here: they became
   * adoption targets.
   */
  kept: CheckEntry[];
  /**
   * Unmodified copies of retired skills: removed when the caller agreed,
   * otherwise left in place and reported with the command that removes them.
   * A modified copy of a retired skill is in `kept` instead.
   */
  retired: RetiredCopy[];
  /**
   * The classification update started from, as `skills check` reports it.
   * Copies that were not selected are unchanged.
   */
  entries: CheckEntry[];
  /** True when seams metadata was rewritten with the new hashes. */
  metaUpdated: boolean;
}

/** One planned backfill destination for a required shared skill. */
interface BackfillItem {
  agent: AgentId;
  /** True when the destination already holds a byte-identical copy: the record is written, no file is. */
  adopt: boolean;
  target: UpdateTarget;
}

/**
 * Plan one required shared skill's backfill: one destination per recorded
 * agent the run considers, minus the agents an untracked copy already covers,
 * all under one install mode. The single mode keeps the record honest — the
 * metadata records one mode per skill, so mixed-mode destinations would leave
 * every record but the last describing its copy wrongly.
 *
 * The mode is the one most recorded (agent, mode) pairs use, so the backfill
 * follows the installation's own convention; a tie prefers copy mode, the
 * library's default. When a mode would exclude agents whose destination holds
 * a differing copy, the mode that excludes fewer agents wins; an excluded
 * agent's copy is reported for manual reconciliation instead of recorded,
 * because recording it would mislabel the copy under the record's one mode.
 */
async function planRequiredBackfill(
  classification: Classification,
  skills: Record<string, SkillRecord>,
  skill: string,
  facts: { hash: string; version?: string },
  dryRun: boolean,
): Promise<{ mode: InstallMode; items: BackfillItem[]; kept: CheckEntry[] }> {
  const items: BackfillItem[] = [];
  const kept: CheckEntry[] = [];
  // Agents the classification already reports for the skill are covered:
  // their copies were found untracked, and this run's adoption or
  // reconciliation already decided what happens to them.
  const covered = new Set(
    classification.entries.filter((entry) => entry.skill === skill).map((entry) => entry.agent),
  );
  const candidates = new Set<AgentId>();
  const modeCounts: Record<InstallMode, number> = { copy: 0, symlink: 0 };
  for (const [name, record] of Object.entries(skills)) {
    if (name === skill) continue;
    for (const agent of record.agents) {
      if (!isSupportedAgent(agent) || !classification.agents.includes(agent)) continue;
      modeCounts[record.mode] += 1;
      if (!covered.has(agent)) candidates.add(agent);
    }
  }
  if (candidates.size === 0) return { mode: "copy", items, kept };

  const order: InstallMode[] =
    modeCounts.copy >= modeCounts.symlink ? ["copy", "symlink"] : ["symlink", "copy"];
  let mode = order[0];
  let fewestProtected = Number.POSITIVE_INFINITY;
  for (const candidate of order) {
    let protectedCount = 0;
    for (const agent of candidates) {
      const destination = await skillDestination(
        classification.cwd,
        classification.scope,
        candidate,
        agent,
        skill,
      );
      const { state } = classifyRecorded(candidate, destination, facts.hash, facts);
      if (state === "modified" || state === "divergent") protectedCount += 1;
    }
    if (protectedCount < fewestProtected) {
      mode = candidate;
      fewestProtected = protectedCount;
      if (protectedCount === 0) break;
    }
  }

  for (const agent of candidates) {
    const destination = await skillDestination(
      classification.cwd,
      classification.scope,
      mode,
      agent,
      skill,
    );
    const { state, installedHash } = classifyRecorded(mode, destination, facts.hash, facts);
    if (state === "modified" || state === "divergent") {
      // A differing copy at the destination is never touched and is reported
      // for manual reconciliation, like any other protected copy.
      const entry: CheckEntry = {
        skill: skill,
        agent,
        state,
        path: destination.target,
        bundledHash: facts.hash,
        bundledPath: path.join(classification.sourceDir, skill),
        note: "the required shared skill was not added; reconcile this copy first",
      };
      if (installedHash !== undefined) entry.installedHash = installedHash;
      kept.push(entry);
      continue;
    }
    items.push({
      agent,
      adopt: state === "ok",
      target: {
        skill: skill,
        agent,
        reason: "required",
        action: dryRun ? "planned" : state === "ok" ? "adopted" : "updated",
        path: destination.target,
        sourcePath: path.join(classification.sourceDir, skill),
      },
    });
  }
  return { mode, items, kept };
}

/**
 * `skills update`: bring `outdated` and `missing` copies up to date with the
 * skills bundled in the running package, and adopt `adoptable` copies by
 * recording their destinations in the metadata without writing files. An
 * adoption happens only when the destination already classifies `ok` under
 * the mode being recorded, so the copy lands `ok` and nothing is rewritten;
 * otherwise the adoption is skipped with a reason. Modified, unmanaged, and
 * divergent copies are left alone and listed for manual reconciliation.
 * An installation with recorded skills but no record for a required shared
 * skill gains that skill at destinations its records already use; nothing
 * else is added and the recorded selection is never changed.
 * Deleting files is not part of a normal update: only an unmodified copy of
 * a retired skill named in `removeRetired`, which the user agreed to, is
 * removed. With `dryRun`, nothing is written at all, and the plan
 * applies the same adoption guards the real run does.
 */
export async function updateSkills(options: UpdateOptions): Promise<UpdateReport> {
  const classification = await classifySkills(options);
  const { cwd, meta: recordedMeta, bundled, source, entries } = classification;
  const dryRun = options.dryRun === true;
  const warnings: string[] = [];

  // Select the update candidates and mark everything else that is not ok for
  // manual reconciliation. A `missing` skill the running package no longer
  // bundles cannot be reinstalled; it is kept with a note, never guessed at.
  const targets: UpdateTarget[] = [];
  const kept: CheckEntry[] = [];
  const retired: RetiredCopy[] = [];
  const removeRetired = new Set(options.removeRetired ?? []);
  for (const entry of entries) {
    const bundledFacts = bundled.get(entry.skill);
    // A retired skill: an unmodified recorded copy (or a record whose copy is
    // already gone) is removed only when the caller agreed, and reported
    // otherwise. Any other copy differs from what seams installed, or seams
    // never recorded it, so it stays for the user to remove.
    const replacement = bundledFacts === undefined ? RETIRED_SKILLS[entry.skill] : undefined;
    if (replacement !== undefined) {
      if (entry.state === "ok" || entry.state === "missing") {
        const agreed = removeRetired.has(entry.skill);
        retired.push({
          skill: entry.skill,
          agent: entry.agent,
          path: entry.path,
          replacement,
          action: agreed ? (dryRun ? "planned" : "removed") : "reported",
          ...(agreed ? {} : { command: `seams skills update --scope ${classification.scope}` }),
        });
      } else {
        entry.note =
          `retired and replaced by ${replacement}; this copy is not the one seams installed, ` +
          "so it stays until you remove it";
        kept.push(entry);
      }
      continue;
    }
    if (entry.state === "adoptable") {
      targets.push({
        skill: entry.skill,
        agent: entry.agent,
        reason: "adoptable",
        action: dryRun ? "planned" : "adopted",
        path: entry.path,
        sourcePath: path.join(classification.sourceDir, entry.skill),
      });
      continue;
    }
    if (entry.state === "outdated" || (entry.state === "missing" && bundledFacts !== undefined)) {
      targets.push({
        skill: entry.skill,
        agent: entry.agent,
        reason: entry.state,
        action: dryRun ? "planned" : "updated",
        path: entry.path,
        sourcePath: path.join(classification.sourceDir, entry.skill),
      });
      continue;
    }
    if (entry.state === "ok") continue;
    if (entry.state === "missing") {
      entry.note = "not bundled with the running package; cannot repair";
    }
    kept.push(entry);
  }

  // The required shared skills: an installation with skill records but no
  // record for one of them gains exactly that skill, at destinations its
  // existing records already use — one per recorded agent the run considers,
  // all under one install mode, so the backfill never invents a destination,
  // never detects a new agent, and never installs another unrecorded skill.
  // The recorded selection is never read or rewritten, so a pre-group
  // installation keeps its absence and a recorded selection keeps exactly its
  // groups. An installation with no recorded skills gains nothing, and so
  // does one the running package's bundle cannot supply the skill for.
  const recordedNames = Object.keys(recordedMeta?.skills ?? {});
  const backfills = new Map<
    string,
    { mode: InstallMode; items: BackfillItem[]; facts: { hash: string; version?: string } }
  >();
  for (const required of requiredSharedSkills(classification.sourceDir)) {
    const facts = bundled.get(required);
    if (facts === undefined || recordedNames.length === 0) continue;
    if (recordedMeta?.skills[required] !== undefined) continue;
    const plan = await planRequiredBackfill(classification, recordedMeta?.skills ?? {}, required, facts, dryRun);
    if (plan.items.length > 0) backfills.set(required, { mode: plan.mode, items: plan.items, facts });
    targets.push(...plan.items.map((item) => item.target));
    kept.push(...plan.kept);
  }

  const report: UpdateReport = {
    scope: classification.scope,
    agents: classification.agents,
    dryRun,
    source: classification.sourceDir,
    metaPath: classification.metaPath,
    warnings,
    targets,
    kept,
    retired,
    entries,
    metaUpdated: false,
  };

  // Adoption is decided per skill, because the record holds one mode per
  // skill: every adoptable destination of the skill must fit the one mode
  // chosen for it.
  const adoptableBySkill = new Map<string, UpdateTarget[]>();
  for (const target of targets) {
    if (target.reason !== "adoptable") continue;
    const group = adoptableBySkill.get(target.skill) ?? [];
    group.push(target);
    adoptableBySkill.set(target.skill, group);
  }

  // A dry run is the preflight alone: no library call, no metadata write.
  // Its plan is what the real run would do, so the adoption guards run here
  // too. Both guards count a refresh this plan makes as already done, because
  // the real run refreshes before it adopts: the hash guard treats a skill
  // with a planned refresh as recorded at the bundled hash, and the layout
  // guard treats the paths the refresh rewrites as already matching the
  // bundle. A refresh that fails in the real run makes the real run skip the
  // adoption instead, which is an outcome a plan cannot promise anyway.
  if (dryRun) {
    const refreshed = new Set(
      targets
        .filter((target) => target.reason === "outdated" || target.reason === "missing")
        .map((target) => target.skill),
    );
    // The real paths this plan refreshes: one entry per refresh target's
    // content path, so the layout guard can judge the post-refresh world.
    const refreshedContent = new Set<string>();
    for (const target of targets) {
      if (target.reason !== "outdated" && target.reason !== "missing") continue;
      const record = recordedMeta?.skills[target.skill];
      if (record === undefined) continue; // refresh targets are recorded skills
      const destination = await skillDestination(
        cwd,
        classification.scope,
        record.mode,
        target.agent,
        target.skill,
      );
      refreshedContent.add(realpathSafe(destination.content));
    }
    for (const [skill, group] of adoptableBySkill) {
      const facts = bundled.get(skill);
      if (facts === undefined) continue; // adoptable implies a bundled counterpart
      const record = recordedMeta?.skills[skill];
      if (record !== undefined && record.hash !== facts.hash && !refreshed.has(skill)) {
        for (const target of group) {
          Object.assign(target, { action: "skipped" as const, detail: ADOPT_RECONCILE_DETAIL });
        }
        continue;
      }
      const mode = await adoptionMode(
        cwd,
        classification.scope,
        skill,
        group,
        facts,
        // The backfill's one mode also governs the skill's adopted copies, so
        // every record the run writes agrees on it.
        backfills.get(skill)?.mode ?? record?.mode,
        refreshedContent,
      );
      if (mode === undefined) {
        for (const target of group) {
          Object.assign(target, { action: "skipped" as const, detail: ADOPT_LAYOUT_DETAIL });
        }
      }
    }
    return report;
  }

  const lib = await library();
  const now = new Date().toISOString();
  let metaDirty = false;
  // Adoption may be the only thing this update does (a scope whose metadata
  // file was lost but whose copies are intact), so the record starts from an
  // empty file in that case, the same way install does.
  const meta: SkillsMeta = recordedMeta ?? {
    schemaVersion: 1 as const,
    package: PACKAGE_NAME,
    packageVersion: packageVersion(),
    scope: classification.scope,
    skills: {},
  };

  // Retired skills the caller agreed to remove: delete each unmodified copy,
  // then drop the agent from the record, and the record once no agent is left.
  // A shared canonical folder (symlink mode) goes only with the last agent.
  for (const copy of retired) {
    if (copy.action !== "removed") continue;
    const record = meta.skills[copy.skill];
    if (record === undefined) continue;
    const destination = await skillDestination(cwd, classification.scope, record.mode, copy.agent, copy.skill);
    const remaining = record.agents.filter((agent) => agent !== copy.agent);
    if (destination.link !== undefined) rmSync(destination.link, { recursive: true, force: true });
    if (record.mode === "copy" || remaining.length === 0) {
      rmSync(destination.content, { recursive: true, force: true });
    }
    if (remaining.length === 0) delete meta.skills[copy.skill];
    else record.agents = remaining;
    metaDirty = true;
  }

  // One library call per (agent, install mode); the metadata records one mode
  // per skill, so the groups can never mix modes. Adoptable targets never
  // reach the library: adoption records the destination and writes no files,
  // while the library would rewrite the copy.
  const groups = new Map<string, { agent: AgentId; mode: InstallMode; names: string[] }>();
  for (const target of targets) {
    if (target.reason === "adoptable") continue;
    const record = meta.skills[target.skill];
    if (record === undefined) continue; // candidates are recorded skills
    const key = `${record.mode}\0${target.agent}`;
    const group = groups.get(key) ?? { agent: target.agent, mode: record.mode, names: [] };
    group.names.push(target.skill);
    groups.set(key, group);
  }

  const byAgentSkill = new Map(targets.map((target) => [`${target.skill}\0${target.agent}`, target]));
  for (const group of groups.values()) {
    const mark = (name: string, patch: Partial<UpdateTarget>): void => {
      const target = byAgentSkill.get(`${name}\0${group.agent}`);
      if (target !== undefined) Object.assign(target, patch);
    };
    let result;
    try {
      result = await lib.installSkills(source, {
        cwd,
        scope: classification.scope,
        mode: group.mode,
        agents: [group.agent],
        skills: group.names,
        telemetry: false,
        lockfile: true,
        duplicates: "error",
        symlinks: "reject",
        onWarning: (warning: { message?: string }) => {
          warnings.push(warning.message ?? JSON.stringify(warning));
        },
      });
    } catch (error) {
      // A whole-call error is thrown before any write: these destinations
      // stayed as they were. Report them failed and let the other groups run.
      const code = (error as { code?: string }).code;
      const message = error instanceof Error ? error.message : String(error);
      for (const name of group.names) mark(name, { action: "failed", code, detail: message });
      continue;
    }
    const reported = new Set<string>();
    for (const entry of result.installed ?? []) {
      if (entry.agent !== group.agent) continue;
      reported.add(entry.skill);
      const bundledFacts = bundled.get(entry.skill);
      mark(entry.skill, { action: "updated", path: entry.path });
      if (bundledFacts === undefined) continue;
      if (upsertRecord(meta, entry.skill, bundledFacts, group.agent, group.mode, now)) {
        metaDirty = true;
      }
    }
    for (const entry of result.skipped ?? []) {
      if (entry.agent !== group.agent) continue;
      reported.add(entry.skill);
      mark(entry.skill, { action: "skipped", detail: entry.reason });
    }
    for (const entry of result.failed ?? []) {
      if (entry.agent !== group.agent) continue;
      reported.add(entry.skill);
      mark(entry.skill, { action: "failed", code: entry.code, detail: entry.message });
    }
    for (const name of group.names) {
      if (!reported.has(name)) {
        mark(name, {
          action: "failed",
          code: "SKILLS_INSTALL_UNREPORTED",
          detail: "The library reported no outcome for this target.",
        });
      }
    }
  }

  // Adoption: an adoptable copy is byte-identical to the bundled copy, so
  // recording the destination in the metadata is the whole adoption; no
  // skill file is written and the library is never called. Two guards keep
  // the record honest. The hash guard: when another agent's recorded copy is
  // still at an older hash, recording this agent at the bundled hash would
  // relabel that copy as modified and take away its repair path (this run
  // may just have refreshed it). The layout guard (`adoptionMode`): the
  // destination must already classify `ok` under the mode being recorded,
  // so adoption never sets up a later rewrite of the copy.
  for (const [skill, group] of adoptableBySkill) {
    const facts = bundled.get(skill);
    if (facts === undefined) continue; // adoptable implies a bundled counterpart
    const record = meta.skills[skill];
    if (record !== undefined && record.hash !== facts.hash) {
      for (const target of group) {
        Object.assign(target, { action: "skipped" as const, detail: ADOPT_RECONCILE_DETAIL });
      }
      continue;
    }
    const mode = await adoptionMode(
      cwd,
      classification.scope,
      skill,
      group,
      facts,
      // The backfill's one mode also governs the skill's adopted copies, so
      // every record the run writes agrees on it.
      backfills.get(skill)?.mode ?? record?.mode,
    );
    if (mode === undefined) {
      for (const target of group) {
        Object.assign(target, { action: "skipped" as const, detail: ADOPT_LAYOUT_DETAIL });
      }
      continue;
    }
    for (const target of group) {
      if (upsertRecord(meta, skill, facts, target.agent, mode, now)) {
        metaDirty = true;
      }
    }
  }

  // The required shared skills: install each where the destination is absent,
  // adopt it where a byte-identical copy already sits, and record it only
  // after the writes it depends on resolved, so metadata still follows
  // successful writes. Every destination shares the plan's one mode, so the
  // record describes every copy it names, and no skill other than
  // the required shared skills is added.
  for (const [required, backfill] of backfills) {
    const docFacts = backfill.facts;
    for (const item of backfill.items) {
      if (item.adopt) {
        if (upsertRecord(meta, required, docFacts, item.agent, backfill.mode, now)) {
          metaDirty = true;
        }
        continue;
      }
      let result;
      try {
        result = await lib.installSkills(source, {
          cwd,
          scope: classification.scope,
          mode: backfill.mode,
          agents: [item.agent],
          skills: [required],
          telemetry: false,
          lockfile: true,
          duplicates: "error",
          symlinks: "reject",
          onWarning: (warning: { message?: string }) => {
            warnings.push(warning.message ?? JSON.stringify(warning));
          },
        });
      } catch (error) {
        // A whole-call error is thrown before any write: the destination
        // stayed as it was. Report it failed like any other failed update.
        const code = (error as { code?: string }).code;
        const message = error instanceof Error ? error.message : String(error);
        Object.assign(item.target, { action: "failed", code, detail: message });
        continue;
      }
      const installed = (result.installed ?? []).find((entry) =>
        entry.agent === item.agent && entry.skill === required
      );
      const skipped = (result.skipped ?? []).find((entry) =>
        entry.agent === item.agent && entry.skill === required
      );
      const failed = (result.failed ?? []).find((entry) =>
        entry.agent === item.agent && entry.skill === required
      );
      if (installed !== undefined) {
        Object.assign(item.target, { action: "updated", path: installed.path });
        if (upsertRecord(meta, required, docFacts, item.agent, backfill.mode, now)) {
          metaDirty = true;
        }
      } else if (skipped !== undefined) {
        Object.assign(item.target, { action: "skipped", detail: skipped.reason });
      } else if (failed !== undefined) {
        Object.assign(item.target, { action: "failed", code: failed.code, detail: failed.message });
      } else {
        Object.assign(item.target, {
          action: "failed",
          code: "SKILLS_INSTALL_UNREPORTED",
          detail: "The library reported no outcome for this target.",
        });
      }
    }
  }

  if (metaDirty) {
    meta.packageVersion = packageVersion();
    writeSkillsMeta(cwd, classification.scope, meta);
    report.metaUpdated = true;
  }
  return report;
}
