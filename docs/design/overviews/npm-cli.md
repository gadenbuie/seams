---
title: The seams CLI
description: Read when maintaining the seams commands, or when deciding what a command may read, write, or refuse.
---

# The seams CLI

## Scope

The audience is the maintainer of `cli/` and any agent deciding what a `seams` command may do.
This overview covers the design that is hard to recover from code: the information boundary, the authority labels, where each command gets its data, the project manifest, skill installation, and the refusals that keep the tool out of the work.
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
What stays plain: the status reports `check`, `doctor`, `skills check`, and `skills update` print, single-line results such as the path `new` prints, warnings on stderr, and text meant to be copied verbatim. `check` and `doctor` print plain `[status] message` lines, one per report line, with a `fix:` hint indented under its line; a blank line sets `doctor`'s areas apart. `skills check` prints one plain item per skill with an indented `[state]` line per destination, collapsing the copies that share a state and destination onto one line naming their agents, carrying the installed path when the state needs attention, and closing with a sentence naming where the running package's bundled skills live; `skills update` prints the copies it left for manual reconciliation in the same grammar.
The status tags and the `fix:` and `note:` prefixes carry ANSI color when the output goes to a terminal, `NO_COLOR` is unset or empty, and the caller has not passed the global `--agent` flag (`cli/src/output.ts`, `cli/src/commands/check.ts`, `cli/src/commands/doctor.ts`, `cli/src/commands/skills.ts`, covered by `cli/test/output.test.ts`, `cli/test/check.test.ts`, `cli/test/doctor.test.ts`, and `cli/test/skills-check.test.ts`).

## The information boundary

Read commands never write files and never use the network. `list`, `find`, `read`, `quickstart`, `impact`, `schema`, `doctor`, `skills list`, `skills get`, and `skills check` are reads. `doctor` reports and never repairs.

`quickstart` prints the bundled `seams-quickstart` skill's text with the project's homes: `readBundledSkill` in `cli/src/skills/bundled.ts` supplies the skill, and each `<!-- seams:locations -->` ... `<!-- /seams:locations -->` block is replaced wholesale with a block whose homes come from `loadProject` in `cli/src/config.ts`, per key with the conventional fallback.
Without a manifest the homes come from the same resolution, so a project whose conventional design home falls back to `.agents/design` prints `.agents/design/`, and for the usual layout the printed block matches the skill's own block.
The marker lines are removed and the marker pair never reaches the output. `cli/test/quickstart.test.ts` covers the interpolation, the per-key fallback, and the no-manifest `.agents/design` case.
The write surface is deliberate and small. `new` creates one new file, and with `--update-index` it also appends one line to the overviews index, the only existing file it may touch. `skills install` writes selected skill copies, and `skills update` replaces outdated or missing recorded copies and may add the required shared skills at destinations the installation already uses. `init` prints adoption instructions for the selected mode and installs the selected skill closure only when asked (`--install-skills` or an interactive scope answer); at project scope it leaves `seams-adopt` out, and at global scope it keeps the skill. `reconcile` writes only the file `--manifest-out` names, and `reconcile record` rewrites only `reconcile.lastReconciledRevision` in the manifest.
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

## Skill installation: a stable identity and preserved edits

The npm `skills` library does the writes.
Everything it cannot do safely is seams' own preflight in `cli/src/skills/install.ts`.

Group membership lives in each skill's `metadata.group` frontmatter, not in a second list of names in the CLI. `listBundledSkills` in `cli/src/skills/bundled.ts` reads that group and validates `metadata.invocation`; `expandSkillGroups` and `GROUP_CLOSURES` in `cli/src/skills/skillGroups.ts` turn the selectable `docs` and `workflow` groups into skill names.
The `docs` closure contains `foundation` and `docs`; the `workflow` closure contains `foundation` and `workflow`.
Proposal 0015 retired the `handoff` group.
Both flags or neither select the complete collection. `installSkills` combines group selections with explicit skill names by union and deduplicates them, while an explicit-skill-only selection remains custom (`cli/test/skills-install.test.ts`). `seams init` and `seams install` expose the two group flags, and `seams skills install` also accepts repeated `--skill` options.

- The bundled skills come from the repository's `skills/` directory, copied at build and pack time by `cli/scripts/bundle-skills.mjs` (see `cli/src/skills/bundled.ts`).
  A CLI running from a source checkout reads the repository copy, so hand edits show up without a rebuild.

- Seams keeps its own record in `.agents/seams-skills.json` for a project or `~/.agents/seams-skills.json` for the global scope (`cli/src/skills/meta.ts`): for each skill the content hash from `skillFolderHash` in `cli/src/skills/hash.ts`, the skill's own version, the target agents, and the install mode.
  The library's lock files record only paths, so this record is what gives a copy a stable package identity.

- Before the library is called, seams hashes each existing destination copy.
  A modified copy is never passed to the library, because the library would silently overwrite it.
  Install reports it as `skipped (modified)`, and update leaves it for manual reconciliation.
  A byte-identical copy is `unchanged`.
  A byte-identical copy that was never recorded is adopted: install and update record its destination in the metadata and write no file.
  Adoption waits while the skill is recorded at an older hash, because the record holds one hash for all of a skill's destinations and adopting at the bundled hash would relabel the recorded copies as modified.
  Adoption also waits when no install mode fits the copy's on-disk layout, so an adoption never sets up a later rewrite of the copy: update records the record's own mode, or the first mode under which every adoptable destination of the skill classifies `ok` when there is no record, and skips the adoption with a reason when none fits.
  Install names a copy it declined to record in the target's reason, so its output matches the metadata.
  A dry run plans the adoptions the real run would do, applying the same guards and counting a refresh the plan makes as already done (`cli/src/skills/check.ts`).

- The library is only called with an explicit `agents` array from the supported allowlist in `SUPPORTED_AGENTS`, because with none detected it targets every supported agent and creates their directories.
  Telemetry is disabled with `DISABLE_TELEMETRY` before the lazy library import in `library()`.

- Dry run is the preflight alone: it prints what would be written and changes nothing.

- The metadata is written only after the library resolves, so an interrupted write never looks like a successful install: `skills check` reports the destination as `missing` when the copy is absent, or as `modified` when a partial copy differs from the record. `skills update` repairs the `missing` copies.
  A `modified` copy needs manual reconciliation, because update cannot tell a partial copy from a user's edit.

The schema version 1 metadata has an optional `groups` field alongside the per-skill records (`SkillsMeta` in `cli/src/skills/meta.ts`).
A fresh full installation records `docs` and `workflow`, a single-group installation records that group, and an explicit-skill-only installation records an empty list.
Absence marks a pre-group installation, which remains compatible with the legacy full selection. `mergeRecordedGroups` in `cli/src/skills/install.ts` unions later selections with the recorded groups because installation only adds skills; it never removes an unselected or previously installed skill (`cli/test/skills-meta.test.ts` and `cli/test/skills-install.test.ts`).

`skills check` classifies every recorded destination through an explicit table in `cli/src/skills/check.ts`: `ok`, `modified`, `missing`, `unmanaged`, `adoptable`, `outdated`, or `divergent`.
An unmanaged copy splits in two against the running bundle: a copy byte-identical to the bundled copy of the same name is `adoptable`, check reports it as its own state and never counts it in doctor's manual-reconciliation warning, and install and update adopt it by recording its destination in the metadata without writing files; a copy that differs keeps the manual reconciliation path, with the note that the hash cannot distinguish an older version from a local edit. `skills update` replaces only `outdated` and `missing` copies, exactly the ones that are absent or still byte-identical to what seams last wrote, so no user edit can be lost.
Deleting files is not part of its normal operation: it removes only an unmodified copy of a retired skill, and only when the user agreed (see "Maintenance cautions"). `cli/test/skills-install.test.ts` and `cli/test/skills-check.test.ts` cover modified copies, adoption, dry runs, interrupted writes, and updates between package versions.

Update works from the recorded skill copies rather than inferring a new installation from `groups`, and it leaves the field unchanged.
That preserves a fresh documentation-only, workflow-only, complete, or explicit selection without installing other skills from an unselected group.
The required shared skills are the exception: they are the bundled foundation skills except `seams-adopt`, which runs once and a project-scope install leaves out (`requiredSharedSkills` in `cli/src/skills/check.ts`).
When any skill records exist but one of them has none, `updateSkills` calls `planRequiredBackfill` to add only that skill.
The backfill uses existing recorded agents and one install mode, never detects a new agent or invents a destination, adopts a byte-identical copy without writing it, and leaves a modified or divergent copy for manual reconciliation.
An installation with no recorded skills gains nothing, and a pre-group metadata file keeps its absent `groups` field (`cli/test/skills-check.test.ts`).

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
- `skills install` and `skills update` always pass an explicit agent selection, from `--agent` or from detection, and never overwrite a modified, unmanaged, or divergent copy.
  Installation never removes an unselected or previously installed skill, and update never adds an unselected group.
  Deleting files is not part of update's normal operation; it happens only to an unmodified copy of a retired skill, and only when the user agreed.

## Maintenance cautions

The safety rules above rest on the accepted proposal and on the spike that verified the `skills` library at version 1.9 (`skills` is pinned to `^1.9.0`).
The library's placement knowledge is trusted only for the allowlisted agents, so extending the allowlist needs the placement re-verified first.
A new bundled skill needs a known `metadata.group` and a valid `metadata.invocation`: group expansion rejects a missing or unknown group, and bundle reading rejects a missing or unknown invocation.
Changing a group changes every installation closure that includes it, so the selection and update tests must change with that intent.
Update must not become a general mechanism for installing every unrecorded skill in a selected group; its only additive repair is the required shared skills backfill described above.
A skill seams retired (`RETIRED_SKILLS` in `cli/src/skills/check.ts`) is no longer bundled, so update never refreshes a copy of it.
Update removes an unmodified recorded copy only when the caller passes the skill in `removeRetired`, dropping the agent from the record and the record once no agent is left; a shared symlink-mode folder goes only with the last agent.
The `skills update` command fills `removeRetired` by asking once per retired skill, only at a terminal with no agent signal, never in a dry run or with `--json` or `--agent`.
Otherwise every unmodified copy is reported with the command that removes it, and a modified copy is kept for manual reconciliation with a note naming its replacement (`cli/test/skills-check.test.ts`, "update and retired skills").
The JSON envelope is stable for consumers, so payload fields change deliberately.
The package tests in `cli/test/package.test.ts` pack the tarball, install it into a temporary project, and exercise the agent and interactive setup modes, so the tarball's contents are part of the checks.
