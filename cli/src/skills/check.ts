/**
 * `skills update`: refresh the installed skill copies from the skills bundled
 * with the running package. Everything is judged from the disk (`scan.ts`):
 * update refreshes the `outdated` copies in any folder that holds seams
 * skills, adds the missing foundation skills there (every bundled foundation
 * skill except `seams-adopt`), names the skills a folder lacks whose group is
 * installed there without installing them, handles retired copies by folder,
 * and deletes the old `.agents/seams-skills.json`.
 *
 * Update writes only copies seams can show are unchanged since it wrote them
 * (principles.md, "Prefer safe to run over self-cleaning"): `modified` and
 * `unmanaged` copies are never touched. A retired copy is removed only when
 * the caller agreed: through the library's `removeSkills` when the library's
 * lock file exists and the library can clear exactly the agreed folders
 * (naming every agent that reads them, since the library decides by agent),
 * by deleting the folders directly otherwise. A missing foundation skill is
 * not written when that would replace a copy in the shared `.agents/skills`
 * folder that is not unchanged. The library's lock file is only written when
 * it already exists.
 */
import { existsSync, realpathSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { bundledSkillsDir, shortSkillName, skillGroupsIn } from "./bundled.ts";
import { library, lstatSafe } from "./install.ts";
import type { InstallMode, Scope } from "./install.ts";
import { seamsSkillsMetaPath } from "./package.ts";
import { libraryLockPath, RETIRED_SKILLS, scanSkills } from "./scan.ts";
import type { ScanEntry } from "./scan.ts";
import type { SkillRelease } from "./history.ts";

/** The shared folder a symlink-mode install writes `skill`'s content into. */
function canonicalSkillPath(cwd: string, scope: Scope, skill: string): string {
  const base = scope === "project" ? path.resolve(cwd, ".agents", "skills") : path.join(homedir(), ".agents", "skills");
  return path.join(base, skill);
}

/** realpath that falls back to the input when the path cannot be resolved. */
function realpathSafe(target: string): string {
  try {
    return realpathSync(target);
  } catch {
    return target;
  }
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
    // A symlink-mode write puts the content in the shared `.agents/skills`
    // folder, replacing whatever is there. When that folder holds a copy
    // seams cannot show is unchanged since it wrote it (modified, unmanaged,
    // retired, or one the scan did not see), the skill is named, not written.
    const sharedIsSafe = (name: string): boolean => {
      const shared = canonicalSkillPath(cwd, scope, name);
      if (lstatSafe(shared) === undefined) return true;
      const real = realpathSafe(shared);
      return entries.some((entry) =>
        entry.skill === name && !entry.link && realpathSafe(entry.path) === real &&
        (entry.state === "ok" || entry.state === "outdated")
      );
    };
    for (const name of required) {
      if (present(name)) continue;
      if (mode === "symlink" && !sharedIsSafe(name)) {
        report.absent.push({ skill: name, dir, command: installCommand(name, scope) });
        continue;
      }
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
    const agreedGroups = removing.map((entry) => entry.group);
    const agreedEntries = new Set(agreedGroups.flatMap((group) => group.entries));
    const failures = await removeRetiredFolders(skill, agreedGroups, {
      cwd,
      scope,
      lockfile,
      warnings,
      others: entries.filter((entry) => entry.skill === skill && !agreedEntries.has(entry)),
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
 * When the library's lock file exists and the library can clear exactly these
 * folders, it removes them, so the lock stays current. The library decides by
 * agent, not by folder, and also deletes the shared `.agents/skills` folder
 * once no detected agent has an install path for the skill, so that path is
 * taken only when the shared folder is absent or one of the folders agreed to,
 * and no other copy of the skill (kept or declined) is read by an agent the
 * call names. Otherwise the agreed folders are deleted directly and the lock
 * entry stays. Afterwards every other copy must still be there. Returns, per
 * folder, a failure message when the folder is still there afterwards or a
 * copy that was not agreed to is gone.
 */
async function removeRetiredFolders(
  skill: string,
  groups: RetiredGroup[],
  context: { cwd: string; scope: Scope; lockfile: boolean; warnings: string[]; others: ScanEntry[] },
): Promise<(string | undefined)[]> {
  const agents = [...new Set(groups.flatMap((group) => group.entries.flatMap((entry) => entry.agents)))].sort();
  const shared = canonicalSkillPath(context.cwd, context.scope, skill);
  const agreedPaths = new Set(groups.flatMap((group) => group.entries.map((entry) => realpathSafe(entry.path))));
  const sharedIsAgreed = lstatSafe(shared) === undefined || agreedPaths.has(realpathSafe(shared));
  const othersUnreached = context.others.every((entry) =>
    realpathSafe(entry.path) !== realpathSafe(shared) && !entry.agents.some((agent) => agents.includes(agent))
  );
  const viaLibrary = context.lockfile && sharedIsAgreed && othersUnreached;
  const kept = context.others.filter((entry) => lstatSafe(entry.path) !== undefined);

  let message: string | undefined;
  if (!viaLibrary) {
    for (const group of groups) {
      for (const entry of group.entries) {
        if (entry !== group.owner) rmSync(entry.path, { recursive: true, force: true });
      }
      rmSync(group.owner.path, { recursive: true, force: true });
    }
  } else {
    try {
      const lib = await library();
      const result = await lib.removeSkills([skill], {
        cwd: context.cwd,
        scope: context.scope,
        agents,
        lockfile: context.lockfile,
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
  }
  const lost = kept.find((entry) => lstatSafe(entry.path) === undefined);
  if (lost !== undefined) {
    return groups.map(() => `removing it also deleted ${lost.path}, which was not agreed to`);
  }
  return groups.map((group) => {
    const left = group.entries.find((entry) => lstatSafe(entry.path) !== undefined);
    if (left !== undefined) return message ?? `the library left ${left.path} in place`;
    return undefined;
  });
}
