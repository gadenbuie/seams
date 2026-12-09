---
title: The seams CLI
description: Read when maintaining the seams commands, or when deciding what a command may read, write, or refuse.
---

# The seams CLI

## Scope

The audience is the maintainer of `cli/` and any agent deciding what a `seams` command may do.
This overview covers the design that is hard to recover from code: the information boundary, the authority labels, where each command gets its data, the project manifest, skill installation, upgrading a project, and the refusals that keep the tool out of the work.
It leaves everyday usage to `README.md` and `docs/guide.md`, command syntax and implementation to `cli/src/`, the accepted direction to the canon in `docs/design/`, and the history of these choices to `.agents/proposals/0003-npm-cli.md`, `.agents/proposals/0007-markdown-cli-output.md`, and `.agents/proposals/0011-separable-documentation-and-workflow.md`.
The claims here are memory, not canon: each one names the code or test that supports it, and a reader verifies against them.

## What the CLI is

`@grrrck/seams` is an optional npm package with one executable, `seams`, for projects that use seams conventions.
It runs on Node 22.20 or later.
Its TypeScript sources live in `cli/src/`, compiled with `tsc` to `cli/dist/`, and its tests live in `cli/test/` and run with `node --test`.
The executable is `cli/src/cli.ts`: it parses the global flags with `parseArgs`, dispatches to one command in the registry in `cli/src/commands/index.ts`, and returns the exit code.
The exit codes are 0 for success, 1 for findings or a runtime error, and 2 for a usage error.
Every `--json` output is one envelope from `jsonEnvelope` in `cli/src/output.ts`: `schemaVersion` 1, the command name, then the payload.
The JSON envelope is unchanged by the text format and keeps its own contract.
The CLI only navigates, creates, checks, and installs.
It never decides how work gets done.

## Plain-text output is Markdown

Plain text follows the principle *Format plain-text output as Markdown*: wherever reasonable, a command prints its results as Markdown, and a reader parses the output the same way they parse any seams document.
The shape comes from shared helpers in `cli/src/output.ts`, covered by `cli/test/output.test.ts`: `markdownHeading` prints a `##` group heading with a fixed label from the code, so document text cannot inject structure, `markdownBullet` prints one list item that begins with the value that anchors it, a backticked path or `path:line` where there is one, `referenceGroupLines` prints the grouped reference report `impact` and `reconcile` share with at most two bullet levels, and a table helper covers the truly rectangular data such as skipped or failed install targets.
Successful installs list unique skill names and destination directories instead of printing one row per target, and JSON retains every target.

`find` prints a `#` heading for each result type and a `##` heading for each document with matches.
All of a document's excerpts share one fenced code block, and each excerpt starts with its source line number and `|`.
The excerpts keep their clipped windows and ellipses, and the fence is one backtick longer than the longest backtick run they contain, so quoted text cannot close the block or inject Markdown structure (`cli/src/commands/find.ts`, covered by `cli/test/find.test.ts`).

`list` prints a plain `##` heading per type, a `Base path:` line naming the home, and one top bullet per document: the document's path relative to the base path with its size, then the title.
The remaining fields nest as sub-bullets: the description, and for proposals and plans a `status:` line with the frontmatter status, so a draft never reads as accepted.
What a whole group shares is stated once in a note line: the overviews group notes above its base path that important claims are verified against code, the proposals group notes under its base path that work starts only when a proposal is accepted, and the notes group notes above its base path that notes are local working notes kept for a limited time and are scratch, not decisions.
Every dynamic value is squashed to one line, so one document stays one top bullet with sub-bullets and cannot change the list structure, and blank lines set each heading block and each group apart (`cli/src/commands/list.ts`, covered by `cli/test/list.test.ts`).

`skills list` prints one top bullet per bundled skill, with its human-readable group, its invocation (`operator`, `agent`, or `any`), and its description nested beneath it. `listBundledSkills` in `cli/src/skills/bundled.ts` reads those values from each skill's frontmatter, and `runList` in `cli/src/commands/skills.ts` renders the group labels.
The JSON form keeps the machine values and adds installation state; the text form leaves that state to `skills check` (`cli/test/skills.test.ts`).

The grouped reference reports keep their hoisted authority suffixes, because a reference group's label does not always carry the authority the way a `list` heading does.
They separate their groups and sections with blank lines, and `reconcile` drops a section that has nothing to show instead of printing a heading and a `none` row (`cli/src/output.ts`, `cli/src/commands/impact.ts`, `cli/src/commands/reconcile.ts`, covered by `cli/test/impact.test.ts` and `cli/test/reconcile.test.ts`).
What stays plain: the status reports `check`, `doctor`, `skills check`, and `skills update` print, single-line results such as the path `new` prints, warnings on stderr, and text meant to be copied verbatim. `check` and `doctor` print plain `[status] message` lines, one per report line, with a `fix:` hint indented under its line; a blank line sets `doctor`'s areas apart. `skills check` prints one plain item per skill with an indented `[state]` line per location, naming the directory and every agent that reads it, a `note:` line for the release an outdated copy came from and for what replaced a retired skill, and a closing sentence naming where the running package's bundled skills live; `skills update` prints a labeled list for each part it has something to say about (Updated, Failed, Retired skills, Not installed here, Left alone, and the deleted tracking file), with the copies it left alone in the same state grammar (`cli/src/commands/skills.ts`).
The status tags and the `fix:` and `note:` prefixes carry ANSI color when the output goes to a terminal, `NO_COLOR` is unset or empty, and the caller has not passed the global `--agent` flag (`cli/src/output.ts`, `cli/src/commands/check.ts`, `cli/src/commands/doctor.ts`, `cli/src/commands/skills.ts`, covered by `cli/test/output.test.ts`, `cli/test/check.test.ts`, `cli/test/doctor.test.ts`, and `cli/test/skills-check.test.ts`).

## The information boundary

Read commands never write files and never use the network. `list`, `find`, `read`, `quickstart`, `impact`, `schema`, `doctor`, `skills list`, `skills get`, `skills check`, and `upgrade` without `record` are reads. `doctor` reports and never repairs.

`quickstart` prints the bundled `seams-quickstart` skill's text with the project's homes: `readBundledSkill` in `cli/src/skills/bundled.ts` supplies the skill, and each `<!-- seams:locations -->` ... `<!-- /seams:locations -->` block is replaced wholesale with a block whose homes come from `loadProject` in `cli/src/config.ts`, per key with the conventional fallback.
Without a manifest the homes come from the same resolution, so a project whose conventional design home falls back to `.agents/design` prints `.agents/design/`, and for the usual layout the printed block matches the skill's own block.
The marker lines are removed and the marker pair never reaches the output. `cli/test/quickstart.test.ts` covers the interpolation, the per-key fallback, and the no-manifest `.agents/design` case.
The write surface is deliberate and small. `new` creates one new file, and with `--update-index` it also appends one line to the overviews index, the only existing file it may touch. `skills install` writes selected skill copies, and `skills update` replaces outdated copies, adds the foundation skills to folders that already hold seams skills, deletes the old `.agents/seams-skills.json` that earlier releases wrote, and removes a retired copy only when the person agreed. `init` prints adoption instructions for the selected mode and installs the selected skill closure only when asked (`--install-skills` or an interactive scope answer); at project scope it leaves `seams-adopt` out, and at global scope it keeps the skill. `reconcile` writes only the file `--manifest-out` names, and `reconcile record` rewrites only `reconcile.lastReconciledRevision` in the manifest. `upgrade` prints the hand-off and changes no file, and `upgrade record` rewrites only `seamsVersion` in the manifest.
No command accepts a proposal, edits canon, or edits the body of an existing document.
Noninteractive calls never open a prompt: `init` runs its interactive setup only at a terminal without a running-inside agent signal, and agent mode never prompts.
Agent mode installs nothing unless `--install-skills` is given, and `--scope` without it is a usage error.

## Authority labels, and why retrieval is not verification

`read` shows the authority label computed by `authorityOf` in `cli/src/docs/discover.ts`, and `find` computes the same label for its JSON results and leaves it out of its text output. `list` no longer prints the label: it names each document's type in the group heading, states the overview and note labels in the group's note lines, and shows a proposal's or plan's frontmatter status as a `status:` sub-bullet, with the acceptance rule stated once in the proposals group's note.
The labels are `canon`, `memory (verify against code)`, `<status> proposal (not accepted)`, `<status> plan`, and `note (scratch)`.
The label reports what a document is, never whether it is true.
Only the operator accepts a proposal, and the CLI does not know that: it reports the `status` the document's frontmatter records.
Retrieval is not verification.
A command finds and prints text, and a reader who needs to know whether that text describes the current system follows it to code and tests.
The overview label states that requirement wherever the label appears.

## Data comes from frontmatter, not indexes

Catalogs never read hand-maintained index entries. `discoverDocuments` in `cli/src/docs/discover.ts` walks the five documentation homes and reads each document's YAML frontmatter with `parseFrontmatter` in `cli/src/docs/frontmatter.ts`: the title, the description, and for proposals and plans the status and creation date.
A missing or empty title falls back to the first H1 and then to the file name, and the gap is reported as a problem so it stays visible.
Notes are the exception: they need no metadata, a note's title falls back to the first H1 and then the file name without reporting a problem, and the notes home itself is optional, contributing no documents and no warning when it is absent.
A proposal or plan may also be a folder: a direct child folder of its home that contains an `index.md` is a document of that home, reported at the `index.md` path, so every consumer of the metadata works unchanged (`topLevelMarkdownEntries` in `cli/src/docs/discover.ts`, covered by `cli/test/discover.test.ts`).
Discovery reads only that `index.md` and never walks the folder, so the supporting files beside it are never documents and `find` and `list` stay bounded; the document text links to them when an agent should read them.
A child folder without an `index.md` is not a document and produces no warning.
The folder rule lives in one shared helper: `nextNumber`, `usesNumbering`, and `openProposals` in `cli/src/commands/new.ts` and the numbering check in `cli/src/check/numbering.ts` reuse it instead of restating it, so a folder proposal reserves its number and is seen by the slug-collision check. `resolveDocuments` in `cli/src/commands/read.ts` resolves a bare name and a direct folder path to the `index.md` inside the folder, under the same root and symlink checks as any path.
The navigation `index.md` files of canon and overviews are excluded from the catalog, so a stale index cannot put wrong titles or descriptions in front of an agent; in the proposals and plans homes, a folder document's `index.md` is the document itself, not a navigation page.
Indexes remain reading guides for people and agents, and commands do not consult them. `cli/test/discover.test.ts` covers discovery and its fallbacks.

## The project manifest and the conventional fallback

`findRoot` in `cli/src/config.ts` walks up from the working directory to the nearest directory holding `.agents/seams.json`, then to the nearest `.git` directory, then gives up and uses the current directory. `loadProject` then resolves the documentation homes.
Without a manifest, the conventional layout applies: `docs/design`, `docs/design/overviews`, `.agents/proposals`, and `.agents/plans`, with `.agents/design` when `docs/design` is absent, and `_dev/notes` as the notes candidate.
The notes home is the one optional home: a manifest `paths.notes` overrides the candidate with the same validation as the other keys, and when the manifest omits `notes`, the CLI uses `_dev/notes` only when that directory already exists.
No command creates the directory, and a missing notes home produces no warning or finding, whether the home comes from the manifest or from existing-folder detection.
A manifest is validated against the schema bundled at `cli/schemas/v1/seams.schema.json` with `Ajv2020`, plus the path rules in `pathProblem`: paths are relative, use forward slashes, contain no `..` segment, and resolve inside the project root.
A bad manifest throws `ManifestError`, which lists every problem instead of a partial guess.
Manifest paths override the conventional defaults per key, so a project can move one home at a time.
A shared home the project does not use can be disabled by setting its path to `null`, which the schema accepts for proposals, plans, and notes only: canon and overviews are the seams core and always need a home.
A disabled home keeps its conventional default in `Project.paths`, so every reader stays total, and `Project.disabled` names the homes to skip: the manifest check reports no missing-home warning for them and the doctor prints an ok line naming the disabling, discovery (`discoverDocuments` in `cli/src/docs/discover.ts`) contributes no documents and no warning, `new` refuses with a `CreationError` instead of creating the folder, and `quickstart` describes the home as disabled instead of naming a folder.
Nothing treats `paths.design` or `paths.overviews` as disablable, and `manifestIssues` leaves a `null` value to the schema, which reports the type problem once per key.
The manifest also holds `reconcile.lastReconciledRevision`, which only `seams reconcile record` advances, and two optional settings for it: `reconcile.defaultBranch`, the local branch a recorded revision must be on, and `reconcile.remote`, the remote whose default branch names that local branch when `defaultBranch` is unset (`origin` by default). `cli/test/config.test.ts` covers the validation, the fallback, and the disabled homes.

## Skill installation: judged from the disk, with edits preserved

The npm `skills` library does the writes.
Everything it cannot do safely is seams' own preflight in `cli/src/skills/install.ts`, and every judgment of an installed copy comes from the disk scan in `cli/src/skills/scan.ts`. seams writes no tracking file: `.agents/seams.json` is the only JSON file seams writes.
The rules rest on [proposal 0016](../../../.agents/proposals/0016-seams-upgrade.md) and on the principle [Prefer safe to run over self-cleaning](../principles.md#prefer-safe-to-run-over-self-cleaning): a command that gathers several changes under one name changes on its own only files seams wrote and can show are unchanged.

Group membership lives in each skill's `metadata.group` frontmatter, not in a second list of names in the CLI. `listBundledSkills` in `cli/src/skills/bundled.ts` reads that group and validates `metadata.invocation`; `expandSkillGroups` and `GROUP_CLOSURES` in `cli/src/skills/skillGroups.ts` turn the selectable `docs` and `workflow` groups into skill names.
The `docs` closure contains `foundation` and `docs`; the `workflow` closure contains `foundation` and `workflow`.
Both flags or neither select the complete collection. `installSkills` combines group selections with explicit skill names by union and deduplicates them, while an explicit-skill-only selection remains custom (`cli/test/skills-install.test.ts`). `seams init` and `seams install` expose the two group flags, and `seams skills install` also accepts repeated `--skill` options.
Every `seams skills` command that takes a skill name accepts it with or without the `seams-` prefix: `canonicalSkillName` in `cli/src/skills/bundled.ts` resolves the name against the known names, and output always shows the full name (`cli/test/skills-install.test.ts`).

### The stamp and the history

- The bundled skills come from the repository's `skills/` directory, copied at build and pack time by `cli/scripts/bundle-skills.mjs` (see `cli/src/skills/bundled.ts`).
  A CLI running from a source checkout reads a stamped temporary copy of the repository's skills (`stampedSourceSkills` in `cli/src/skills/bundled.ts`), so hand edits show up without a rebuild.

- Each packaged copy carries its own content hash as `metadata.seams-hash` in its frontmatter. `stampSkill` in `cli/src/skills/hash.ts` writes it, and the bundler calls it on the copies that go into the package; the source skills in `skills/` never carry the line, so a skill edit does not change a line in every branch.
  The line sits inside `metadata` because the Agent Skills validator rejects other top-level keys, so the last top-level frontmatter key of every skill must be `metadata`, and `stampSkill` throws when it is not, which fails the build. `skillContentHash` is the hash the stamp holds: the folder hash that matches the `skills` library's own (`skillFolderHash`, cross-checked against the library's `computedHash` in `cli/test/skills-install.test.ts`) with the stamp line left out, so a stamped copy and its source hash the same. `cli/test/skills-hash.test.ts` covers the hash and the stamp.

- The package ships `cli/skill-hashes.json`, the history of every skill's `skillContentHash` in every earlier release, retired skills included, keyed by version (`readSkillHistory` in `cli/src/skills/history.ts`).
  It lets seams recognize a copy installed by any earlier release, stamped or not.
  The current release's hashes are never in the file: seams computes them from the bundle at run time, so a release needs no data change just before it ships.
  A release's hashes are added after it ships, from its tag (`cli/scripts/skill-hashes.ts record`), by the `record-skill-hashes` job in `.github/workflows/publish.yml`, which opens a pull request.
  The same script's `check --before <tag>` runs earlier in that workflow and fails a release whose earlier releases the history lacks, so merging that pull request is a step before the next release (`.github/RELEASE.md`, "After the release"; `cli/test/skill-hashes.test.ts`).

### The scan

`scanSkills` in `cli/src/skills/scan.ts` is read-only and reads nothing but skill folders. `skillLocations` lists every folder the `skills` library knows for the scope: it takes each supported agent's skills directory from the library, groups the agents that share a directory into one location with the agents listed, and always includes the canonical `.agents/skills` directory (`cli/test/skills-scan.test.ts`).
Every `seams-*` folder in a location that holds a `SKILL.md` is one entry, so where skills live, which agents read each folder, and whether a folder is a copy or a symlink (`link: true`) come from the disk.
A copy that appears at several locations, such as the canonical copy and the symlink an agent reads, is reported at each location.
A state comes from four facts: the copy's `skillContentHash`, its stamp, the bundled skill's hash (computed, never read from the bundled stamp), and the history.
The first rule that matches decides:

- `retired`: seams retired the skill (`RETIRED_SKILLS` in `cli/src/skills/scan.ts`), and the entry names the skill that replaced it.
- `unmanaged`: the package bundles no skill of that name, or the copy has no stamp and matches no release.
- `ok`: the copy matches the bundled skill.
- `modified`: the copy has a stamp and its content no longer matches it.
- `outdated`: the copy matches its stamp or an earlier release in the history, but not the bundled skill, and `fromVersion` names the release it came from.

A copy's `unchanged` flag is true when it matches its stamp or any release, which is how retired copies are told apart from edited ones. `skills check`, `skills list`, and `doctor` report these states, and `seams upgrade` reports them to the agent (`cli/src/commands/skills.ts`, `cli/src/commands/doctor.ts`, `cli/src/commands/upgrade.ts`).

### Install

- seams supports every agent the `skills` library supports, with no list of its own.
  The library is only called with an explicit `agents` array, because with none detected it targets every supported agent and creates their directories: `--agent` accepts any id from `getSupportedAgents` (`isSupportedAgent` in `cli/src/skills/install.ts`), and without `--agent` the targets are the agents the library detects. `DEFAULT_AGENTS` (claude-code, codex, pi) only names the suggestions in a message and in the `init` prompt (`cli/test/skills-install.test.ts` installs for `cursor` and `windsurf`).
  Telemetry is disabled with `DISABLE_TELEMETRY` before the lazy library import in `library()`.

- Before the library is called, the scan judges each destination copy.
  An `ok` copy is `unchanged` and is not rewritten, and an `outdated` copy is replaced.
  A `modified`, `unmanaged`, or `retired` copy is never passed to the library, because the library would silently overwrite it, and install reports it as `skipped (modified)`, `skipped (unmanaged)`, or `skipped (retired)`.
  A `seams-*` folder the scan did not see, such as one without a `SKILL.md`, counts as modified, because seams cannot show what it is.
  In symlink mode a real folder at an agent's link path is held to the same rule (`classifyLink`, `classifyExisting`, and `classifyContent` in `cli/src/skills/install.ts`).

- The library keeps its lock file only where one exists: seams passes `lockfile: true` only when `libraryLockPath` in `cli/src/skills/scan.ts` finds `skills-lock.json` in the project, or the library's lock file in the global scope.
  An installation without one does not gain one, and the lock is the library's own record, not seams'.

- Dry run is the preflight alone: it prints what would be written and changes nothing.

- seams writes nothing besides the library's copies, so an interrupted install leaves no record that disagrees with the disk, and the next scan judges whatever is there.
  A target that fails does not stop the run and is reported `failed`; the files it left are judged by the next scan (`cli/test/skills-install.test.ts`, "a failed target").

### Update

`updateSkills` in `cli/src/skills/check.ts` works from the scan.
It makes changes on its own only to copies it can show are unchanged.
It keeps no record of which groups were selected: it works from the seams skills already on disk, so it adds only the foundation skills and never a group the person did not install.
For each location that holds a copy of a bundled skill or of a retired one, it does five things (`cli/test/skills-check.test.ts`, "skills update on the disk scan"):

- It refreshes each `outdated` copy, one agent and one skill at a time through the library, in the mode the copy already has.
  A symlink that points at a scanned copy is refreshed through that copy, once.
- It adds the foundation skills the folder lacks, except `seams-adopt`, which runs once, in the mode most of the folder's copies use (`requiredSharedSkills`).
  A symlink-mode write replaces the shared `.agents/skills` copy, so when that copy exists and is not `ok` or `outdated`, update names the skill as not installed instead of writing it.
  It never detects a new agent or location.
- It names, without installing, each bundled skill the folder lacks when another skill of the same group is there, with the command that installs it (`AbsentSkill`); update never brings back a deleted skill.
- It leaves `modified` and `unmanaged` copies untouched and lists them as kept.
- It handles each retired copy per folder, as described next, and deletes the old `.agents/seams-skills.json` (or the global one) when it exists, naming the deletion in its report.
  The old file holds none of the person's work, because seams wrote it.

A retired copy belongs to a folder, and a folder is read by every agent that uses its location, including the agents of symlinks that point at it.
Update therefore never deletes a retired copy for one agent alone, and every question and report names the folder and all of its agents.
The `skills update` command asks about each retired copy, once per folder, only at a terminal with no agent signal, never in a dry run or with `--json` or `--agent` (`askToRemoveRetired` in `cli/src/commands/skills.ts`).
The questions come from a dry run, so the question and the write share one account of what is retired, and the answer defaults to no. The agreed removals reach `updateSkills` as `removeRetired`, and anything else is reported with the command that removes it.
A retired copy that no longer matches what seams wrote is kept, with a note naming its replacement.
When the library's lock file exists, a removal goes through the library's `removeSkills`, so the lock stays current, in one call per skill that names every agent that reads the folders being removed, because the library decides by agent.
The library also deletes the shared `.agents/skills` folder once no detected agent has an install path for the skill, even when that folder holds a modified retired copy that update just kept, or one the person declined to remove. Update takes the library path only when the shared folder is absent or one of the folders agreed to, and no other copy of the skill is read by an agent the call names.
Otherwise update deletes the agreed folders and the links to them directly, and the lock entry stays.
After either kind of removal update checks that every copy it kept or the person declined is still there, and reports `failed` if one is gone.
If the person agrees to only one of a skill's two folders, the library may refuse, and update reports `failed` and leaves the folder (`cli/test/skills-check.test.ts`, "update and retired skills").

## Upgrading a project to a new release

`seams upgrade` is the hand-off for a project that moves to a new seams release, the way `seams init` is the hand-off for a new project. `skills update` is to `seams upgrade` what `skills install` is to `seams init`: update does the mechanical repair, and upgrade hands an agent the steps that need the operator's judgment. `seams upgrade` changes no file.
It collects an `UpgradeState` in `cli/src/commands/upgrade.ts`: the manifest's recorded `seamsVersion`, the running version, the disk scan of both scopes, the old tracking files that still exist, and the changelog sections between the recorded and running releases (`readChangelogSections` in `cli/src/upgrade/changelog.ts`, which skips `Unreleased`). `upgradeInstructions` in `cli/src/upgrade/handoff.ts` prints the hand-off from that state, with each step present only when the state calls for it, and `--json` adds the state.
The hand-off tells the agent to ask before it deletes or replaces anything, so every write happens in the agent's session and the operator sees it.
It needs a manifest and refuses without one (`cli/test/upgrade.test.ts`).

`seams upgrade record` moves `seamsVersion` to the running release, and only when the agent finishes the hand-off and the operator confirms. `skills update` never moves it, so an interrupted upgrade starts again from the release still recorded and the hand-off still knows which changelog sections apply.
The changelog is `cli/CHANGELOG.md`, shipped in the package, with migration notes first in each section; `.github/RELEASE.md` says how a release uses it.
Version order comes from `compareSkillVersions` in `cli/src/skills/history.ts`, so the hand-off and the hash history agree on which release is newer.

## What each command refuses to do

- `read` refuses a document that resolves outside the repository root, including through a symlink (`resolveDocuments` in `cli/src/commands/read.ts`); a folder path resolves to the `index.md` inside it only in the proposals and plans homes.
- General `list` and `find` omit notes, so an ordinary documentation read never surfaces them; only `--type notes` selects notes, and notes never appear in `impact` or `reconcile` reference reports.
- `find` bounds its output with `--limit` and `--max-bytes`, says when results were left out, and hides draft, rejected, deferred, and withdrawn proposals and draft and abandoned plans unless asked.
- `new` never overwrites an existing file or folder, refuses a folder form when a file or folder of the same name already exists, never creates or edits canon, stops at a slug that resembles an open proposal unless `--force` is given, creates the folder form `name/index.md` only for proposals and plans and only when `--folder` is given, and touches the overviews index only with `--update-index` (`cli/src/commands/new.ts`, covered by `cli/test/new.test.ts`).
- `impact` reports candidate documents, never a verdict; the reader judges whether a document is stale.
- `reconcile` never edits a document and never advances `lastReconciledRevision`; it writes only the file `--manifest-out` names.
  Without `--since`, it starts from the recorded revision.
- `reconcile record` changes only `reconcile.lastReconciledRevision`, and refuses a revision that is not on the local default branch (`reconcile.defaultBranch`, or the local branch named by the default branch of `reconcile.remote`), that does not come after the revision already recorded, or that would replace a recorded revision no longer in the default branch's history, which needs a correction by hand (`cli/src/commands/reconcile.ts`, covered by `cli/test/reconcile.test.ts`).
- `check` runs only the mechanical checks in `cli/src/check/index.ts` (frontmatter, numbering, status, manifest, links, index coverage, skill references); the frontmatter, manifest, and links checks leave the optional notes home alone, requiring no note metadata, warning about no missing notes directory, and not scanning notes' links, because a dangling link in uncommitted scratch is not a finding; formatting and project-specific checks stay with the project's own tooling.
- `doctor` reports and never writes, and never claims that a harness loaded a skill or that documentation agrees with code.
- `init` in agent mode never prompts, never scaffolds canon, and never writes the manifest; adoption is the `seams-adopt` skill's work.
- `init` writes no skill files unless the operator opts in: agent and noninteractive mode needs `--install-skills`, and interactive mode asks for a scope (project, global, or skip, default skip) before it asks for harnesses, then installs.
  With `--install-skills` the scope answer defaults to project and still allows skip, and an explicit `--scope` bypasses the scope question.
  In agent mode `--scope` without `--install-skills` is rejected.
- `init` never installs `seams-adopt` at project scope (`initSkillNames` in `cli/src/commands/init.ts`): the skill runs once in a project and stays available through `seams skills get seams-adopt`.
  This exclusion applies to every group selection.
  A global install keeps the skill, because one home install serves many projects. `initSelection` maps one group flag to its adoption mode and both or neither to complete; `agentInstructions` then names the selected mode and its actual process hand-off through `SELECTION_MODES`.
  Documentation-only adoption points ready work to the existing implementation process, workflow-only adoption takes ready work from the existing decision and planning process, and complete adoption keeps the connected path.
  Agent mode keeps the handoff short so the next step is visible even in tools that truncate long output.
  Both handoffs point to `seams skills get seams-adopt` with the same package invocation used for `init` and name the selected adoption mode, whether or not anything was installed.
  The handoff also tells the agent to explain its proposals and get approval before writing project files, so `seams-adopt` can run from the bundle with no installed skills and uses the handoff mode as its mode evidence.
  The human handoff asks the operator to tell the agent they started with `seams init`.
  In either handoff, `seams-adopt` uses that context to introduce the CLI in `AGENTS.md`, with examples of the document commands and a pointer to `seams quickstart`.
  Adoption that starts with the skill alone adds no CLI pointer. `cli/test/init.test.ts` covers both scopes, every selection, the dry runs, and the handoff text.
- `skills install` and `skills update` always pass an explicit agent selection to the library, from `--agent`, from detection, or, for update, from the agents that read each folder, and never overwrite a modified or unmanaged copy.
  Installation never removes an unselected or previously installed skill, and update never adds a skill other than the foundation skills a folder lacks: it only names the others.
  Deleting files is not part of update's normal operation; it happens only to the old `.agents/seams-skills.json`, which seams wrote, and to an unchanged copy of a retired skill, and only when the user agreed.
- `skills update` never moves `seamsVersion` and never runs from `seams upgrade`.
- `upgrade` never changes a file: it prints the hand-off, and with `--json` the state, and it refuses without a manifest (`cli/src/commands/upgrade.ts`).
- `upgrade record` changes only `seamsVersion` in the manifest, leaves the manifest's other fields as they were, changes nothing when the running release is already recorded, and refuses a manifest that records a newer release than the running one (`cli/test/upgrade.test.ts`).

## Maintenance cautions

The safety rules above rest on [proposal 0016](../../../.agents/proposals/0016-seams-upgrade.md), on the principle [Prefer safe to run over self-cleaning](../principles.md#prefer-safe-to-run-over-self-cleaning), and on the spike that verified the `skills` library at version 1.9 (`skills` is pinned to `^1.9.0`). `scanSkills` finds installations from the library's own list of agents and skills directories, so a new library version that adds an agent needs no change here, but a version that changes where an agent reads skills or how it removes them needs the scan and the removal path in `cli/src/skills/check.ts` checked again.
Keep `cli/skill-hashes.json` current: it must hold every release's hashes, because the history is how seams names the release a copy came from (`fromVersion`) and recognizes a copy that carries no stamp, and a release missing from it leaves such a copy `unmanaged`, which update never touches.
The publish workflow's pull request adds each release's hashes after it ships, and `check --before` fails the next release while one is missing (`.github/RELEASE.md`).
A new bundled skill needs a known `metadata.group` and a valid `metadata.invocation`: group expansion rejects a missing or unknown group, and bundle reading rejects a missing or unknown invocation.
Its frontmatter must end with its `metadata` block, or the bundler's stamp fails the build.
Changing a group changes every installation closure that includes it, so the selection and update tests must change with that intent.
Update must not become a general mechanism for installing every missing skill in a group; its only additive repair is the foundation skills described above, and it names the rest.
Retiring a skill means adding it to `RETIRED_SKILLS` in `cli/src/skills/scan.ts` with what replaced it, so a copy is reported as `retired` and update never refreshes it. `cli/test/skills-check.test.ts` ("update and retired skills") covers the removal paths.
The JSON envelope is stable for consumers, so payload fields change deliberately.
The package tests in `cli/test/package.test.ts` pack the tarball, install it into a temporary project, and exercise the agent and interactive setup modes, so the tarball's contents are part of the checks.
