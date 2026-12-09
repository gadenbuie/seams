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
 * - Preflight: the disk scan (`scanSkills`) judges every existing copy, and
 *   seams passes to the library only the skills whose destinations are
 *   missing or `outdated`. A copy the scan judges `modified`, `unmanaged`,
 *   or `retired` is never passed to the library (the library would silently
 *   overwrite it); it is reported as `skipped (<state>)`. An `ok` copy is
 *   `unchanged` and not rewritten; the library would rewrite it byte for
 *   byte. seams keeps no tracking file of its own (proposal 0016, "No
 *   tracking file"): the scan reads the disk alone.
 * - Dry run is the preflight alone: it prints what would be written and
 *   changes nothing.
 * - Whole-call library errors (unknown agent id, unknown skill, missing
 *   source) throw before any write; per-target failures do not stop the run.
 * - The library's lock file is used only when it already exists, so an
 *   installation that has no `skills-lock.json` never gains one (proposal
 *   0016).
 */
import { existsSync, lstatSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { bundledSkillsDir, canonicalSkillName, shortSkillName } from "./bundled.ts";
import { skillContentHash, skillFolderHash } from "./hash.ts";
import { libraryLockPath, scanSkills } from "./scan.ts";
import type { ScanEntry } from "./scan.ts";
import { expandSkillGroups } from "./skillGroups.ts";
import type { InstallMode, Scope } from "./package.ts";

export type { InstallMode, Scope };

/**
 * The agents to offer when detection finds none and no `--agent` was given:
 * the three harnesses seams documented first. This is a default and an
 * interactive suggestion, not an allowlist: every agent the skills library
 * supports is accepted with `--agent` (proposal 0016, "No tracking file").
 */
export const DEFAULT_AGENTS = ["claude-code", "codex", "pi"] as const;

/** An agent id: any id the skills library supports. */
export type AgentId = string;

/** True when the skills library supports the agent id. */
export async function isSupportedAgent(id: string): Promise<boolean> {
  return (await supportedAgentInfo()).has(id);
}

/** An agent id the skills library does not support: a usage error. */
export class UnsupportedAgentError extends Error {
  readonly unsupported: string[];
  constructor(unsupported: string[]) {
    super(
      `Unsupported agent: ${unsupported.join(", ")}. Use an agent name that the skills library supports, e.g., claude-code, codex, or pi.`,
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

/** AgentInfo for every agent the library supports, keyed by id. */
async function supportedAgentInfo(): Promise<Map<string, AgentInfo>> {
  agentInfoPromise ??= library().then((lib) => {
    return new Map<string, AgentInfo>(lib.getSupportedAgents().map((agent) => [agent.id, agent]));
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

/** The agent's own skills folder in `scope`. Some agents (eve, promptscript)
 * have no global folder, so only a global install for them is an error. */
function ownSkillsDir(
  cwd: string,
  scope: Scope,
  agent: AgentId,
  info: AgentInfo,
): string {
  if (scope === "project") return path.resolve(cwd, info.projectSkillsDir);
  if (info.globalSkillsDir === null) {
    throw new Error(`The skills library reports no global skills directory for ${agent}.`);
  }
  return info.globalSkillsDir;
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
  return ownSkillsDir(cwd, scope, agent, info);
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
  const ownDir = ownSkillsDir(cwd, scope, agent, info);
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
  | "skipped (unmanaged)"
  | "skipped (retired)"
  | "skipped"
  | "failed";

/** One (skill, agent) outcome of an install. */
export interface InstallTarget {
  skill: string;
  agent: AgentId;
  action: InstallAction;
  /** The destination path the action refers to. */
  path: string;
  /** The content hash of the existing copy, when one exists. */
  hash?: string;
  /** Why the target was skipped or left unchanged. */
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
  /** Warnings reported by the library during the install. */
  warnings: string[];
  targets: InstallTarget[];
}

function uniqueInOrder<T>(values: T[]): T[] {
  return [...new Set(values)];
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

/** How an existing destination compares with the bundled copy, judged from
 * the disk scan. */
function classifyExisting(
  destination: SkillDestination,
  mode: InstallMode,
  bundledHash: string,
  entry: ScanEntry | undefined,
): { action: InstallAction; hash?: string } {
  const existing = lstatSafe(destination.content);
  if (mode === "copy") {
    if (existing === undefined) return { action: "install" };
    // A symlinked copy in copy mode is not the copy the caller asked for;
    // install so the library replaces it with a real folder.
    if (existing.isSymbolicLink()) return { action: "install" };
    return classifyContent(entry);
  }
  // Symlink mode: every agent's content is the canonical folder, and a
  // non-universal agent additionally needs its link. No link work needed
  // means unchanged when the content matches, install when it is missing.
  const linkResult = classifyLink(destination, bundledHash);
  if (existing === undefined) return linkResult ?? { action: "install" };
  if (entry === undefined) return { action: "skipped (modified)" };
  if (entry.state === "outdated") {
    // The content is replaced, but never a real folder at the link path:
    // the library would overwrite it with a symlink and lose the changes.
    return linkResult?.action === "skipped (modified)" ? linkResult : { action: "install" };
  }
  if (entry.state !== "ok") return classifyContent(entry);
  return linkResult ?? { action: "unchanged", hash: entry.contentHash };
}

/**
 * The install action for a copy the disk scan judged: `ok` is already
 * installed and is not rewritten; `outdated` is replaced; `modified`,
 * `unmanaged`, and `retired` are protected copies, reported with their
 * state. A destination the scan did not see (a seams-named folder without a
 * `SKILL.md`, or a file) is also protected: seams cannot show what it is, so
 * it does not touch it.
 */
function classifyContent(entry: ScanEntry | undefined): { action: InstallAction; hash?: string } {
  if (entry === undefined) return { action: "skipped (modified)" };
  switch (entry.state) {
    case "ok":
      return { action: "unchanged", hash: entry.contentHash };
    case "outdated":
      return { action: "install" };
    case "modified":
      return { action: "skipped (modified)", hash: entry.contentHash };
    case "unmanaged":
      return { action: "skipped (unmanaged)", hash: entry.contentHash };
    case "retired":
      return { action: "skipped (retired)", hash: entry.contentHash };
  }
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
    const unsupported: string[] = [];
    for (const id of options.agents) {
      if (!(await isSupportedAgent(id))) unsupported.push(id);
    }
    if (unsupported.length > 0) throw new UnsupportedAgentError(unsupported);
    agents = uniqueInOrder(options.agents);
  } else {
    const found = await lib.detectAgents({ cwd });
    // Every agent the library detects is a target: the library knows where
    // each one reads skills (proposal 0016: no allowlist of seams' own).
    agents = uniqueInOrder(found.agents.map((agent) => agent.id));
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
    // through `skills`) accepts both spellings and the report keeps full
    // names.
    const requested = (options.skills ?? []).map((name) => canonicalSkillName(name, available));
    selected = uniqueInOrder([...fromGroups, ...requested]);
    const unknown = selected.filter((name) => !available.includes(name));
    if (unknown.length > 0) throw new UnknownSkillError(unknown, available);
  } else {
    selected = available;
  }

  // The bundled copy's hashes: the folder hash for the symlink-mode link
  // preflight (classifyLink), and the content hash — the value the copy's
  // stamp carries — for the report of a target the library installs.
  const bundled = new Map<string, { folderHash: string; contentHash: string }>();
  for (const name of selected) {
    bundled.set(name, {
      folderHash: skillFolderHash(path.join(sourceDir, name)),
      contentHash: skillContentHash(path.join(sourceDir, name)),
    });
  }

  // The disk scan judges every existing copy from the disk alone (proposal
  // 0016, "No tracking file"): the preflight trusts it instead of hashing
  // destinations itself.
  const scan = await scanSkills({ cwd, scope: options.scope, sourceDir });
  const scanByPath = new Map(scan.map((entry) => [entry.path, entry]));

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
      const { action, hash } = classifyExisting(
        destination,
        options.mode,
        facts.folderHash,
        scanByPath.get(destination.content),
      );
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
    warnings,
    targets,
  };
  if (report.dryRun || agents.length === 0) return report;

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
        // The library's lock file is used only when it already exists, so an
        // installation that has no lock file never gains one (proposal 0016).
        lockfile: existsSync(libraryLockPath(cwd, options.scope)),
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
      mark(entry.skill, "install", {
        path: entry.path,
        hash: bundled.get(entry.skill)?.contentHash,
      });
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

  return report;
}

export type InstallationState =
  | "installed"
  | "outdated"
  | "modified"
  | "retired"
  | "unmanaged"
  | "not-installed";

/** A bundled skill's installation state in one scope, for `skills list`. */
export interface InstallationStatus {
  state: InstallationState;
  /** Where the copy was looked for, when one is relevant. */
  path?: string;
  /** The hash of the on-disk copy, when one exists. */
  hash?: string;
}

/**
 * The installation state of each named skill in one scope, judged from the
 * disk alone by `scanSkills` (proposal 0016): `installed` (the copy matches
 * the bundle), `outdated` (it matches its stamp or an earlier release),
 * `modified` (a stamped copy that no longer matches its stamp), `retired`,
 * `unmanaged` (no stamp and no matching release), or `not-installed` (no
 * copy of the skill in any skill folder the library knows).
 */
export async function installationStatuses(
  cwd: string,
  scope: Scope,
  names: string[],
): Promise<Map<string, InstallationStatus>> {
  const entries = await scanSkills({
    cwd: path.resolve(cwd),
    scope,
    sourceDir: bundledSkillsDir(),
  });
  const statuses = new Map<string, InstallationStatus>();
  for (const name of names) {
    const entry = entries.find((candidate) => candidate.skill === name);
    statuses.set(
      name,
      entry === undefined
        ? { state: "not-installed" }
        : {
            state: entry.state === "ok" ? "installed" : entry.state,
            path: entry.path,
            hash: entry.contentHash,
          },
    );
  }
  return statuses;
}
