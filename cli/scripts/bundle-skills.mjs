/**
 * Copy the repository's skills into the package so npm packs them.
 *
 * The root `skills/` directory is the hand-edited source of truth. This script
 * replaces `cli/skills/` with a fresh copy of it, so the npm tarball always
 * ships the current skills without a second hand-edited copy. The templates
 * used by `seams new` (skills/seams-propose/assets/proposal.md and
 * skills/seams-plan/assets/plan.md) live inside the skills copy, so they come
 * along with it.
 *
 * Wired into `npm run build` and `npm pack` (through `prepack`). After
 * copying, each skill's SKILL.md is stamped with its `metadata.seams-hash`
 * content hash, so the copies in the package are the ones later commands can
 * verify. An explicit target directory replaces the default for tests:
 *
 *   node scripts/bundle-skills.mjs [target]
 */
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { stampSkill } from "../src/skills/hash.ts";

const packageDir = path.resolve(import.meta.dirname, "..");
const sourceDir = path.resolve(packageDir, "..", "skills");
const targetDir =
  process.argv[2] === undefined
    ? path.join(packageDir, "skills")
    : path.resolve(process.argv[2]);

if (!existsSync(sourceDir)) {
  console.error(`bundle-skills: no skills directory at ${sourceDir}`);
  process.exit(1);
}

rmSync(targetDir, { recursive: true, force: true });
cpSync(sourceDir, targetDir, { recursive: true });

for (const entry of readdirSync(targetDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
  if (!entry.isDirectory() || !existsSync(path.join(targetDir, entry.name, "SKILL.md"))) continue;
  try {
    stampSkill(path.join(targetDir, entry.name));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

console.log(`bundle-skills: copied ${sourceDir} -> ${targetDir}`);
