---
title: Adoption follow-through
description: Read when changing how seams-adopt ends an adoption, what adoption commits, and how adoption writes AGENTS.md.
status: accepted
created: 2026-12-01
source: Direct request from the operator on 2026-12-01
---

# Proposal: Adoption follow-through

Accepted on 2026-12-01.

- **Related:** [A local home for working notes](0004-local-working-notes.md),
  [A quickstart for adopted projects](0009-seams-quickstart.md),
  [invariant 1](../../docs/design/invariants.md#1-each-statement-lives-in-the-home-that-matches-its-type),
  and the [guide](../../docs/guide.md)

## Summary

This proposal makes four changes to how `seams-adopt` works and ends.

1. `seams init` installs every seams skill except `seams-adopt`, and hands the adoption skill's text to the running agent transiently, so the single-use skill is never installed in the project and nothing needs uninstalling.
2. Adoption asks the operator what to commit when the project has no clear pattern, with default advice: commit canon and accepted proposals, leave plans to the operator's preference, and keep notes uncommitted.
3. Adoption treats `AGENTS.md` more carefully: it follows the file's established patterns, stays token efficient, points to sources of truth instead of restating them, and leaves advice for one role out.
4. Adoption offers the operator an orientation: a guided tour of the new setup, given at a patient pace, for operators who want one.

It also records, in the guide and elsewhere, the reason behind the commit advice: a proposal records why a decision was made and stays useful long after, while a plan describes work that becomes real in the code and loses its value once the work lands.

## Motivation

Adoption today stops at a report. The skill's output section lists what was created and what still waits for the operator, and then the session ends. Three things are missing at that moment, and one is handled too loosely on the way through.

**Nothing says what to commit.** The only commit rule in seams is that notes stay uncommitted by default (invariant 1 and the guide). Canon, proposals, and plans have no stated default, so every adoption either commits everything or leaves the choice to chance. Verified: `seams-adopt`, the guide, and the invariants mention committing only for notes and for accepted proposals whose durable parts move into canon.

**The single-use skill gets installed.** `seams init` and `seams install` put the seams skills into agent harness directories, at project scope or home scope. The skills stay necessary after adoption: agents keep reaching seams through them, and `AGENTS.md` points to them rather than copying seams into the repository. `seams-adopt` is the exception: within a project it runs once, and the installed copy serves no further purpose. Verified: the CLI has `init`, `install`, and `skills` commands, and `init` already hands the running agent the full text of `seams-adopt`, the same content as `seams skills get seams-adopt`, while also installing the skill.

**The `AGENTS.md` guidance is thin on care.** The skill already says that every line should change how an agent behaves and that the file should point to files instead of copying them. It says nothing about following the patterns an existing `AGENTS.md` already uses, about keeping the file token efficient for every session that loads it, or about keeping role specific advice, e.g., advice only a planner needs, out of a file every agent loads.

**The operator gets no orientation.** Adoption rearranges the operator's documentation and workflow, and then hands back a report. More importantly, seams asks for the operator's active participation, so the operator needs to know how to use it, and nothing today helps them learn what seams is doing in their project or how their previous way of working maps onto it.

## Agreed

### The adoption skill is never installed

- `seams init` does not install `seams-adopt` when it installs into a project. A home-scope install, which serves many projects, keeps the skill.
- `seams init` hands the running agent the adoption skill's text transiently, which is already its behavior, so adoption still runs in the same session.
- After adoption, agents keep reaching seams through the installed skills, and `AGENTS.md` points to them rather than copying seams into the repository.
- There is no uninstall step. The skill is never added, so nothing is removed, and adoption spends no closing effort on it.

### What adoption commits

- Adoption asks the operator what to commit when the project has no clear pattern already.
- The notes' uncommitted default moves out of invariant 1. The guide states the default as advice, and each project's `.gitignore` records the project's actual choice. The rest of the Note entry stays in canon: notes authorize nothing, they are the lowest-weight memory, and general listings and searches omit them.
- The decision is recorded in `.gitignore`: every path the operator keeps out of the repository is ignored there, with a short comment naming what it is and why it stays local. The ignore rules are the durable record of the decision, so future agents can see what is committable without asking, and they commit what is committable.
- The default advice is stated advice the operator can override: canon and accepted proposals are committed; leave plans uncommitted, since plans usually live in the tracker; notes are uncommitted.
- The operator's own leaning is to leave plans uncommitted, because plans are kept in the tracker (kata) in their workflow.
- The reason for this advice belongs in the documentation: a proposal records the why behind a decision and stays useful long after the decision, so it is worth keeping forever. A plan records the path to one outcome, the work makes it real in code, and the code and work record then carry what was decided, so a plan rarely needs to be read again once the work lands.

### Care with AGENTS.md

- Adoption follows the established patterns of an existing `AGENTS.md` instead of replacing its shape.
- `AGENTS.md` stays token efficient, because every agent session loads it.
- `AGENTS.md` orients an agent and states the key workflow constraints. It does not carry advice that matters to one role and not another, e.g., advice for planners but not implementers.
- `AGENTS.md` points to sources of truth rather than restating them. Linking to canon is better than repeating canon.

### Orientation

- After adoption, the skill offers the operator a guided tour of the new setup.
- Some operators will decline, so the offer is a real question and the skill continues either way.
- When the operator accepts, the skill takes a slow, patient, clear educator role, using a few techniques from deliberate learning practice:
  - One stop at a time, and the skill stops and waits after each question instead of answering for the operator.
  - The operator reads the real files: each stop points them to a file and asks them to find and explain a piece, rather than the skill reciting the content for them.
  - Before explaining a piece, the skill asks the operator to predict what it does. A wrong prediction is useful data, and the skill then walks through the actual behavior and says plainly what was off.
  - Pointers start precise, e.g., a named file and section, and loosen as the operator shows familiarity.
  - The tour ends with the operator explaining the setup in their own words, and the skill fills gaps without judgment and without crediting insights the operator did not express.
  - Escapes stay open: the operator can skip a stop or end the tour at any point.
- Throughout, the skill connects each piece to the operator's previous workflow.

## Set aside

- **Canon as the home for the commit defaults.** The operator first chose to put the defaults in invariant 1 and then reconsidered: the defaults are a justified starting point, not an invariant, because operators with different workflows will make different choices. Canon keeps statements the operator stands behind for every project; a starting point a project may override does not carry that weight. The defaults and their framing live in the guide and the adoption skill instead.
- **Invariant 1 as the home for the notes' uncommitted default.** The operator accepted moving the clause out of canon. An invariant holds for every project, but whether notes are committed is a workflow choice that differs across projects, and adoption records each project's choice in `.gitignore`. The guide keeps stating the default as advice.
- **An uninstall offer for the adoption skill.** The operator first chose an uninstall offer for project-scope installs, then replaced it with never installing the skill. Spending the skill's closing steps on an edge case, such as a copy that arrived some other way, wastes tokens; a stray copy can be removed by hand.

## Open questions

None remain for acceptance.
How the guided tour is structured stop by stop belongs to planning and implementation.

## Changes on acceptance

### Canon

In `docs/design/invariants.md`, invariant 1, the Note entry's final sentence changes from:

> Notes are local and uncommitted by default, and general document listings and searches omit them.

to:

> Notes are local, and general document listings and searches omit them.

The uncommitted default then lives in the guide, and each project's `.gitignore` records the project's actual choice. The rest of the Note entry, including that notes authorize nothing and are omitted from general listings, stays in canon.

### Work selected

- `seams init` stops installing `seams-adopt` into a project and keeps handing the skill's text to the running agent, so adoption runs without the skill being installed and nothing needs uninstalling. A home-scope install keeps the skill, since it serves many projects.
- `seams-adopt` gains a commit conversation: when no clear pattern exists, it presents the commit defaults, records the operator's answers in `.gitignore` with a short comment per ignored path, and leaves everything else committable for future agents.
- The `AGENTS.md` section of `seams-adopt` gains the care rules: follow existing patterns, stay token efficient, orient and constrain only, leave role specific advice to the skills, and point to sources of truth instead of restating them.
- `seams-adopt` gains an orientation step that offers a guided tour and, when accepted, walks the operator through the setup one piece at a time in an educator role.
- The guide gains the framing on why proposals are kept and plans are not: proposals record the why and stay useful; plans become reality in code and rarely need to be read again. The guide also keeps stating the notes' uncommitted default, which invariant 1 no longer carries.
- Where `seams-adopt` and the `AGENTS.md` guidance restate the notes' uncommitted default, they instead point to the guide and to the project's `.gitignore` as the record of the project's choice.

Documentation affected: `docs/guide.md`, `.agents/skills/seams-adopt/SKILL.md`, `docs/cli.md`, and the npm CLI design overview, since `init`'s behavior changes. No new design overview is expected.
