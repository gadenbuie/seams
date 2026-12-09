# Write the manifest

Write the project manifest after the operator chooses the documentation homes.
The manifest is `.agents/seams.json`, tracked in Git, and it is the machine-readable record of where each document type lives. `AGENTS.md` still states the authority rules every agent needs, e.g., that canon changes only with the operator's approval; the manifest records the homes themselves.

The CLI is optional.
Every step below also works with ordinary file edits when the CLI is not installed.

## Write the file

Write `.agents/seams.json` exactly in this shape, with the chosen paths:

```json
{
  "$schema": "https://pkg.garrickadenbuie.com/seams/schemas/v1/seams.schema.json",
  "schemaVersion": 1,
  "seamsVersion": "0.1.0",
  "paths": {
    "design": "docs/design",
    "overviews": "docs/design/overviews",
    "proposals": ".agents/proposals",
    "plans": ".agents/plans",
    "notes": "_dev/notes"
  },
  "reconcile": {
    "lastReconciledRevision": null
  }
}
```

- Set each `paths` entry to the chosen home, relative to the repository root.
  Use the example values when the project uses the default layout.
- `paths.notes` is optional: set it to the notes home the operator confirmed, as `<skills>/seams-adopt/SKILL.md` describes.
  When the manifest omits `notes`, the CLI still discovers an existing `_dev/notes/`, and when that folder is absent the project simply has no notes.
- `paths.proposals` and `paths.plans` also accept `null`: the project deliberately keeps no such home, so the CLI treats the home as unused instead of missing.
  Workflow-only adoption writes `null` for both when the project has no proposal or plan homes of its own, and records the project's existing homes when it has them.
  Documentation-only and complete adoption use the chosen homes instead of `null`.
- Set `seamsVersion` to the installed package version when the CLI is available, e.g. from `seams --version`; otherwise leave `0.1.0`.
- Leave `reconcile.lastReconciledRevision` as `null`. `seams reconcile record` sets it after a review of the records.
- Add `reconcile.defaultBranch` only when recorded revisions must be on a local branch other than the one the remote's default branch names, and `reconcile.remote` only when that remote isn't `origin`.
- Keep the `$schema` URL as written; editors use it.

The manifest must name any home that differs from the default layout.
Commands may fall back to the conventional layout when the manifest is absent, so a project with a custom home always needs this file.
No command creates a directory for any home, and reading never warns about a missing notes directory, whether the home comes from the manifest or from existing-folder detection.

## Validate

When the CLI is available, validate the manifest with `seams doctor`.
When the installed version has no `doctor`, validate the file against the schema that `seams schema` prints, using any JSON Schema validator.
Without the CLI, check the file by hand against the example above: the field names, `schemaVersion`, and paths that are relative, with no leading slash, no drive letter, no backslash, and no `..` segment.

Reading the manifest never rewrites `schemaVersion` or `seamsVersion`.
Only an intentional initialization or migration writes those fields, and `seamsVersion` moves to a newer release only through `seams upgrade record`, after the operator confirms an upgrade.

## Record it in AGENTS.md

Add one line to the project's `AGENTS.md` naming `.agents/seams.json` as the machine-readable record of the documentation homes.
Keep the authority rules where they are: canon ownership, tracker choice, and safety limits stay in `AGENTS.md`, and the manifest carries only paths.

## Migrate frontmatter in an existing project

After the homes are chosen, recorded, and cut over, give the existing documents the frontmatter the seams tools read.

- Canon files and design overviews, including both index files: add `title` and a short `description` that says when to read the document.
  Set `title` to the file's H1 text when it has one, and leave the H1 in place.
- Proposals and plans: add `status`, `created`, and `source` when the source is known.
  Plans use `draft`, `active`, `done`, `abandoned`.
  Proposals use `draft`, `accepted`, `rejected`, `deferred`, `withdrawn`.
  Set each status from the document's real state, and don't turn old plans into active work.
- Remove what the frontmatter now duplicates, e.g. a `Created:` line or the bare status value in a body status line.
  Keep what the frontmatter can't hold: the decision date and any reason a body status line carries, e.g. `accepted on 2026-11-23` or why a proposal was rejected or withdrawn.
  Keep the rest of the body unchanged.

Don't edit canon prose while migrating frontmatter.
Canon content changes go through the operator.
