/** Test helpers: copy a fixture project into a fresh temporary directory. */
import { cpSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { stampSkill } from "../src/skills/hash.ts";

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

