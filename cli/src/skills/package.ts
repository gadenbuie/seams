/**
 * Package identity and install scope types shared by the skills commands,
 * plus the path of the legacy `.agents/seams-skills.json` tracking file,
 * which `skills update` deletes when it still exists (proposal 0016, "No
 * tracking file"). seams writes no tracking file of its own; the manifest's
 * `seamsVersion` records the release.
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { packageRoot } from "../config.ts";

/** The scope a skill can be installed to. */
export type Scope = "project" | "global";

/** How a skill copy was written. */
export type InstallMode = "copy" | "symlink";

export const PACKAGE_NAME = "@grrrck/seams";

/** The version of the running seams package, from its package.json. */
export function packageVersion(): string {
  const manifest = JSON.parse(
    readFileSync(path.join(packageRoot(), "package.json"), "utf8"),
  ) as { version?: string };
  return manifest.version ?? "0.0.0";
}

/** The path the pre-0016 tracking file sat at for `scope`, resolved from `cwd`. */
export function seamsSkillsMetaPath(cwd: string, scope: Scope): string {
  return scope === "project"
    ? path.join(cwd, ".agents", "seams-skills.json")
    : path.join(homedir(), ".agents", "seams-skills.json");
}
