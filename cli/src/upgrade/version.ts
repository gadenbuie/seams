/**
 * Release version comparison for the upgrade flow.
 *
 * The comparison lives with the skill-hash history (`skills/history.ts`),
 * which sorts releases the same way, so the upgrade hand-off and the history
 * always agree on which release is newer. The upgrade modules re-export it
 * under its upgrade-flow name.
 */
export { compareSkillVersions as compareVersions } from "../skills/history.ts";
