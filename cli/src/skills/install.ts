/**
 * `skills install`: install the skills bundled with the running package,
 * through the `skills` library, into a project or the user's global scope.
 *
 * The library does the writes (remove-then-copy, never atomic) and keeps its
 * own lock file. Everything the library cannot do is seams' job here
 * (seams#sn2t, spike-verified against skills@1.9.0):
 *
 * - Never call the library without an explicit `agents` array: with nothing
 *   detected it targets every supported agent and creates their directories.
 * - Preflight: seams computes each (skill, agent) destination for its
 *   supported allowlist (claude-code, codex, pi), hashes any existing copy,
 *   and passes to the library only the skills whose destinations are missing
 *   or byte-identical to the bundled copy. A modified copy is never passed to
 *   the library (the library would silently overwrite it); it is reported as
 *   `skipped (modified)`. A byte-identical copy is `unchanged`; the library
 *   would silently rewrite it.
 * - A byte-identical copy that was never recorded is adopted: its destination
 *   is recorded in the seams metadata, and no file is written. A skill
 *   already recorded at an older hash is not adopted into (one hash per
 *   skill): its identical copy stays adoptable for `skills update`, and the
 *   unchanged target carries a reason saying the copy was not recorded.
 * - Dry run is the preflight alone: it prints what would be written and
 *   changes nothing.
 * - Whole-call library errors (unknown agent id, unknown skill, missing
 *   source) throw before any write; per-target failures do not stop the run.
 *   A selected skill whose record has a different install mode stops the
 *   run the same way: the metadata records one mode per skill, and mixing
 *   modes would corrupt the record and misreport installation state.
 * - Seams metadata is written only after the library resolves, so an
 *   interrupted write never looks like a successful install: `skills check`
 *   reports the copy as `modified` or `missing` and `skills update` repairs
 *   it.
 */
import { lstatSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { bundledSkillsDir, canonicalSkillName, shortSkillName } from "./bundled.ts";
import { skillFolderHash } from "./hash.ts";
import {
  expandSkillGroups,
  normalizeSkillGroups,
  SKILL_GROUP_NAMES,
} from "./skillGroups.ts";
import {
  PACKAGE_NAME,
  packageVersion,
  readSkillsMeta,
  seamsSkillsMetaPath,
  writeSkillsMeta,
} from "./meta.ts";
import type { InstallMode, Scope, SkillRecord, SkillsMeta } from "./meta.ts";

export type { InstallMode, Scope };

/**
 * The agents whose destinations seams computes itself. The library's
 * AgentInfo is exact for this trio; placement for other agents is not, and
 * an allowlist keeps `agents` explicit (seams#sn2t).
 */
export const SUPPORTED_AGENTS = ["claude-code", "codex", "pi"] as const;

export type AgentId = (typeof SUPPORTED_AGENTS)[number];

export function isSupportedAgent(id: string): id is AgentId {
  return (SUPPORTED_AGENTS as readonly string[]).includes(id);
}

/** An agent id outside the supported allowlist: a usage error. */
export class UnsupportedAgentError extends Error {
  readonly unsupported: string[];
  constructor(unsupported: string[]) {
    super(
      `Unsupported agent: ${unsupported.join(", ")} (supported: ${SUPPORTED_AGENTS.join(", ")})`,
    );
    this.name = "UnsupportedAgentError";
    this.unsupported = unsupported;
  }
}

/** A skill name that is not bundled with the running package. */
export class UnknownSkillError extends Error {
  readonly valid: string[];
  constructor(unknown: string[], valid: string[]) {
    super(
      `Unknown skill: ${unknown.join(", ")}\n` +
        `Valid names: ${valid.map(shortSkillName).join(", ")} (the seams- prefix is optional)`,
    );
    this.name = "UnknownSkillError";
    this.valid = valid;
  }
}

/**
 * A selected skill is already recorded with a different install mode. The
 * metadata records one mode per skill, so an install that mixes modes would
 * corrupt the record and misreport installation state. Stopped before any
 * write.
 */
export class ModeMismatchError extends Error {
  readonly skills: { name: string; recorded: InstallMode; requested: InstallMode }[];
  constructor(skills: { name: string; recorded: InstallMode; requested: InstallMode }[]) {
    super(
      "A selected skill is recorded with a different install mode:\n" +
        skills
          .map(
            (s) =>
              `  ${s.name}: recorded ${s.recorded}, requested ${s.requested}`,
          )
          .join("\n") +
        "\nRe-run with the recorded mode, or remove the installed skill first.",
    );
    this.name = "ModeMismatchError";
    this.skills = skills;
  }
}

// The library module: imported lazily so the telemetry kill switch is in the
// environment before the library loads (the module captures the user's home
// directory at import time; env changes later have no effect). Reused by the
// check/update layer (check.ts) so the whole CLI shares one import.
type SkillsLibrary = typeof import("skills");
let libraryPromise: Promise<SkillsLibrary> | undefined;

export function library(): Promise<SkillsLibrary> {
  process.env.DISABLE_TELEMETRY = "1";
  libraryPromise ??= import("skills");
  return libraryPromise;
}

/** The parts of the library's AgentInfo that seams relies on. */
type AgentInfo = Awaited<ReturnType<SkillsLibrary["getSupportedAgents"]>>[number];

let agentInfoPromise: Promise<Map<string, AgentInfo>> | undefined;

/** AgentInfo for every supported agent, keyed by id. */
async function supportedAgentInfo(): Promise<Map<string, AgentInfo>> {
  agentInfoPromise ??= library().then((lib) => {
    const byId = new Map<string, AgentInfo>(lib.getSupportedAgents().map((agent) => [agent.id, agent]));
    const missing = SUPPORTED_AGENTS.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw new Error(
        `The skills library does not report placement for: ${missing.join(", ")}`,
      );
    }
    return byId;
  });
  return agentInfoPromise;
}

/** Where one (skill, agent) install lives on disk. */
export interface SkillDestination {
  /** The folder holding (or that would hold) the skill's content. */
  content: string;
  /** The symlink location for a non-universal agent in symlink mode. */
  link?: string;
  /** The path to report for the agent's copy: the link when one is used. */
  target: string;
}

/** The directory an agent's skills live in for `scope` (its own directory;
 * universal agents share the canonical `.agents`/`~/.agents` skills dir). */
export async function agentSkillsDir(
  cwd: string,
  scope: Scope,
  agent: AgentId,
): Promise<string> {
  const info = (await supportedAgentInfo()).get(agent);
  if (info === undefined) throw new UnsupportedAgentError([agent]);
  if (info.globalSkillsDir === null) {
    throw new Error(`The skills library reports no global skills directory for ${agent}.`);
  }
  return scope === "project"
    ? path.resolve(cwd, info.projectSkillsDir)
    : info.globalSkillsDir;
}

/**
 * The destination of one skill for one agent. In copy mode each agent gets its
 * own folder (universal agents share the canonical `.agents/skills`). In
 * symlink mode the content lives in the canonical `.agents/skills` and
 * non-universal agents (claude-code) get a symlink in their own directory.
 */
export async function skillDestination(
  cwd: string,
  scope: Scope,
  mode: InstallMode,
  agent: AgentId,
  skillName: string,
): Promise<SkillDestination> {
  const info = (await supportedAgentInfo()).get(agent);
  if (info === undefined) throw new UnsupportedAgentError([agent]);
  if (info.globalSkillsDir === null) {
    throw new Error(`The skills library reports no global skills directory for ${agent}.`);
  }
  const ownDir = scope === "project"
    ? path.resolve(cwd, info.projectSkillsDir)
    : info.globalSkillsDir;
  if (mode === "copy") {
    return { content: path.join(ownDir, skillName), target: path.join(ownDir, skillName) };
  }
  const canonical = scope === "project"
    ? path.resolve(cwd, ".agents", "skills")
    : path.join(homedir(), ".agents", "skills");
  const content = path.join(canonical, skillName);
  const link = info.universal ? undefined : path.join(ownDir, skillName);
  return { content, link, target: link ?? content };
}

/** lstat that returns undefined instead of throwing ENOENT. */
export function lstatSafe(target: string) {
  try {
    return lstatSync(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export type InstallAction =
  | "install"
  | "unchanged"
  | "skipped (modified)"
  | "skipped"
  | "failed";

/** One (skill, agent) outcome of an install. */
export interface InstallTarget {
  skill: string;
  agent: AgentId;
  action: InstallAction;
  /** The destination path the action refers to. */
  path: string;
  /** The skill-folder hash of the existing copy, when one exists. */
  hash?: string;
  /** Why the target was skipped, or why an unchanged copy was not recorded. */
  reason?: string;
  /** The library's diagnostic code, for failures. */
  code?: string;
}

export interface InstallOptions {
  /** Working directory; defaults to `process.cwd()`. */
  cwd?: string;
  scope: Scope;
  mode: InstallMode;
  /** Explicit agent selection; when omitted, agents are detected. */
  agents?: AgentId[];
  /** Skill names; combined with `groups` by union and deduplication. */
  skills?: string[];
  /**
   * The installation groups (`docs`, `workflow`) to select; their closure
   * expands to skill names at the selection point below. When neither
   * `groups` nor `skills` is given, every bundled skill is selected.
   */
  groups?: string[];
  /**
   * The groups the metadata records, for a caller that expands the groups
   * itself and passes the result as `skills`: `seams init` leaves
   * `seams-adopt` out of a project-scope selection, so it cannot hand the
   * groups to the union below. When omitted, the record follows `groups`
   * and the presence of `skills`, as the selection point derives it.
   */
  selectedGroups?: string[];
  /**
   * The directory to install from. Defaults to the skills bundled with the
   * running package; tests point it at a fixture directory so a v1 → v2
   * update can be exercised without repacking the package.
   */
  sourceDir?: string;
  dryRun?: boolean;
}

export interface InstallReport {
  scope: Scope;
  mode: InstallMode;
  /** The agents the install targeted. */
  agents: AgentId[];
  /** True when the agents came from detection rather than explicit selection. */
  detected: boolean;
  dryRun: boolean;
  /** The bundled skills directory installed from. */
  source: string;
  /** Where the seams skills metadata lives for this scope. */
  metaPath: string;
  /** Warnings reported by the library during the install. */
  warnings: string[];
  targets: InstallTarget[];
}

function uniqueInOrder<T>(values: T[]): T[] {
  return [...new Set(values)];
}

/**
 * The recorded groups after an install adds `selected` to `existing`.
 *
 * An install never removes a skill, so a selection can only grow: an
 * explicit-skill install adds to the recorded selection instead of erasing
 * it, and a group install unions with the groups already on disk. Absence
 * means a legacy full installation (see `SkillsMeta`), so a group install
 * keeps it full by recording both groups instead of narrowing it to the new
 * flags; an explicit-skill-only selection keeps the absence, because it
 * selects skills, not groups. The merged list always starts with the known
 * groups in the stable `SKILL_GROUP_NAMES` order, so equivalent selections
 * record the same metadata whatever order the installs happened in. A name
 * this CLI does not know (a hand-edited record, or one a newer seams wrote)
 * rides along after them: the merge runs after the skill folders are written,
 * so it must neither throw there nor drop the name silently.
 */
function mergeRecordedGroups(
  existing: string[] | undefined,
  selected: string[],
): string[] | undefined {
  if (existing === undefined) {
    if (selected.length === 0) return undefined;
    return stableGroupOrder([...SKILL_GROUP_NAMES, ...selected]);
  }
  return stableGroupOrder([...existing, ...selected]);
}

/** `groups` with the known names first, in the stable order, and duplicates
 * removed; unknown names keep their relative order after the known ones. */
function stableGroupOrder(groups: string[]): string[] {
  const unique = uniqueInOrder(groups);
  const known = SKILL_GROUP_NAMES.filter((name) => unique.includes(name));
  const unknown = unique.filter(
    (name) => !(SKILL_GROUP_NAMES as readonly string[]).includes(name),
  );
  return [...known, ...unknown];
}

/** Whether two recorded-group lists hold the same names in the same order. */
function sameGroups(a: string[] | undefined, b: string[] | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  return a.length === b.length && a.every((name, index) => name === b[index]);
}

/** The skill's own version, from SKILL.md frontmatter metadata. */
export function versionOf(source: SkillSource, name: string): string | undefined {
  const skill = source.skills.find((entry) => entry.name === name);
  const version = skill?.metadata?.version;
  return typeof version === "string" ? version : undefined;
}

type SkillSource = Awaited<ReturnType<SkillsLibrary["resolveSource"]>>;

/**
 * In symlink mode, classify what sits at the agent's link path. Returns null
 * when no link work is needed (the agent is universal, or the link path is
 * already a symlink); the caller combines that with the content state. A
 * real folder there (a copy-mode install, or a hand-copied skill) holds
 * content: when it differs from the bundled copy it must never reach the
 * library, which would replace it with a symlink and lose the changes. A
 * byte-identical real folder is converted to a symlink; a missing link is
 * created.
 */
function classifyLink(
  destination: SkillDestination,
  bundledHash: string,
): { action: "install" | "skipped (modified)"; hash?: string } | null {
  if (destination.link === undefined) return null;
  const link = lstatSafe(destination.link);
  if (link === undefined) return { action: "install" };
  if (link.isSymbolicLink()) return null;
  const hash = skillFolderHash(destination.link);
  if (hash !== bundledHash) return { action: "skipped (modified)", hash };
  return { action: "install" };
}

/** How an existing destination compares with the bundled copy. */
function classifyExisting(
  destination: SkillDestination,
  mode: InstallMode,
  bundledHash: string,
): { action: "install" | "unchanged" | "skipped (modified)"; hash?: string } {
  const existing = lstatSafe(destination.content);
  if (mode === "copy") {
    if (existing === undefined) return { action: "install" };
    // A symlinked copy in copy mode is not the copy the caller asked for;
    // install so the library replaces it with a real folder.
    if (existing.isSymbolicLink()) return { action: "install" };
    const hash = skillFolderHash(destination.content);
    if (hash !== bundledHash) return { action: "skipped (modified)", hash };
    return { action: "unchanged", hash };
  }
  // Symlink mode: every agent's content is the canonical folder, and a
  // non-universal agent additionally needs its link. No link work needed
  // means unchanged when the content matches, install when it is missing.
  const linkResult = classifyLink(destination, bundledHash);
  if (existing === undefined) return linkResult ?? { action: "install" };
  const hash = skillFolderHash(destination.content);
  if (hash !== bundledHash) return { action: "skipped (modified)", hash };
  return linkResult ?? { action: "unchanged", hash };
}

/** Add `agent` to a skill's record, creating or updating it. Returns whether anything changed. */
export function upsertRecord(
  meta: SkillsMeta,
  name: string,
  facts: { hash: string; version?: string },
  agent: AgentId,
  mode: InstallMode,
  now: string,
): boolean {
  const existing: SkillRecord | undefined = meta.skills[name];
  if (existing === undefined) {
    meta.skills[name] = {
      hash: facts.hash,
      version: facts.version,
      agents: [agent],
      mode,
      installedAt: now,
      updatedAt: now,
    };
    return true;
  }
  const agents = SUPPORTED_AGENTS.filter(
    (id) => existing.agents.includes(id) || id === agent,
  );
  const changed =
    existing.hash !== facts.hash ||
    existing.version !== facts.version ||
    existing.mode !== mode ||
    agents.length !== existing.agents.length;
  if (!changed) return false;
  existing.hash = facts.hash;
  existing.version = facts.version;
  existing.agents = agents;
  existing.mode = mode;
  existing.updatedAt = now;
  return true;
}

/**
 * Install the bundled skills through the `skills` library. See the module
 * header for the safety mechanism; nothing is written when `dryRun` is true.
 */
export async function installSkills(options: InstallOptions): Promise<InstallReport> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const lib = await library();
  const warnings: string[] = [];
  const targets: InstallTarget[] = [];

  let agents: AgentId[];
  let detected = false;
  if (options.agents !== undefined) {
    const unsupported = options.agents.filter((id) => !isSupportedAgent(id));
    if (unsupported.length > 0) throw new UnsupportedAgentError(unsupported);
    agents = uniqueInOrder(options.agents);
  } else {
    const found = await lib.detectAgents({ cwd });
    agents = uniqueInOrder(found.agents.map((a) => a.id).filter(isSupportedAgent));
    detected = true;
  }

  const sourceDir = options.sourceDir ?? bundledSkillsDir();
  // Throws before any write when the source directory is missing (seams#sn2t).
  const source = await lib.resolveSource(sourceDir);
  const available = source.skills.map((skill) => skill.name);
  // The single selection point: the group closures expand to skill names
  // here, explicit --skill names join them by union, and neither given means
  // every bundled skill. Explicit names keep the unknown-skill error.
  let selected: string[];
  if (options.groups !== undefined || options.skills !== undefined) {
    const fromGroups = options.groups === undefined ? [] : expandSkillGroups(options.groups);
    // A person may type a skill name without the `seams-` prefix; resolve
    // each name against the bundle before the unknown check, so every
    // caller (`seams skills install --skill`, and any caller passing names
    // through `skills`) accepts both spellings and the record keeps full
    // names.
    const requested = (options.skills ?? []).map((name) => canonicalSkillName(name, available));
    selected = uniqueInOrder([...fromGroups, ...requested]);
    const unknown = selected.filter((name) => !available.includes(name));
    if (unknown.length > 0) throw new UnknownSkillError(unknown, available);
  } else {
    selected = available;
  }

  /**
   * The groups this selection brings with it: exactly the selected flags,
   * both for a selection without group flags or explicit skills, and an
   * empty list for an explicit-skill-only custom selection. A caller that
   * expands the groups itself passes them as `selectedGroups` instead. The
   * merge with the recorded selection happens at the metadata write.
   */
  const recordedGroups =
    options.selectedGroups !== undefined
      ? normalizeSkillGroups(options.selectedGroups)
      : options.groups === undefined
        ? options.skills === undefined
          ? [...SKILL_GROUP_NAMES]
          : []
        : normalizeSkillGroups(options.groups);

  // The bundled copy's facts, for preflight comparison and the metadata record.
  const bundled = new Map<string, { hash: string; version?: string }>();
  for (const name of selected) {
    bundled.set(name, {
      hash: skillFolderHash(path.join(sourceDir, name)),
      version: versionOf(source, name),
    });
  }

  // The record for this scope, reused for the metadata update. Read before
  // preflight so a mode conflict stops the run before any write.
  const meta =
    readSkillsMeta(cwd, options.scope) ?? {
      schemaVersion: 1 as const,
      package: PACKAGE_NAME,
      packageVersion: packageVersion(),
      scope: options.scope,
      groups: recordedGroups,
      skills: {},
    };
  const mismatched = selected.flatMap((name) => {
    const recorded = meta.skills[name]?.mode;
    return recorded !== undefined && recorded !== options.mode
      ? [{ name, recorded, requested: options.mode }]
      : [];
  });
  if (mismatched.length > 0) throw new ModeMismatchError(mismatched);

  // Preflight: classify every (skill, agent) destination and collect, per
  // agent, the skills the library may write. Planned installs start as
  // provisional `install` targets and are updated with the library's actual
  // outcome (or a failure) after the call.
  const plannedByAgent = new Map<AgentId, string[]>();
  const targetIndex = new Map<string, InstallTarget>();
  for (const name of selected) {
    const facts = bundled.get(name);
    if (facts === undefined) continue;
    for (const agent of agents) {
      const destination = await skillDestination(cwd, options.scope, options.mode, agent, name);
      const { action, hash } = classifyExisting(destination, options.mode, facts.hash);
      const target: InstallTarget =
        hash === undefined
          ? { skill: name, agent, action, path: destination.target }
          : { skill: name, agent, action, path: destination.target, hash };
      targets.push(target);
      targetIndex.set(`${name}\0${agent}`, target);
      if (action === "install") {
        const names = plannedByAgent.get(agent) ?? [];
        names.push(name);
        plannedByAgent.set(agent, names);
      }
    }
  }

  const report: InstallReport = {
    scope: options.scope,
    mode: options.mode,
    agents,
    detected,
    dryRun: options.dryRun === true,
    source: sourceDir,
    metaPath: seamsSkillsMetaPath(cwd, options.scope),
    warnings,
    targets,
  };
  if (report.dryRun || agents.length === 0) return report;

  const now = new Date().toISOString();
  let metaDirty = false;

  // One library call per agent, passing only that agent's planned skills.
  for (const agent of agents) {
    const names = plannedByAgent.get(agent) ?? [];
    if (names.length === 0) continue;
    const mark = (name: string, action: InstallAction, patch: Partial<InstallTarget>): void => {
      const target = targetIndex.get(`${name}\0${agent}`);
      if (target !== undefined) Object.assign(target, { action, ...patch });
    };
    let result;
    try {
      result = await lib.installSkills(source, {
        cwd,
        scope: options.scope,
        mode: options.mode,
        agents: [agent],
        skills: names,
        telemetry: false,
        lockfile: true,
        duplicates: "error",
        symlinks: "reject",
        onWarning: (warning: { message?: string }) => {
          warnings.push(warning.message ?? JSON.stringify(warning));
        },
      });
    } catch (error) {
      // A whole-call error is thrown before any write: this agent's targets
      // stayed as they were. Report them failed and let the others proceed.
      const code = (error as { code?: string }).code;
      const message = error instanceof Error ? error.message : String(error);
      for (const name of names) {
        mark(name, "failed", { code, reason: message });
      }
      continue;
    }
    const reported = new Set<string>();
    for (const entry of result.installed ?? []) {
      if (entry.agent !== agent) continue;
      reported.add(entry.skill);
      const facts = bundled.get(entry.skill);
      mark(entry.skill, "install", { path: entry.path, hash: facts?.hash });
      if (facts === undefined) continue;
      if (upsertRecord(meta, entry.skill, facts, agent, options.mode, now)) metaDirty = true;
    }
    for (const entry of result.skipped ?? []) {
      if (entry.agent !== agent) continue;
      reported.add(entry.skill);
      mark(entry.skill, "skipped", { reason: entry.reason });
    }
    for (const entry of result.failed ?? []) {
      if (entry.agent !== agent) continue;
      reported.add(entry.skill);
      mark(entry.skill, "failed", { code: entry.code, reason: entry.message });
    }
    for (const name of names) {
      if (!reported.has(name)) {
        mark(name, "failed", {
          code: "SKILLS_INSTALL_UNREPORTED",
          reason: "The library reported no outcome for this target.",
        });
      }
    }
  }

  // Byte-identical copies that were never recorded (installed by hand or by
  // an earlier run that could not write metadata) count as installed. The
  // guard keeps the one-hash-per-skill record honest: when the skill is
  // already recorded at an older hash (another agent's copy is outdated),
  // recording this agent at the bundled hash would relabel that copy as
  // modified and take away its repair path. The identical copy then stays
  // adoptable instead, and `skills update` adopts it once the record catches
  // up with the running bundle; the declined target says so, so the output
  // matches the metadata.
  for (const target of targets) {
    if (target.action !== "unchanged") continue;
    const facts = bundled.get(target.skill);
    if (facts === undefined) continue;
    const record = meta.skills[target.skill];
    if (record !== undefined && record.hash !== facts.hash) {
      target.reason =
        "identical copy not recorded: the recorded copy of this skill is at an older version; run seams skills update";
      continue;
    }
    if (upsertRecord(meta, target.skill, facts, target.agent, options.mode, now)) metaDirty = true;
  }

  // The selection rides with the metadata: merge this install's groups into
  // what the record already holds, and write the merged value when the run
  // wrote metadata anyway or the record already describes installed skills.
  // An install that records nothing leaves the metadata file alone, so a
  // failed run in a fresh project never leaves a selection with no records.
  const mergedGroups = mergeRecordedGroups(meta.groups, recordedGroups);
  if (
    !sameGroups(meta.groups, mergedGroups) &&
    (metaDirty || Object.keys(meta.skills).length > 0)
  ) {
    meta.groups = mergedGroups;
    metaDirty = true;
  }

  if (metaDirty) writeSkillsMeta(cwd, options.scope, meta);
  return report;
}

export type InstallationState =
  | "installed"
  | "missing"
  | "modified"
  | "not-installed"
  | "unmanaged";

/** A bundled skill's installation state in one scope, for `skills list`. */
export interface InstallationStatus {
  state: InstallationState;
  /** Where the copy was looked for, when one is relevant. */
  path?: string;
  /** The hash of the on-disk copy, when one exists. */
  hash?: string;
}

/**
 * The installation state of each named skill in one scope, from the seams
 * metadata and the hash of each installed copy: `installed`, `missing`
 * (recorded but the copy is gone), `modified` (recorded hash differs),
 * `unmanaged` (a copy exists that seams never recorded), or `not-installed`.
 */
export async function installationStatuses(
  cwd: string,
  scope: Scope,
  names: string[],
): Promise<Map<string, InstallationStatus>> {
  const meta = readSkillsMeta(path.resolve(cwd), scope);
  const statuses = new Map<string, InstallationStatus>();
  for (const name of names) {
    const record = meta?.skills[name];
    if (record !== undefined) {
      let status: InstallationStatus | undefined;
      let path: string | undefined;
      for (const agent of record.agents) {
        if (!isSupportedAgent(agent)) continue;
        const destination = await skillDestination(cwd, scope, record.mode, agent, name);
        path ??= destination.target;
        const existing = lstatSafe(destination.content);
        if (existing === undefined || (record.mode === "copy" && existing.isSymbolicLink())) {
          status = { state: "missing", path: destination.target };
          break;
        }
        if (destination.link !== undefined && !lstatSafe(destination.link)?.isSymbolicLink()) {
          status = { state: "missing", path: destination.link };
          break;
        }
        const hash = skillFolderHash(destination.content);
        if (hash !== record.hash) {
          status = { state: "modified", path: destination.target, hash };
          break;
        }
      }
      if (status !== undefined) statuses.set(name, status);
      else if (path !== undefined) statuses.set(name, { state: "installed", path });
      else statuses.set(name, { state: "missing" });
      continue;
    }
    // Not recorded: look for a copy seams does not know about.
    let status: InstallationStatus | undefined;
    for (const agent of SUPPORTED_AGENTS) {
      const destination = await skillDestination(cwd, scope, "copy", agent, name);
      if (lstatSafe(destination.content) !== undefined) {
        status = {
          state: "unmanaged",
          path: destination.target,
          hash: skillFolderHash(destination.content),
        };
        break;
      }
    }
    statuses.set(name, status ?? { state: "not-installed" });
  }
  return statuses;
}
