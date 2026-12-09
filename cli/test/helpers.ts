/** Test helpers: copy a fixture project into a fresh temporary directory. */
import { cpSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { stampSkill, skillFolderHash } from "../src/skills/hash.ts";
import { PACKAGE_NAME, writeSkillsMeta } from "../src/skills/meta.ts";
import type { InstallReport, SkillsMeta } from "../src/skills/meta.ts";

export function fixtureDir(name: string): string {
  return path.resolve(import.meta.dirname, "fixtures", name);
}

/** Copy a fixture into a fresh temp directory and return its absolute path. */
export function copyFixture(name: string): string {
  const target = mkdtempSync(path.join(tmpdir(), `seams-test-`));
  cpSync(fixtureDir(name), target, { recursive: true });
  return target;
}

/**
 * A stamped copy of a skills fixture: every `seams-*` skill folder in a
 * fresh temporary copy of `cli/test/fixtures/<name>` gets its
 * `metadata.seams-hash` stamp, so copies installed from it carry the stamp
 * the bundled skills carry. Scan tests use the result as a `sourceDir`.
 */
export function stampedFixture(name: string): string {
  const target = copyFixture(name);
  for (const entry of readdirSync(target, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith("seams-")) {
      stampSkill(path.join(target, entry.name));
    }
  }
  return target;
}

/**
 * Legacy test helper: write the `.agents/seams-skills.json` record the way
 * the pre-0016 installer wrote it, from an install report. The record-based
 * classifier behind `checkSkills` still reads it; seams#q43a deletes this
 * helper together with that classifier and its tests.
 */
export function writeLegacyRecord(
  cwd: string,
  report: InstallReport,
): void {
  const now = new Date().toISOString();
  const skills: NonNullable<SkillsMeta["skills"]> = {};
  for (const target of report.targets) {
    if (target.action !== "install") continue;
    const existing = skills[target.skill];
    if (existing) {
      if (!existing.agents.includes(target.agent)) existing.agents.push(target.agent);
      continue;
    }
    skills[target.skill] = {
      hash: skillFolderHash(path.join(report.source, target.skill)),
      agents: [target.agent],
      mode: report.mode,
      installedAt: now,
      updatedAt: now,
    };
  }
  writeSkillsMeta(cwd, report.scope, {
    schemaVersion: 1,
    package: PACKAGE_NAME,
    packageVersion: "0.0.0",
    scope: report.scope,
    skills,
  });
}
