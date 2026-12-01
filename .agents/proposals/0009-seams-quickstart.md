---
title: A quickstart for adopted projects
description: Read when deciding how fresh agents and operators orient themselves in a project that already uses seams.
status: accepted
created: 2026-12-01
source: The operator's backlog, raised during [Adoption follow-through](0008-adoption-follow-through.md)
---

# Proposal: A quickstart for adopted projects

Accepted on 2026-12-01.

- **Related:** [Adoption follow-through](0008-adoption-follow-through.md) and the
  [guide](../../docs/guide.md)

## Summary

seams would gain a `seams-quickstart` skill and a `seams quickstart` command that orient any agent, or the operator, in a project that already uses seams.
Both share one text: a quick introduction to seams, the types of information a project holds and where each lives, and an overview of the CLI.
The skill points at `.agents/seams.json` for direction; the command inlines the actual locations it reads from the manifest.

## Motivation

Today the only seams skill that explains seams from nothing is `seams-adopt`, and it runs once per project.
After adoption, a fresh agent in a new session relies on `AGENTS.md` pointers and its own reading of the repository.
The guide explains seams to operators, but agents don't read it unprompted, and it is written for a person deciding, not for an agent about to work.

Verified from the code and files:

- The CLI command registry has `init`, `install`, and `skills` commands, and no quickstart command.
- `seams init` prints an instruction block to the running agent so it can continue in the same session even before its harness loads newly installed skills. A quickstart command could follow the same pattern.
- The skills carry their own procedures, but none of them orients a reader in an already adopted project as its whole job.

The gap becomes sharper if [adoption follow-through](0008-adoption-follow-through.md) lands, because adoption then offers to uninstall the `seams-adopt` skill it used.
The operator's view: if removing `seams-adopt` leaves no durable advice about how to use seams, the quickstart fills that gap.

## Agreed

### What the quickstart covers

- A quick introduction to seams.
- The different types of information a project holds and where each lives. The list goes beyond seams' own homes and includes user-facing documentation, code, and code comments, so an agent considers them too.
- An overview of the seams CLI, so agents are more likely to use it.
- The text is token efficient and relevant to any agent in the project, the way `AGENTS.md` is.

### Who runs it

- The operator or a model. The skill serves both; the command serves the same text to either.

### What the CLI prints

- `seams quickstart` prints markdown more or less the same as the skill's text.
- The skill file is the source of truth. Someone who installs the skills with `npx skills` directly, without the seams CLI, still gets the full quickstart text.
- The command reads the skill file and interpolates the location sections, using HTML-comment markers in the skill text that the CLI replaces with locations interpolated from `.agents/seams.json`. Whether the CLI replaces paths surgically or replaces the whole marked block wholesale is an implementation choice.

### Relation to AGENTS.md

- The quickstart points at sources of truth, with `.agents/seams.json` as the machine-readable direction for where each type lives. It does not restate `AGENTS.md` or canon.

## Set aside

None yet.

## Open questions

None remain for acceptance.
Whether the CLI replaces marked paths surgically or replaces the whole marked block belongs to planning and implementation.

## Changes on acceptance

### Canon

None. The discussion settled the design without needing a new canon statement.

### Work selected

- A `seams-quickstart` skill whose text covers the agreed scope: a quick introduction to seams, the types of information a project holds and where each lives, including user-facing documentation, code, and code comments, and an overview of the CLI. The text is token efficient, relevant to any agent, points at `.agents/seams.json` for direction, and carries HTML-comment markers around the location sections.
- A `seams quickstart` command that reads the skill file as its source of truth and prints the text with the marked sections interpolated from `.agents/seams.json`.
- The skill serves operators and models alike, so its metadata allows both.

Acceptance does not select a project-level override of the quickstart text, per-project tailored variants, or changes to other skills beyond any pointer updates they need.

Documentation affected: `docs/cli.md` and the npm CLI design overview, since a new command is added. No new design overview is expected.
