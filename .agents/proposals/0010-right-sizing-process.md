---
title: Right-sizing the process
description: Read when changing how the propose and plan skills decide whether a task needs a proposal, a plan, or neither, and how lightweight review works.
status: accepted
created: 2026-12-01
source: a request from the operator on 2026-12-01
---

# Proposal: Right-sizing the process

Accepted on 2026-12-01.

- **Related:** the principle *Settle consequential decisions before the work, and leave the rest*,
  the principle *Account for the strengths and limits of both parties*,
  [invariant 4](../../docs/design/invariants.md#4-only-an-accepted-proposal-or-a-direct-request-from-the-operator-authorizes-work),
  [invariant 5](../../docs/design/invariants.md#5-each-piece-of-work-has-one-record-in-one-tracker), and
  [invariant 6](../../docs/design/invariants.md#6-a-unit-of-work-is-ready-only-when-no-consequential-decision-is-left-unbound)

## Summary

The propose and plan skills would recognize when a task is too small for the formalisms they
produce, and step out of the way. A task with no open consequential decisions can skip the
committed proposal document and go straight to planning. A task one session can carry can also skip
the plan document and go straight to a work item and implementation. A task that changes canon
always takes a proposal, and so does work that needs coordination across several areas of the
project. The operator still confirms the approach in every case, but the shape of
that review follows the operator's conventions, with the chat as the assumed default.

## Motivation

Canon already holds the pieces this builds on, but the skills don't apply them:

- Invariant 4 says a direct request from the operator authorizes a change, and the principle
  *Settle consequential decisions before the work, and leave the rest* says a mechanical change or a
  well-understood bug fix doesn't need a proposal. Yet `seams-propose` always starts a proposal
  document, even when the operator asks for something in the chat that leaves no consequential
  decision open.
- `seams-plan`'s shape step says one unit when one session can carry it, but the skill still runs
  the full workflow around that one unit: reading shape references, a read-back the operator
  confirms, a plan document with frontmatter and status, and a hand-off to a router. For a single
  small change, the ceremony outweighs the work.
- The principle *Account for the strengths and limits of both parties* asks every convention to
  name the limit it accounts for. The limit here is the operator's time: reviewing a full proposal
  and a full plan for a change they already described in one sentence spends their reading budget on
  decisions they have already made.

Verified against the skills as they stand on 2026-12-01: `seams-propose` has no step that considers
skipping the proposal, and `seams-plan`'s smallest tree (one leaf) still produces a plan document,
a confirmed read-back, and a router hand-off. `seams-work` already handles the direct-request path
well once a work item exists; the gap is between the operator's request and that work item.

## Agreed

- **The test is the decisions the work leaves open, not the size of the work.** A small change to a
  public interface is still consequential; a large mechanical refactor is not. A consequential
  decision is the one invariant 6 already defines: product behavior, persistent data, public or
  shared interfaces, safety, or acceptance. And by definition, anything that changes canon is
  proposal worthy: a task that needs a canon change never skips the proposal.
- **The ladder.** A task that leaves no consequential decision open, needs no canon change, and
  needs no coordination across several areas skips the proposal document and goes to planning. A
  task that also fits one session skips the plan document and goes straight to a work item and
  `seams-work`. Anything else follows the full path as today.
- **Coordination is a second signal, and each project decides what it means.** Work whose parts
  must stay consistent across several areas of the project keeps the proposal even when no single
  decision is consequential, because the proposal records the shared rationale the parts rely on.
  What counts as coordination is subjective by project, so the skills leave the definition to the
  project's canon and fall back on the operator's confirmation of the sizing.
- **Explicit confirmation.** The agent applies the test, states its sizing together with the
  approach in one exchange, e.g., "here is what I would build and what proves it; this skips the
  proposal and the plan", and waits for the operator's confirmation before any work starts. If both
  steps would be skipped, the operator confirms once.
- **No extra record of the sizing call.** The work item's normal body (objective, expected
  behavior, checks) is the whole record. Fresh agents that pick up the task are implementing, not
  auditing the process, and the sizing call adds nothing they need.
- **Review shape follows the operator's conventions.** The skills speak generically about where the
  operator reviews the approach and assume conversation in the chat as the default. A project or
  operator can name another shape, e.g., a Plannotator review or a short markdown file, without
  changing the skills.

## Set aside

- **Size alone decides.** Rejected because size doesn't track risk: a one-line change to a public
  interface is consequential, and a long mechanical refactor is not.
- **Recording the sizing call on the work item.** Rejected by the operator: fresh agents that see
  the task are focused on implementing, not reviewing against a proposal, so the note would add
  maintenance without adding anything they need.

## Changes on acceptance

### Canon

In `docs/design/principles.md`, add the following text at the end of the principle *Settle consequential
decisions before the work, and leave the rest* (wording from the operator):

> Processes in seams scale with the size of the decisions being made, less than with the size of
> the work. For example, a task without consequential decisions may skip the formal proposal
> phase. Changes to canon are a clear signal of highly important decision making. Work that needs
> coordination across several areas also keeps the fuller process, and each project decides what
> counts as coordination.

The confirmation procedure, the review shape, and the ladder's hand-offs stay in the skills. The
principle holds only the repeatable decision: formality is justified by the decisions it settles.

### Work selected

- `seams-propose` gains a right-sizing step before it creates a draft: apply the
  consequential-decision test, including the canon-change exclusion and the coordination signal;
  when the task skips the
  proposal, say so with the approach and get the operator's confirmation in one exchange, then hand
  the work to `seams-plan` with the request, or, when the task also skips the plan, to `seams-work`
  as a direct request. No proposal file is created on either path.
- `seams-plan` gains a matching skip: when the work is one unit one session can carry, leaves no
  consequential decision open, needs no canon change, and needs no coordination across several
  areas, the planner confirms the sizing and
  approach in one exchange, creates the single work item with its **Verify:** criteria in the
  tracker, and hands it off. No plan document and no read-back document are produced.
- Both skills phrase the review shape generically, with conversation in the chat as the assumed
  default, so a project can name another shape without changing the skills.
- The guide's description of the flow from idea to work gains a short passage on when a task skips
  the proposal or the plan.

**Not selected:** no changes to the CLI, to `seams-work`, to `seams-route`, to the proposal and
plan statuses, or to any invariant. Invariant 4 still requires a work record for every piece of
work, including the paths that skip a proposal or plan.

Documentation affected: `docs/guide.md` (the flow from idea to work). No design overview changes;
the overviews describe documentation flow and the CLI, neither of which this changes.
