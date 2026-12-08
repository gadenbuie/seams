---
title: Drift, review, and reconcile
description: Read when deciding what counts as drift, how work and records are reviewed against what was intended, and how a review runs after an epic or on a schedule.
status: accepted
created: 2026-12-08
source: Operator discussion about the definition of drift, end-of-epic checks, a recurring tidying cycle, and a review skill
---

# Proposal: Drift, review, and reconcile

Accepted on 2026-12-08.

- **Related:** [Documentation as part of project memory](0002-documentation-as-memory.md), [npm CLI](0003-npm-cli.md), [Separable documentation and workflow](0011-separable-documentation-and-workflow.md), [Eliciting canon](0012-eliciting-canon.md), [Contract-owning overviews](0013-contract-owning-overviews.md), [Skill audit](0015-skill-audit.md), and [drift in the supporting ideas](../../docs/supporting-ideas.md#2-canon-memory-and-drift)

## Summary

seams defines drift as a change in direction that the operator never accepted, which covers only memory that starts to act like canon.
This proposal keeps the word and widens it to every gap between canon, memory, reality, and the operator's intent that nobody decided to accept.
A new foundation skill, `seams-review`, catches drift from two sides: the intent side asks whether what got built is what was wanted, and the record side asks whether the documents describe what got built.
The record side takes over `seams-reconcile`, which retires.
A scheduled review of the records replaces the idea of a separate tidying cycle, and the CLI gains a command that records how far the last review of the records reached.

## Motivation

seams defines drift too narrowly for what it asks agents to catch.
The guide, the reconcile skill, and proposal 0001 call drift "a change in a project's direction that the operator never accepted", which covers only memory that starts to act like canon.
The reconcile skill already checks for more, e.g., a stale design overview or a plan left over from finished work, and neither is a change of direction.
This proposal widens the definition to match what reconcile checks, and to name the kinds of drift nothing checks yet.

The most important unchecked kind is an epic that drifts from what the operator accepted.
Each unit is reviewed against its own work item, and route's triage role says so: "A reviewer checks a change against its predecessor, not against the whole feature."
Route's final review uses the same reviewer role, so nothing compares the finished work with the proposal, the options it set aside, or the read-back the operator confirmed.
Every unit can pass while the whole moves away through many small, reasonable steps, which is the sense of drift in Sidney Dekker's *Drift into Failure*, a source the supporting ideas cite and then set aside.
The review guidance also lives only in route's role files, where a documentation-only project or another review tool can't load it.

Reconcile can't run on a schedule either.
The manifest has a `reconcile.lastReconciledRevision` field, but nothing sets it, and the CLI documents that `seams reconcile` never advances it (verified in `cli/src/commands/reconcile.ts` and its tests).
So a run can't tell where the last one stopped, and nothing says what a recurring tidying run may do while the operator is away.

More checks also raise a risk every review already has: reporting findings because the task said to review.
An agent with little to find works hard to find something, and one with a lot to find can sweep every corner and bury what matters.
Reconcile stops "when the list of findings is long enough to act on", but it also asks for "no findings" under every check, which pushes the agent to walk all of them.

## Agreed

### What drift means

- seams keeps "drift" as its term.
- The guide and `seams-review` define it with a general sentence followed by a list of kinds:

  > Drift is a gap between two things that should agree, which nobody decided to accept.
  > Canon, memory, reality, and the operator's current intent should agree with each other, and drift can open between any two of them.
  > A gap someone accepted carries a marker, e.g., a **Planned** invariant, or a draft or deferred proposal, so drift is a gap with no marker.
  > The most serious kind is memory guiding work as if it were canon, because it changes the project's direction without the operator's acceptance.

- The kinds, in the order a review checks them, from the most to the least influence on future work:

  1. **Memory and canon:** an overview, a draft, or an `AGENTS.md` line steers work as if it were canon.
  1. **Accepted scope and reality:** landed work does more, less, or something different from what the proposal and its read-back selected.
     The intent side catches it in the code.
     The record side catches it in the documents, e.g., a proposal's set-aside option now described in an overview.
  1. **Canon and reality:** an invariant the code breaks, a **Planned** invariant that is now true, or canon that describes behavior the code doesn't have.
  1. **Canon and the operator:** recent decisions contradict a principle without saying so, or a vision outcome no longer guides decisions.
  1. **Memory and reality:** stale user documentation or overviews, and plans or notes about finished work.
  1. **Process and conventions:** gaps visible in the repository, e.g., a decision recorded only in a commit message, a proposal whose status doesn't match what landed, or work that changed canon without a proposal.

- The definition is not canon.
  It lives in the guide, `seams-review`, and the supporting ideas, which explain how the wider sense relates to Dekker's.

### One review with two sides

- `seams-review` is one skill with two sides, and the two sides read different documents.
- **The intent side** asks whether what got built is what was wanted.
  It compares the work with the documents that say what to build: canon, accepted proposals, plans, and the read-back.
  For one unit, that is the work item and canon.
  For an epic, it is the accepted proposal, its read-back, and canon.
- **The record side** asks whether the documents describe what got built.
  It compares user documentation, design overviews, and other memory with the code, the tests, and canon.
  It holds the checks `seams-reconcile` runs today, including memory acting as canon.
- At the end of an epic, both sides run: the intent side checks whether the landed work matches what was accepted, and the record side checks whether the documents caught up.
  Collecting lessons and reporting what became real happen at the end of such a review.
- Each side is its own reference inside the skill, so the skill doesn't grow into one long procedure.
- `seams-reconcile` retires, and its checks become the record side.
- `seams-review` is in the foundation group with invocation `any`, so every installation has it, including a documentation-only project that reviews through its own process or tools.
- Its description is a trigger only, following the rule in proposal 0015 that a description says only when to use the skill:

  > Load when you review a commit range, a branch, or a pull request in a project that has `docs/design/` or an `AGENTS.md` that mentions seams, or when the operator asks you to review an epic or the project's documents, as `/seams-review [proposal | tracker reference | range]`.

  With no argument, the review covers the records since the recorded revision.
- The review section of the shared documentation procedure in `seams-document` moves into `seams-review`, so all review guidance has one home.
- Route points to `seams-review` instead of restating it, and keeps only what is specific to route, e.g., the worktree, the commit range, and how to report back.
- The CLI keeps the names `seams reconcile` and `seams reconcile record`, because they describe the record side's evidence step.

### Principles about skills

- The two principles behind where review lives moved to [proposal 0015](0015-skill-audit.md), where an agent looking for why the skills are divided as they are is most likely to find them: keep the core in the documentation skills, and add a skill only for a moment no skill covers.
- This proposal follows them.
  Review guidance is core advice, so `seams-review` is in the foundation.
  A reviewer recognizes the moment to review, while the operator would not think to load `seams-document` during a review unless told why and how, so review gets a skill of its own.
- A workflow-only installation is a compatibility option.

### Who runs a review, and what an unattended run may do

- The operator, a scheduled run, a route run at the end of an epic, or another agent may start a review.
- The protection comes from what each run may change, not from who starts it.
  Canon changes are always proposals for the operator, under invariant 2.
- A recurring tidying run is `seams-review` on a schedule, reviewing the records over the period since the recorded revision.
  It needs no skill or mode of its own.
- The operator sets up any schedule.
  The skill doesn't describe or manage one, so its description doesn't mention it.
- An unattended run only reports.
  It writes its report, drafts proposals for canon changes, and records findings that need work somewhere durable.
  It changes no documents.

### Review leaves the tracker alone

- A review doesn't inspect or tidy the work tracker's contents.
  The tracker usually lives outside the committed files, so the boundary of what seams owns there is unclear, and a review should not step on another system by accident.
- The record side still checks the repository side, e.g., a document that copies a status the tracker owns.

### Reports stay short and honest

- A review keeps a defense against reporting findings just because the task was to review.
  A short report, or no findings, is a good result.
- The defense also guards against an exhaustive sweep that buries the most important findings.
  The largest problems are often easier to see from a higher level.
- The requirement to report "no findings" under every check is dropped.

### Recording how far the record side reached

- `seams reconcile record <revision>` records a revision as `lastReconciledRevision`.
  The agent runs it explicitly when it has reviewed the records up to that revision.
- The revision is recorded when the report is delivered and its findings are recorded somewhere durable.
  It marks what was reviewed, not what was fixed, so an unattended run doesn't wait on the operator.
- The subcommand refuses a revision that isn't on the repository's main branch, and refuses one that comes before the revision already recorded.
- The main branch is the remote's default branch, unless an optional manifest setting names another.
- Collecting evidence still records nothing.
  When no `--since` is given and a revision is recorded, the evidence command starts from the recorded revision.

## Set aside

- **Separate review and reconcile skills.** An earlier version of this proposal kept them apart. The operator chose one skill with two sides: "review" is a moment people recognize, "reconcile" is one the operator would not think to invoke, and the two sides already read different documents.
- **A separate skill or mode for the recurring tidying run.** It is a review of the records over a period, so it is `seams-review` with that scope.
- **A new word for the wider idea.** "Drift" stays.
- **Defining drift as a list of kinds only.** The general sentence lets an agent recognize a kind of drift the list doesn't name, and the markers for accepted gaps give it a test.
- **Keeping review guidance in the workflow group.** It is core advice, and core advice lives on the documentation side.
- **A review reference inside `seams-document` instead of a new skill.** It would add no skill, but a reviewer is unlikely to load `seams-document` during a review, so the guidance would miss its moment.
- **A description that also says what each side checks.** A description says only when to use the skill; what the skill checks is learned from its body once it is loaded.
- **Renaming the CLI commands to `seams review`.** `seams reconcile` has shipped, and the name describes what the command does: it collects evidence for reconciling the records.
- **Auditing and consolidating the skills in this proposal.** Merging or removing a skill changes public names and the CLI's install handling, so it gets its own proposal.
- **Unattended runs that fix memory.** The operator chose to start with runs that only report. Widening the permission later needs its own proposal, which would also change invariant 4, because a scheduled run is a standing request for a whole class of changes, and invariant 4 authorizes only "that change".
- **Recording the revision only after the operator accepts the report.** An unattended run would wait on the operator before the next run could start from a new point.
- **Review checks of tracker contents**, e.g., open items for landed work or questions never answered. The tracker often lives outside the repository, and a review shouldn't step on another system.
- **Rewording the rolling-wave planning leaf** so it no longer tells an agent to "reconcile" the next wave. The operator didn't select it.

## Open questions

None.

## Changes on acceptance

This proposal changes no canon.
The definition of drift is not canon, and the two principles about skills that earlier versions of this proposal carried moved to proposal 0015.
No invariant changes, and none enters as **Planned**.

### Canon

None.

### Work selected

Acceptance selects these outcomes:

- The guide, `seams-review`, and the supporting ideas share the agreed definition of drift and its kinds.
- A new `seams-review` skill in the foundation group, with invocation `any` and the agreed description, holds the intent side and the record side as separate references.
- The intent side judges a change against what authorized it, at the scope of a unit and of an epic.
  It draws its checks from canon, e.g., a broken invariant, a consequential decision made silently, scope beyond what was accepted, a claim of done without evidence, or documentation the change left stale.
- The record side carries over the checks in `seams-reconcile`, orders them from the most to the least influence on future work, and keeps finding drift separate from collecting lessons and reporting progress.
  It scopes a period from the recorded revision when there is one, records the revision through the CLI when a review finishes, and runs unattended as report only.
- Both sides say plainly that a short report is a good result.
- The review section of the documentation procedure in `seams-document`, and its section on reconciling documentation, move into `seams-review`.
- `seams-route` uses `seams-review` for unit reviews, for a container's closing review, and for the final review of the integration branch, and its reviewer and triage roles keep only what is specific to route.
  The final review compares the branch with the accepted proposal and its read-back.
- `seams-reconcile` retires.
  Installed copies leave through the rule for retired skills in proposal 0015, so this retirement lands with that change to `seams skills update`, or after it.
- Existing installations gain `seams-review` when the CLI updates them, because every installation includes the foundation.
- The CLI gains `seams reconcile record <revision>`, with the refusals and the main-branch rule agreed above, and the evidence command starts from the recorded revision when `--since` is not given.
  The CLI design overview documents the new write.

Acceptance does not select a change to how `seams-plan` divides its core from its router-specific parts, a scheduler or any automation that starts runs, permission for unattended runs to change documents, or review checks of tracker contents.
The operator prefers that a later proposal split `seams-plan`: the planning skill describes readiness and units in tracker terms, and a reference in `seams-route` adds tiers and containers when route is installed.
The current trigger for rolling waves, later work that depends on what earlier work finds out, stays as it is.

Documentation affected: [the guide](../../docs/guide.md) (drift, the skill tables and groups, the stage 5 review), [supporting ideas](../../docs/supporting-ideas.md), [the design overview index](../../docs/design/overviews/index.md) (the skill table), [the CLI design overview](../../docs/design/overviews/npm-cli.md) (the write surface and the reconcile contract), [the CLI reference](../../docs/cli.md), [the CLI README](../../cli/README.md), the manifest schema and [the manifest reference in `seams-adopt`](../../skills/seams-adopt/references/manifest.md) for the main-branch setting, and every skill that names `seams-reconcile`, plus `seams-route`, `seams-document`, `seams-quickstart`, and the new `seams-review`.
No new design overview is expected.
