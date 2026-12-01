/**
 * `seams quickstart`: print the bundled `seams-quickstart` skill's text with
 * the project's documentation homes interpolated from the manifest.
 *
 * A read command: it reads the bundled skill and the project manifest, writes
 * nothing, and never prompts. The skill file is the source of truth for the
 * text; each `<!-- seams:locations -->` ... `<!-- /seams:locations -->` block
 * is replaced wholesale. The replacement block is generated from the homes
 * `loadProject` resolves, per key with the conventional fallback, in every
 * project, with or without a manifest. So a project without a manifest whose
 * conventional design home resolves to `.agents/design` prints that home
 * instead of the skill's `docs/design/` default, and for the usual layout the
 * printed block matches the skill's own block. Either way, the marker lines
 * themselves never appear in the output.
 */
import path from "node:path";
import { parseArgs } from "node:util";
import {
  findRoot,
  loadProject,
  MANIFEST_REPO_PATH,
  type PathKey,
  type Project,
} from "../config.ts";
import { parseFrontmatter } from "../docs/frontmatter.ts";
import { readBundledSkill, type BundledSkillContent } from "../skills/bundled.ts";
import { jsonEnvelope, printJson } from "../output.ts";
import type { Command, CommandContext } from "./index.ts";

const USAGE = "Usage: seams quickstart [--json]";

const SKILL_NAME = "seams-quickstart";

/**
 * One `<!-- seams:locations -->` ... `<!-- /seams:locations -->` block. The
 * skill text separates the markers and the block's content with one blank
 * line on each side, and the match keeps those blank lines out of the block,
 * so the blank lines around the block stay in the printed text. A block
 * shaped differently does not match and stays as written.
 */
const LOCATIONS_BLOCK = /<!-- seams:locations -->\n\n[\s\S]*?\n\n<!-- \/seams:locations -->/g;

/** The body of a document: everything after the frontmatter block. */
function bodyOf(text: string): string {
  const { bodyStartLine } = parseFrontmatter(text);
  return text.split(/\r?\n/).slice(bodyStartLine - 1).join("\n");
}

/** One resolved home as a repo-relative path with forward slashes and a trailing slash. */
function displayPath(project: Project, key: PathKey): string {
  const relative = path.relative(project.root, project.paths[key]).split(path.sep).join("/");
  return `${relative}/`;
}

/**
 * The replacement block for the skill's marked block: the same bullets the
 * skill's block carries, with each home interpolated from the homes
 * `loadProject` resolved, per key with the conventional fallback. A home the
 * manifest disables says so instead of naming a folder nothing creates. Used
 * in every project, manifest or not. The tracker bullet is carried as static
 * text, because the command never reads `AGENTS.md`.
 */
function locationsBlock(project: Project): string {
  const home = (key: PathKey): string => `\`${displayPath(project, key)}\``;
  const disabled = (key: PathKey, label: string): string =>
    `- **${label}** are disabled in this project: \`${MANIFEST_REPO_PATH}\` sets \`paths.${key}\` to null.`;
  return [
    `- **Canon** lives in ${home("design")}: the vision, the principles, and the invariants.`,
    "  Invariants bind every change, and only the operator changes canon.",
    `- **Design overviews** live in ${home("overviews")}: maintained explanations of the current system.`,
    "  They are memory, not canon, so check their claims against the code and tests.",
    project.disabled.has("proposals")
      ? disabled("proposals", "Proposals")
      : `- **Proposals** live in ${home("proposals")}: ideas and decisions worked out with the operator.\n  A proposal authorizes nothing until its status is accepted.`,
    project.disabled.has("plans")
      ? disabled("plans", "Plans")
      : `- **Plans** live in ${home("plans")}: analysis and context for linked work.\n  They carry working weight only and never change direction on their own.`,
    project.disabled.has("notes")
      ? disabled("notes", "Notes")
      : `- **Notes** live in ${home("notes")}: experiments, research, and background.\n  They are the lowest-weight memory, they authorize nothing, and they stay out of general listings and searches.`,
    "- **The tracker** is named in `AGENTS.md`.",
    "  Every piece of work has one record there: the objective, the progress, the decisions, and the evidence.",
  ].join("\n");
}

/**
 * The quickstart text: the skill's body with every marked block replaced by
 * the block built from `loadProject`'s resolved homes.
 */
export function quickstartText(skillBody: string, project: Project): string {
  return skillBody.replace(LOCATIONS_BLOCK, () => locationsBlock(project));
}

/** The command's body, with the skill reader injectable for tests. */
export function runQuickstart(
  ctx: CommandContext,
  readSkill: (name: string) => BundledSkillContent | undefined = readBundledSkill,
): number {
  try {
    parseArgs({ args: ctx.args, allowPositionals: false });
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n${USAGE}\n`);
    return 2;
  }

  const skill = readSkill(SKILL_NAME);
  const skillFile = skill?.files.find((file) => file.path === "SKILL.md");
  if (skill === undefined || skillFile === undefined) {
    process.stderr.write(`The ${SKILL_NAME} skill is not bundled with this package.\n`);
    return 1;
  }

  const project = loadProject(findRoot(process.cwd()));
  const text = quickstartText(bodyOf(skillFile.content), project);

  if (ctx.json) {
    printJson(jsonEnvelope("quickstart", { text }));
    return 0;
  }
  process.stdout.write(text.endsWith("\n") ? text : `${text}\n`);
  return 0;
}

export const quickstartCommand: Command = {
  summary: "print the quickstart with the project's document homes",
  usage: USAGE,
  options: [],
  run: (ctx) => runQuickstart(ctx),
};
