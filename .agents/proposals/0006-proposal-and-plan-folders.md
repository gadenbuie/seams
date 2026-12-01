---
title: "Proposal and plan folders"
description: "Read when changing how proposals and plans are stored, the CLI document commands, or the propose and plan skills."
status: accepted
created: 2026-12-01
source: a request from the operator on 2026-12-01
---

# Proposal: Proposal and plan folders

Accepted on 2026-12-01.

- **Related:** `.agents/proposals/0003-npm-cli.md` (the CLI), `docs/design/invariants.md` §1 (statement homes)

## Summary

A proposal or plan could be a folder instead of a single file: `.agents/plans/0009-something/index.md` rather than `.agents/plans/0009-something.md`. The folder would hold the document's supporting material next to it, e.g., images, scripts, or reference notes. The CLI would recognize both forms everywhere, `seams new proposal --folder` and `seams new plan --folder` would offer the folder form on request, and the propose skill and guide would say a sentence about it. The single file stays the normal form.

## Motivation

Some proposals and plans want more than one file. A proposal comparing interfaces is easier to read with screenshots beside it; a plan may carry a data fixture, a scratch script, or a long reference table that would bloat the document body or would otherwise have to live in uncommitted notes, which cannot be the only record of anything the work relies on (invariant 8).

What exists today, verified from the code:

- `discoverDocuments` in `cli/src/docs/discover.ts` lists the proposals and plans homes with `topLevelMarkdownFiles`, so a folder proposal's `index.md` would be invisible to `list`, `find`, `read`, and `reconcile`.
- `nextNumber` in `cli/src/commands/new.ts` counts only files, so a folder proposal would not reserve its number, and `openProposals` would not see its status for slug-collision checks.
- `resolveDocuments` in `cli/src/commands/read.ts` resolves a bare name to a file directly inside a home, so `seams read 0009-something` would not find `0009-something/index.md`.
- The propose skill names proposals as files (`NNNN-<slug>.md`), and `docs/guide.md` calls a proposal "a short document in `.agents/proposals/`".

## Agreed

The operator agreed to the following on 2026-12-01.

- **The single file stays the normal form.** A proposal or plan is a folder only when the operator asks for the folder form.
- **The folder form is an explicit opt-in per run.** `seams new proposal --folder` and `seams new plan --folder` create the folder form. No manifest setting switches a home to folder form.
- **A direct child folder of the home that contains an `index.md` is a proposal or plan.** The `index.md` frontmatter is the document's metadata: its status, creation date, title, and description drive discovery, authority labels, collision checks, and numbering. A folder whose name follows the `NNNN-<slug>` convention reserves its number the way a file does.
- **Discovery reads each proposal or plan folder's `index.md` only.** It does not walk the folder's subfolders or index supporting files, so `find` and `list` stay bounded. The document's text links to its supporting files when agents should read them.

## Set aside

- **A manifest setting that switches a home to folder form.** The operator chose the per-run `--folder` flag instead; the file stays the normal form and no manifest schema change is needed.
- **Discovery walking proposal folders.** The operator chose `index.md` only, to keep `find` and `list` bounded; the document text links to supporting files instead.

## Open questions

None.

## Changes on acceptance

### Canon

None. Invariant 1 says a proposal or plan lives in its home; both forms live in the same home, so the statement holds unchanged. The naming convention itself lives in the skills, not canon.

### Work selected

Acceptance selects:

1. The CLI recognizes a proposal or plan in folder form in every command that reads documents: discovery (`discoverDocuments`), `list`, `find`, `read`, `reconcile`, and `check` where they apply. A direct child folder of the home that contains an `index.md` is a proposal or plan; discovery reads the `index.md` only and does not walk the folder's subfolders. The folder's `index.md` frontmatter drives status, authority labels, collision checks, and, when the folder name follows the `NNNN-<slug>` convention, the sequence number in `nextNumber`. `seams read 0009-something`, the folder path, and `0009-something/index.md` all resolve to the document.
2. `seams new proposal --folder` and `seams new plan --folder` create `<home>/<NNNN-slug|slug>/index.md` and the folder, under the same rules as today: never overwrite, refuse to reuse an existing folder or file of the same name, and stop at a similar open proposal unless `--force`. Without `--folder`, behavior is unchanged.
3. One-line guidance in the propose skill's Files section, the plan-writing instruction in the seams-plan skill, and a sentence in `docs/guide.md`, in the operator's plain style.

Acceptance does not select:

- Any change to overviews, canon files, or notes; folders apply only to proposals and plans.
- Migration of existing proposals or plans into folders.
- Any change to the authority model or to the `seams.json` manifest schema.
- Indexing supporting files in `find` or `list`; the document text links to them instead.

Documentation affected: `docs/design/overviews/npm-cli.md` (document discovery and `new` behavior), `docs/guide.md`, `skills/seams-propose/SKILL.md`, `skills/seams-plan/SKILL.md`. No new overview is expected.
