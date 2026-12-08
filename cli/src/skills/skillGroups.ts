/**
 * The selectable installation groups and their closure rules.
 *
 * The accepted proposal (`.agents/proposals/0011-separable-documentation-and-workflow.md`,
 * "The groups" and "Adoption modes") defines two selectable groups:
 *
 * - `docs` selects the shared foundation and the documentation and
 *   planning skills;
 * - `workflow` selects the shared foundation and the implementation
 *   workflow skills.
 *
 * Proposal 0015 retired the shared shaping and hand-off group: its
 * references were copied into `seams-plan` and `seams-route`, and
 * `seams-track` joined the workflow group.
 *
 * Both together, which is also the selection when neither flag is given,
 * select every bundled skill.
 *
 * Group membership lives in each skill's `metadata.group` frontmatter and is
 * read from the running bundle (see `bundled.ts`); this module holds only the
 * closure rules, never a list of skill names.
 */
import { listBundledSkills } from "./bundled.ts";

/** The groups a user can select, in the stable order the metadata records them. */
export const SKILL_GROUP_NAMES = ["docs", "workflow"] as const;

export type SkillGroupName = (typeof SKILL_GROUP_NAMES)[number];

/** The `metadata.group` values the bundled skills carry. */
const BUNDLED_GROUPS = ["foundation", "docs", "workflow"] as const;

/**
 * The metadata groups each selectable group pulls in: the selected group
 * plus the shared groups its skills depend on.
 */
const GROUP_CLOSURES: Record<SkillGroupName, readonly string[]> = {
  docs: ["foundation", "docs"],
  workflow: ["foundation", "workflow"],
};

/** A group name or bundled group value the closure rules cannot answer. */
export class SkillGroupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SkillGroupError";
  }
}

/**
 * Validate group names against the selectable groups and return the selected
 * ones in the stable order, without duplicates. Unknown names throw before
 * any selection happens.
 */
export function normalizeSkillGroups(groups: string[]): SkillGroupName[] {
  const unknown = [...new Set(groups)].filter(
    (name) => !(SKILL_GROUP_NAMES as readonly string[]).includes(name),
  );
  if (unknown.length > 0) {
    throw new SkillGroupError(
      `Unknown skill group: ${unknown.join(", ")} (valid: ${SKILL_GROUP_NAMES.join(", ")})`,
    );
  }
  return SKILL_GROUP_NAMES.filter((name) => groups.includes(name));
}

/**
 * The `--docs` and `--workflow` flags as the group names they select, in the
 * stable order. Neither flag selects nothing here: the caller decides what a
 * selection without group flags means (the commands treat it as the complete
 * collection).
 */
export function skillGroupFlags(docs: boolean, workflow: boolean): SkillGroupName[] | undefined {
  if (!docs && !workflow) return undefined;
  return normalizeSkillGroups([...(docs ? ["docs"] : []), ...(workflow ? ["workflow"] : [])]);
}

/**
 * The bundled skill names the given groups select, in bundle (name) order.
 *
 * Every bundled skill must carry a known `metadata.group`: a skill with a
 * missing or unknown group could not be placed in any closure, so expanding
 * would silently install the wrong set. The check throws before any
 * selection is returned.
 */
export function expandSkillGroups(groups: string[]): string[] {
  const selected = new Set(normalizeSkillGroups(groups).flatMap((name) => GROUP_CLOSURES[name]));
  const names: string[] = [];
  for (const skill of listBundledSkills()) {
    if (skill.group === undefined || !(BUNDLED_GROUPS as readonly string[]).includes(skill.group)) {
      throw new SkillGroupError(
        `The bundled skill ${skill.name} carries ${
          skill.group === undefined ? "no metadata.group" : `the unknown metadata.group "${skill.group}"`
        } (expected one of ${BUNDLED_GROUPS.join(", ")})`,
      );
    }
    if (selected.has(skill.group)) names.push(skill.name);
  }
  return names;
}
