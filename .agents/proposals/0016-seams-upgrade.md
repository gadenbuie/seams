---
title: seams upgrade
description: Read when deciding how a project moves to a newer seams release, what `seams upgrade` does that `seams skills update` doesn't, how seams tells an installed skill copy is unchanged, modified, outdated, or retired, or when a seams command may delete files.
status: accepted
created: 2026-12-09
source: Operator discussion after the epic review of proposals 0014 and 0015, and GitHub issue 5
---

# Proposal: seams upgrade

Accepted on 2026-12-09.

- **Related:** [npm CLI](0003-npm-cli.md), [Drift, review, and reconcile](0014-drift-review-and-reconcile.md), [Skill audit and consolidation](0015-skill-audit.md), [Keep tools focused on information](../../docs/design/principles.md#keep-tools-focused-on-information), and GitHub issue 5

## Summary

A new `seams upgrade` command prints a hand-off that walks an agent and the operator through moving a project to the running seams release, the way `seams init` does for a new project, and a changelog with migration notes supplies what changed.
Each bundled skill carries a content hash in its own frontmatter, and the package carries a history of earlier releases' hashes, so seams can tell an unchanged copy from a modified, outdated, or retired one without a tracking file, in any agent's skill folder. `.agents/seams.json` becomes the only JSON file seams writes.
A principle records when a seams command may delete a person's files.

## Motivation

A project set up with an older release has no guided path to a newer one.
The operator upgrades the npm package, and `seams skills update` refreshes unchanged skill copies, but nothing tells an agent what else changed: a modified copy, a retired skill, a manifest field, or skill text that now disagrees with the project's documents. seams has no changelog; each release's notes live only in its annotated tag (`.github/RELEASE.md`).

An installation also leaves two tracking files. seams writes `.agents/seams-skills.json` with each skill's content hash, package version, agents, and install mode (`cli/src/skills/meta.ts`), and the `skills` library writes `skills-lock.json`, because seams passes it `lockfile: true` (`cli/src/skills/install.ts`).
The seams record lists each skill with the agents installed for it, while agents actually share folders, so the epic review found that `skills update --agent pi` could delete a folder codex also reads.

## Agreed

### Two commands with separate jobs

- **`seams skills update` is a repair.** It brings the skill copies a project already has up to the running release.
  It refreshes unchanged copies, adds missing foundation skills except `seams-adopt`, and leaves everything else alone.
  It makes no judgment on its own: at a terminal it may ask the person whether to delete retired copies, and from a script or an agent it only reports them.
- **`seams upgrade` is a hand-off.** Like `seams init`, it prints instructions for an agent working with the operator when a project moves to a new release.
  It covers the steps that need judgment: modified copies, retired skills, manifest migrations, and drift between the new skill text and the project's documents.
  It tells the agent to run `skills update` for the mechanical part, and to ask the operator before anything is deleted or replaced.
- `seams upgrade` changes no files.
  It prints the hand-off, and with `--json` the state an agent acts on: the recorded and running versions, each skill copy's state, retired copies, and the changelog sections that apply.
- `skills update` is to `seams upgrade` what `skills install` is to `seams init`.

### A changelog with migration notes

- seams keeps one changelog for everyone, `cli/CHANGELOG.md`, shipped in the package.
- The package's version numbers the releases, but the changelog covers the whole of seams: the conventions, the skills, and the ideas behind them, not only the CLI's code.
- Each release's section includes explicit migration notes: what a project using seams has to check or change, not only a list of what changed.
  Conceptual changes come first, e.g., a new meaning for a term, a retired skill, or a new rule, because they are what an agent upgrading a project needs to explain to the operator.
- The first section covers the release that carries this work, measured from 0.3.1, the last release.
  It is the model for later sections: drift's wider meaning, `seams-review` replacing `seams-reconcile`, the retired skills, trigger-only descriptions, the hash that replaces the tracking file, and the new principles.
- `seams upgrade` uses the sections between the project's recorded `seamsVersion` and the running release.

### The manifest records the release a project is on

- `seamsVersion` in `.agents/seams.json` moves to the new release when the agent finishes the hand-off and the operator confirms, through `seams upgrade record`, which works like `seams reconcile record`.
- `skills update` doesn't move it, so an interrupted upgrade starts again from the right release and the hand-off still knows which changelog sections apply.

### No tracking file

- seams stops writing `.agents/seams-skills.json`, and `.agents/seams.json` is the only JSON file seams writes.
- seams passes `lockfile: true` to the `skills` library only when the library's lock file already exists, so an installation that has no `skills-lock.json` doesn't gain one.
- Each skill carries its own content hash in its frontmatter, as `metadata.seams-hash`.
  - The hash covers that one skill's folder, its `SKILL.md`, references, and assets, with the algorithm in `cli/src/skills/hash.ts`, and with the hash line itself left out.
  - `cli/scripts/bundle-skills.mjs` writes the line at bundle time into the copies that go into the package.
    The source skills in `skills/` don't carry it.
  - The line goes inside `metadata`, because the Agent Skills validator rejects any other top-level key.
    Every seams skill ends its frontmatter with its `metadata` block, so the bundler writes the line just before the closing `---`, and the build fails if a skill's `metadata` block isn't last.
- The package carries a history of every skill's hash in every earlier release, in `cli/skill-hashes.json`, keyed by version.
  - The current release's hashes are computed at bundle time and are not in the history, so a release needs no data change just before it ships.
  - After a release, the history gains that release's hashes, computed from the tag that reached npm.
    This should happen soon after the release, and must happen before the next one.
  - A release check fails when the history lacks a release tagged before the one being published, so no release ships without it.
  - The history starts with 0.1.0 to 0.3.1, computed once from their tags.
- An installed copy's state comes from its own content hash, its stamp, the bundled skill, and the history:
  - **modified:** it has a stamp, and its content no longer matches it;
  - **ok:** its content matches the bundled skill;
  - **outdated:** its content matches its stamp or an earlier release in the history, but not the bundled skill, so seams knows which release it came from;
  - **retired:** seams no longer bundles the skill;
  - **unmanaged:** it has no stamp and matches no release, e.g., a copy installed from GitHub between releases, or one edited before stamps existed.
- seams looks for skills in every skill folder the `skills` library knows, at project and global scope: any `seams-*` folder that holds a `SKILL.md`.
  Where the skills live, which agents use each folder, and whether a folder is a copy or a symlink come from the disk.
- seams supports every agent the `skills` library supports, with no allowlist of its own: anywhere `npx skills` installs skills, seams installs, checks, and updates them.
- When a folder lacks a bundled skill whose group has at least one skill in that folder, update's report says so, with the command that installs it, e.g., "seams-plan is not installed here; add it with `seams skills install --skill plan`".
  Update never brings back a deleted skill on its own, except the foundation skills it adds where other seams skills live.
- What the tracking file did, and what replaces it:
  - the hash of what seams wrote: the line in the copy itself;
  - the agents and destinations: the skill directories on disk;
  - the install mode: a symlink or a folder on disk;
  - the selected groups: update works from the seams skills already on disk and adds only missing foundation skills, so it needs no record of the selection;
  - the package version: not needed to judge a copy, and the manifest's `seamsVersion` records the release.
- Existing installations need no special migration: the history recognizes copies installed by earlier releases, so update refreshes them like any outdated copy.
  Update deletes `.agents/seams-skills.json`, which seams wrote and which holds none of the person's work, and lists the deletion in its report.
  The release's migration notes say what happened.

### Retired copies

- A skill folder belongs to a location, and every agent that reads that location uses it.
  Deleting a retired copy deletes the folder for every agent that uses it, never for one agent alone.
- Whatever asks about a deletion names the location and the agents that use it, e.g., "1 location, used by pi and codex".
- `skills check` and `doctor` report an unmodified retired copy as its own state, `retired`, naming the skill that replaced it.
- No special removal command: with no tracking file, removing a retired copy is deleting its folder, and when the library's lock file exists, the library's own removal keeps the lock current.
- An agent may delete a retired copy once the operator agrees.

### Skill names without the prefix

- By the operator's direct request, every `seams skills` command that takes a skill name accepts it with or without the `seams-` prefix, e.g., `seams skills get adopt`.
  Output always shows the full name.

### A principle about changing the person's files

- A principle about how seams changes a person's files enters canon at acceptance.
  Deleting only what the person agreed to follows from it, and is one of its applications, not the principle itself.

## Set aside

- **Two narrower or vaguer principles.** "Treat every file as the person's until seams can show otherwise" states a rule more than a trade-off, and its ownership test is part of the chosen text.
  "Report a change before making it" doesn't say who may delete, or when.
- **"Delete only what the person agreed to" as the principle.** It is one application of a broader stance on changing the person's files, and a principle at that level also answers questions about replacing and rewriting files.
- **A separate proposal for the consent principle.** Its cases are mostly the upgrade's cases, so one discussion settles both, and a later reader finds both in one place.
- **Reading the library's `skills-lock.json` in place of the seams tracking file.** seams would depend on a file the operator may not want, and seams would add it to installations that don't have it.
- **Moving the skill records into `.agents/seams.json`.** A global installation has no project manifest, so it would still need a file of its own.
- **Writing the hash line in the source skills, or into each copy at install time.** In the source, every skill edit would change the line and branches would conflict on it; at install time, seams would edit files it had just installed, and copies from other tools would have none.
- **A top-level frontmatter key for the hash.** The Agent Skills validator rejects keys outside `name`, `description`, `license`, `compatibility`, `metadata`, and `allowed-tools`.
- **Adding the current release's hashes to the history just before the release.** A release would need a data change right before it ships; computing them at bundle time avoids that.
- **Migrating through the old tracking file.** The history recognizes copies from earlier releases, so the old file's recorded hashes aren't needed.
- **Keeping seams to three agents.** Skills work the same in every folder the library knows, and the library already knows where each agent reads them.
- **A separate migration-notes file beside a human changelog.** One changelog for everyone, with migration notes in it, is written once per release.
- **`skills update` dropping its prompt for retired copies.** Asking the person at a terminal is useful, and it doesn't make update decide anything on its own.
- **`seams upgrade` running `skills update` itself.** Every write then happens in the agent's session, where the operator can see it.

## Open questions

None.

## Changes on acceptance

### Canon

Add this section to `docs/design/principles.md`, after "Keep tools focused on information":

> ## Prefer safe to run over self-cleaning
>
> Show what a change will do and ask for confirmation, rather than make it and ask for forgiveness.
> A person should be able to run any seams command without first checking what it might change.
> A command or option whose name says what it changes, e.g., `seams skills install` or `--update-index`, makes that change without asking, because calling it is the request, and it changes nothing beyond it.
> A command that gathers several changes under one name, e.g., `seams skills update` or `seams init`, makes changes on its own only to files seams wrote and can show are unchanged.
> For anything else, it shows what it would do and asks first, or only reports when no one is there to answer.
> An agent may make such a change once the operator agrees.
> A project can end up with leftovers it has to clear by hand; that is the cost.

### Work selected

Acceptance selects these outcomes:

- The bundler stamps `metadata.seams-hash` into each bundled skill, and fails when a skill's `metadata` block isn't the last part of its frontmatter.
- The package ships `cli/skill-hashes.json` with the hashes of 0.1.0 to 0.3.1, a script records a released tag's hashes, and the publish workflow fails when the history lacks an earlier release.
- `skills install`, `skills update`, `skills check`, `skills list`, and `doctor` judge copies by their content, stamp, the bundled skill, and the history, find installations in every folder the library knows, support every agent the library supports, and write no tracking file.
  They pass `lockfile: true` to the library only when its lock file exists.
- `skills update` refreshes ok and outdated copies, adds missing foundation skills except `seams-adopt` at locations that already hold seams skills, and handles retired copies by location: at a terminal it asks, naming the location and the agents that use it, and otherwise it reports them.
  When the library's lock file exists, removal goes through the library so the lock stays current.
- `skills update` refreshes copies from earlier releases, deletes `.agents/seams-skills.json`, reports both, and names skills absent from a folder whose group is installed there.
- Every `seams skills` command accepts skill names with or without the `seams-` prefix.
- `skills check` and `doctor` report `retired` copies with the skill that replaced each one.
- `seams upgrade` prints the hand-off and, with `--json`, the state an agent acts on, and changes no files.
- `seams upgrade record` moves `seamsVersion` in the manifest to the running release.
- A changelog, shipped in the package, with a section per release that includes migration notes, starting with the release that carries this work.
  The release procedure writes the tag notes from the same section.

Acceptance does not select an automatic upgrade, any change to how `seams init` works, or a migration of `schemaVersion`.

Documentation affected: [the guide](../../docs/guide.md) (upgrading a project, retired skills, installation tracking), [the CLI reference](../../docs/cli.md), [the CLI design overview](../../docs/design/overviews/npm-cli.md) (the write surface, skill states, update, and the new commands), [the CLI README](../../cli/README.md), [`.github/RELEASE.md`](../../.github/RELEASE.md) for the changelog, [the manifest reference in `seams-adopt`](../../skills/seams-adopt/references/manifest.md), and `seams-quickstart` for the new command.
No new design overview is expected.
