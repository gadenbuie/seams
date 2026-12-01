---
name: seams-propose
description: "Work with the operator on a proposal: explore an idea or a question, record what you agree, what you set aside, and what is still open, and end with the operator accepting, rejecting, deferring, or withdrawing it. On acceptance, move the durable parts into canon (vision, principles, invariants) with the operator's approval. Run only when the operator asks for it, as /seams-propose <idea | question | existing proposal path> [notes]."
metadata:
  author: Garrick Aden-Buie (@gadenbuie)
  version: "2.0"
  invocation: operator
---

# Write a proposal with the operator

A proposal is how the operator and an agent decide what to build.
It records the question, the options you explored, what the operator agreed, what was set aside, and what is still open.
While it is a draft, it authorizes nothing.
When the operator accepts it, the work it describes is selected, and its durable parts move into canon.
Acceptance changes intent; implementation changes reality.
The accepted canon guides planning, implementation, review, and other new work.
An invariant that existing code doesn't satisfy yet enters canon marked **Planned**, so it binds new work without claiming to describe current reality.

Put the effort here.
Later stages run without the operator only if the proposal and canon answer the questions agents will meet.
Aim for principles that answer whole kinds of questions, not a list of one-off decisions.

## Files

- Proposals live in `.agents/proposals/`, unless the project's `AGENTS.md` names another folder.
- Name each one `NNNN-<kebab-cased-slug>.md`, where `NNNN` is the next unused number, e.g., `0004-offline-sync.md`.
  When the proposal needs supporting files beside it, make it a folder `NNNN-<kebab-cased-slug>/` whose `index.md` is the document, instead of a single file.
- Start from `assets/proposal.md`.
  When the seams CLI is installed, `seams new proposal <slug>` creates the numbered draft from the bundled template, fills the frontmatter `title`, `description`, `status: draft`, and `created`, and stops instead of overwriting an existing file.
  Without the CLI, copy `assets/proposal.md` and pick the next unused number yourself.
  Either way, the frontmatter `status` is the proposal's one status source.
- Canon lives in the named files `docs/design/vision.md`, `principles.md`, `invariants.md`, and an optional `invariants/` folder, unless `AGENTS.md` says otherwise.
  Design overviews in `docs/design/overviews/` are memory, not canon.

## Start

1. Read the project's canon in full.
   It is short on purpose.
1. Read the documentation homes in `AGENTS.md`, the design and overview indexes, and any existing documents the question affects.
   Use `<skills>/seams-work/references/documentation.md` to find them and to decide whether the work is likely to need a new or updated overview.
1. Search `.agents/proposals/` for a proposal on the same question.
   Continue an open draft instead of starting a new one.
   Read rejected and deferred proposals on the topic, so you don't propose what the operator already set aside.
1. Read the code and tests that the question touches, enough to say what exists today.
   Label what you verified and what you inferred.
1. Right-size the request before creating a draft.
   The task skips the proposal when it leaves no consequential decision open, needs no canon change, and needs no coordination across several areas of the project.
   A consequential decision is one about product behavior, persistent data, public or shared interfaces, safety, or acceptance, as invariant 6 defines it.
   A task that needs a canon change never skips the proposal.
   Coordination is a second signal: work whose parts must stay consistent across several areas of the project keeps the proposal even when no single decision is consequential.
   What counts as coordination is left to the project's canon; when canon is silent, the operator's confirmation of the sizing decides.
1. When the task skips the proposal, state the sizing together with the approach in one exchange, e.g., "here is what I would build and what proves it; this skips the proposal", and wait for the operator's confirmation before any work starts.
   If the task also skips the plan, one confirmation covers both.
   No proposal file is created on either skip path.
   The operator reviews the approach wherever the project reviews work; conversation in the chat is the assumed default, and the project or operator can name another shape.
   After the confirmation, offer the next steps, `/seams-plan` with the request or `/seams-work` as a direct request, and let the operator choose.
   Only when running autonomously, with no operator to ask, hand off on your own, to `seams-plan`, or straight to `seams-work` when the task also skips the plan.
1. Otherwise, create the proposal with status `draft`, and fill in the question and the motivation.

## Explore with the operator

- Work at the operator's level of detail: what users will see, what the system will guarantee, and what it costs.
  Leave files and functions to the planner.
- Offer options with tradeoffs and a recommendation, and keep the recommendation separate from the options (`seams-orient`).
  Ask only what you cannot settle from canon or the code.
- Look for established ideas before inventing new ones.
  When a concept already has a name in another field, use plain words, name the source term, and use the source term itself when it gives agents a stronger signal.
- Keep the operator's pace.
  If they ask you to slow down, acknowledge their points and hold your own until they are ready.
- Update the proposal as you go, so it is always the current state of the discussion:
  - **Agreed:** only what the operator agreed to.
    Never record your own suggestion as agreed.
  - **Set aside:** what the operator rejected, with the reason.
  - **Open questions:** what is undecided, and what each option would mean.
- Write for the operator.
  Follow the project's writing rules if it has any.

## Prepare for a decision

Before asking the operator to accept, rework the proposal so it is easy to check:

1. **Sort each agreed point by where it belongs:**

   - a change to vision, principles, or invariants (canon) that can guide work now;
   - work to build (the scope that `seams-plan` will turn into units);
   - a lasting explanation to create or update in user documentation or a design overview as implementation makes it true;
   - background that stays in the proposal as history.

   If a proposal's canon change seems to need implementation before it can land, reconsider its type.
   Rewrite it as intent that can guide work now.
   Otherwise, keep implementation details in the proposal's work section and later in work items, and list lasting explanations as documentation to update when implementation makes them true.
   Do not solve the mismatch by scheduling the canon edit for implementation.
   A **Planned** invariant is different: it enters canon at acceptance and binds new work before existing code satisfies it.

1. **Turn decisions into principles where you can.** If a rejected option or an agreed choice rests on a reason that applies beyond this proposal, write the reason as a principle.

1. **Write the canon changes out exactly,** as the text you would add or replace in each canon file at acceptance.
   Explain in the proposal that these changes take effect at acceptance because they record the intent that will guide the next stages.
   Include **Planned** on each invariant that existing code doesn't satisfy yet, and name the implementation evidence that will support removing the marker.

1. **State what acceptance selects,** and what it does not select.
   Name the affected documentation and whether a new overview is expected.
   Accepting a proposal selects the work it describes.
   It does not start that work or make a planned overview true before implementation.

1. **Resolve or list every open question.** A question left open must not hide a consequential decision that the planner would have to make.

Then send the proposal to the operator for review, using whatever review method the project uses.
When the proposal changes canon, the review request says which changes will apply at acceptance and why, and lists each invariant that will enter as **Planned**.

## Close

The operator decides the status.
Never set it yourself on your own judgment.

The frontmatter `status` field is the proposal's one status source.
Set the status there, and record the decision date and any reason in the body, e.g., a line under the title reading `Accepted on 2026-11-23` or the reason a proposal was rejected.
Never write a body line that only restates the frontmatter status, such as `Status: accepted`; the body line carries the date and any reason.

- **Accepted:** set `status: accepted` in the frontmatter, and note the date in the body.
  Apply the canon changes exactly as written in the proposal, now rather than when the selected work lands, and show the operator the diff.
  In the acceptance report, explain what intent changed and why that canon must now guide planning, implementation, review, and other new work.
  For each **Planned** invariant, say that it binds new work but doesn't describe existing code, and name the evidence that will support removing the marker.
  User documentation and design overviews still change with implementation.
  The proposal becomes history.
- **Rejected:** set `status: rejected` in the frontmatter, and record the date and the reason in the body.
  If the reason applies beyond this proposal, propose it as a principle.
- **Deferred:** set `status: deferred` in the frontmatter, and record the date and what would bring it back in the body.
- **Withdrawn:** set `status: withdrawn` in the frontmatter, and record the date and why it no longer applies in the body.

After acceptance, the next step is `/seams-plan <proposal path>`.
A small proposal whose work is a single clear change can go straight to `seams-work`.

## Rules

- A draft proposal authorizes nothing.
  Do not implement any part of it.
- Never edit canon except to apply changes the operator accepted.
- One proposal per question.
  If the discussion splits into separate questions, start a second proposal and link them.
- Record decisions made in conversation in the proposal in full, never as a pointer to the conversation.
  The next agent will only have the file.
- Temporary research and exploratory material may stay in the project's configured notes home.
  Agreed decisions and any information the proposal relies on are recorded in full in the proposal.
  Notes never gain authority by being linked, so a link to a note is never the only record of a decision, its scope, or its evidence.
