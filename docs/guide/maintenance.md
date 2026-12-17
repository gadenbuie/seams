---
title: Maintain a project
description: Find project records, check installed skills, and upgrade an existing project to a new release of seams.
---

# Maintain a project

You can read project files directly or use the optional `seams` command.
If it isn’t installed, use `npx @grrrck/seams` in its place.
For example, run `npx @grrrck/seams list` in your project.

## Find a decision

Suppose you want to know what the project says about preserving local edits.

1. Run `seams list` to see the document types, titles, and descriptions.
1. Run `seams find "modified"` to see matching passages with file names and line numbers.
1. Pick a document.
   Use `seams read outline <document>` to see its headings and `seams read <document> --section "<heading>"` to read one section.
   You can also request a range such as `--lines 10-20`.

A search result tells you where the words appear.
Check the document type and status before [deciding what they mean](decisions.md).
General listings and searches skip local notes.
Use `seams list --type notes` or `seams find "modified" --type notes` to include only notes, or read one by path.

### Read the status before you act

Proposals and plans can be single Markdown files or folders with an `index.md` and supporting files.
Check `status` at the top of the document.
Only an `accepted` proposal selects work.

A plan starts as `draft` until you confirm its outline and read-back.
An `active` plan describes the work in progress.
A `done` plan means all its items have landed, and `abandoned` means the work was dropped or the plan replaced.
The tracker holds the evidence for each item.

### If a document is missing

Try `seams find "modified" --include-all` to search across document statuses, including drafts.
If the document doesn’t appear in `seams list`, check `.agents/seams.json`.
Without that manifest the CLI looks for canon and overviews in `docs/design/`, proposals in `.agents/proposals/`, and plans in `.agents/plans/`.
It also finds an existing `_dev/notes/` when the manifest omits the notes setting.
It doesn’t create a notes folder.

Record custom locations in the manifest.
Only `proposals`, `plans`, and `notes` can be disabled with `null`.
For example, a project that keeps its plans in the tracker can use `"plans": null`.

## Check installed skills

Run `seams skills check` to see the folders your coding agents read and which copies match the package.
Add `--scope global` to check your user installation.
Several agents can share the same copy.

| State       | What it means                                                                           |
| :---------- | :-------------------------------------------------------------------------------------- |
| `ok`        | The copy matches the package.                                                           |
| `outdated`  | It matches an earlier release.                                                          |
| `modified`  | It has changed since installation.                                                      |
| `unmanaged` | seams can’t identify the copy, for instance one installed from GitHub between releases. |
| `retired`   | The package no longer ships this skill. The report names its replacement.               |

`seams skills update --dry-run` previews the update.
Without `--dry-run`, the command refreshes outdated copies, adds missing foundation skills except `seams-adopt`, and removes the old `seams-skills.json` tracking file if it exists.
It lists other missing group members with the command to install them.

Modified and unmanaged copies stay in place for you to reconcile.
At a terminal you can agree to remove an unchanged retired copy.
Check which agents share the folder first.
When an agent or script runs the update, it reports retired copies without removing them.

## Upgrade to a new release

Run the target release’s `seams upgrade` in your project and give the output to your agent.
The command doesn’t edit files.
It uses the version in `.agents/seams.json` to show the [changelog](../changelog.md) sections you need.
Use `--json` for the underlying versions, skill states, and changelog sections.

Your agent explains what the changes mean for your project before running `seams skills update`.
It asks about copies that need your judgment and offers to run `/seams-review` to check the project’s documents against the new instructions.
It finishes with `seams doctor` and `seams check`.

Once you confirm the upgrade is complete, the agent runs `seams upgrade record` to save the version in the manifest.
If you stop partway through, run `seams upgrade` again.
It starts from the last version you confirmed.

[CLI reference](../cli.md) · [Skill groups and installation](skills.md)
