---
title: Skill audit and consolidation
description: Read when deciding whether each seams skill justifies its existence, or when merging, moving, or retiring a skill, or writing a skill's description.
status: accepted
created: 2026-12-08
source: Operator discussion during proposal 0014 about the number of skills and when each one gets loaded
---

# Proposal: Skill audit and consolidation

Accepted on 2026-12-08.

- **Related:** [Drift, review, and reconcile](0014-drift-review-and-reconcile.md), [Separable documentation and workflow](0011-separable-documentation-and-workflow.md), [The seams-overview skill](0005-seams-overview-skill.md), [The seams-quickstart skill](0009-seams-quickstart.md), and [Give each reader only what its task needs](../../docs/design/principles.md#give-each-reader-only-what-its-task-needs)

## Summary

This proposal records an audit of every seams skill and the changes that follow from it.
It adds two principles about skills to canon: keep the core in the documentation skills, and add a skill only for a moment no skill covers.
Measured against them, ten skills have a clear moment of their own, and two, `seams-document` and `seams-shape`, only hold references that other skills read.
`seams-shape` retires into the two skills that use it, `seams-document` moves into `seams-quickstart`, every description is rewritten to say only when to use the skill, and the CLI learns to handle retired skills in installations.

## Motivation

Every skill adds a name to learn, a description an agent has to weigh, and a folder to install and keep current.
The operator has found that they can't tell when to invoke some skills, e.g., they would not think to load `seams-document` during a review unless told why and how.
A skill whose moment nobody recognizes doesn't get loaded, so its guidance only works when another skill points to it by path.

Proposal 0014 raised the question while deciding where review guidance belongs, and it gave review a skill of its own, `seams-review`, which also absorbs `seams-reconcile`.
The two principles behind that choice first came up there, and the operator moved them here, where an agent looking for why the skills are divided as they are is most likely to find them.
The operator asked for the audit to be done now, so that this proposal could turn its results into concrete changes.

## Audit

### Method

The audit covers the twelve skills that remain after proposal 0014: it adds `seams-review` and retires `seams-reconcile`.
For each skill, it read the `SKILL.md` and its references, found every skill and file that points to it, and read its frontmatter.
It asked three questions:

1. **Moment:** does the skill have a moment of its own, a reader and a time to load it, that no other skill covers and that its reader will recognize?
1. **Description:** does the description say only when to use the skill?
1. **Overlap:** does the skill repeat guidance another skill owns, or depend on another skill's files?

### Results

| Skill | Group | Invocation | Its moment | Finding |
| :-- | :-- | :-- | :-- | :-- |
| `seams-adopt` | foundation | operator | Setting up seams in a project, once | Keep |
| `seams-quickstart` | foundation | any | Arriving in a seams project; `seams quickstart` prints it | Keep |
| `seams-orient` | foundation | agent | Before asking the operator something, explaining, or reporting | Keep |
| `seams-document` | foundation | agent | None of its own | Move into `seams-quickstart` |
| `seams-review` | foundation | any | Reviewing a change, an epic, or the records (from 0014) | Keep |
| `seams-overview` | docs | operator | The operator asks for an overview outside a unit of work | Keep |
| `seams-propose` | docs | operator | Deciding what to build | Keep |
| `seams-plan` | docs | operator | Turning a proposal into units | Keep |
| `seams-shape` | handoff | agent | None of its own | Retire |
| `seams-track` | handoff | agent | Reading or writing the tracker | Keep, in the workflow group |
| `seams-route` | workflow | operator | Running planned work through agents | Keep |
| `seams-work` | workflow | agent | Starting, resuming, or finishing one unit | Keep |

Notes on the skills kept:

- **`seams-adopt`** runs once per project.
  A project-scope install leaves it out, and `seams init` tells the agent to read it with `seams skills get seams-adopt`, so its size costs nothing after adoption.
- **`seams-quickstart`** is the one skill an agent meets on arrival.
  Its list of CLI reading commands repeats the "Discover and read" steps in `seams-document`'s procedure.
- **`seams-orient`** is loaded by name from many skills, before a question, a read-back, or a report, and its moment is easy to recognize.
- **`seams-overview`** reads its writing rules by path from the "Create a design overview" section of `seams-document`'s procedure, so it depends on wherever that procedure lives.
- **`seams-plan`** reads `seams-shape`'s references by path in its step 1b, and its "What a router expects" section and its tiers are written for `seams-route`.
  Separating those router-specific parts is left to a later proposal.
- **`seams-route`** reads `seams-shape`'s references by path in its step 1b, and its reviewer and triage roles move to `seams-review` under 0014.
- **`seams-work`** points to both `seams-quickstart` and `seams-document` before it starts work.

### `seams-document` is a folder for a shared reference

`skills/seams-document/SKILL.md` is eighteen lines long.
It tells the agent to follow `references/documentation.md` and says nothing else.
The reference, about 150 lines, is the real procedure: discovering documentation, notes, creating an overview, maintaining documentation during work, review, and reconciliation.

Other skills read the reference by path, not by loading the skill: `seams-work`, `seams-overview`, `seams-plan`, `seams-adopt`, `seams-propose`, and `seams-route`, along with five of route's role files and its subagent prompt template.
`seams-reconcile` also read it, until 0014 retired it.
Proposal 0011 created the skill because the procedure used to live inside `seams-work`, in the workflow group, and a documentation-only installation needed a foundation-owned folder for it.
So the procedure has many moments, but the skill has none of its own.
Proposal 0014 already moves the procedure's review and reconciliation sections into `seams-review`.

### `seams-shape` is loaded only alongside two other skills

The `seams-shape` description says "Load alongside seams-plan and seams-route."
Both of those skills tell the agent, in their own step 1b, to read `seams-shape`'s reference files by path before any planning or scheduling decision.
The guide says `seams-shape` "stays whole because planners and routers both use it", and it is the reason the "shared shaping and hand-off" group exists alongside `seams-track`.
Its `SKILL.md` is mostly a map telling planners and routers which reference to read.
It has a case for when neither skill is running, but its moment always arrives inside a planning or routing session.

### Every description mixes what the skill does with when to use it

Every current description explains what the skill does, and most also list the steps it covers, before or after saying when to load it.
The twelve current descriptions run from about 250 to 570 characters each, about 5,200 in all, and an agent weighs every installed description when it decides what to load.
The agreed descriptions below say only when to use each skill, speak to the model directly, and run about 150 to 300 characters.
`seams-review`'s description, agreed in 0014, already follows the rule.

| Skill | Proposed description |
| :-- | :-- |
| `seams-adopt` | Run only when the operator asks to set up seams in a project, or to move an existing project's documentation and work tracking to seams, as `/seams-adopt [notes]`, or when `seams init` tells you to read this skill. |
| `seams-quickstart` | ALWAYS load this skill before you do any work in a project governed by seams, i.e., one with `.agents/seams.json`, `docs/design/`, or an `AGENTS.md` that mentions seams. If this skill is installed in the project, the project uses seams: load it. Load it again before you change behavior that user documentation or a design overview describes. |
| `seams-orient` | Load before you ask the operator for a decision, answer, approval, or choice; before you write a read-back or a report of landed work; when the operator asks to be caught up or for an explanation; and before you write a design overview or user documentation. |
| `seams-overview` | Run only when the operator asks to create or refresh a design overview, as `/seams-overview <subject \| path-to-overview> [notes]`. |
| `seams-propose` | Run only when the operator asks to explore an idea or a question as a proposal, or to continue, accept, reject, defer, or withdraw one, as `/seams-propose <idea \| question \| proposal path> [notes]`. |
| `seams-plan` | Run only when the operator asks to turn an accepted proposal, a tracker item, or a direct request into planned units of work, as `/seams-plan <proposal path \| tracker reference \| description> [notes]`. |
| `seams-track` | Load whenever you read or write the project's work tracker, e.g., to find, create, update, or close a work item, record a decision or an open question, or file a backlog item. |
| `seams-route` | Run only when the operator asks to run planned work through agents, as `/seams-route <tracker reference> [notes]`. |
| `seams-work` | Load when you start, resume, or finish implementation work in a project that has `docs/design/` or an `AGENTS.md` that mentions seams. If a router gave you a role file, follow it, and load this skill only for a question the role file leaves open. |

The quickstart description uses strong language on purpose, so an agent in a project governed by seams loads it before anything else, and its last sentence covers the documentation procedure that moves into it.

### Removing a skill touches installations

Today, no CLI command removes an installed skill.
When a recorded skill is no longer in the running package, `seams skills check` reports it as "not bundled with the running package; cannot repair" (`cli/src/skills/check.ts`).
`seams skills update` also hard-codes `seams-document` as the one shared skill it adds to existing installations (`REQUIRED_SHARED_SKILL` in the same file).
Retiring a skill therefore needs a plan for the copies already installed.

## Agreed

- The audit is done now, and this proposal turns its results into concrete changes, separate from 0014 and following it.
- Every skill has to justify its existence against the principle that a skill earns its place by being loaded at the right time.
- A small skill that is easy to invoke at the right time carries extra weight against fewer skills.
  This is why 0014 adds `seams-review`, and it is the test this audit applies.

### Every skill justifies its existence

- A skill earns its place by being loaded at the right time.
  Its moment has to be one that no other skill covers and that its reader will recognize.
- A small skill with a clear moment is better than guidance placed inside a skill that is unlikely to be loaded at that moment.
  The operator would not think to load `seams-document` during a review unless told why and how, which is why proposal 0014 gives review its own skill.
- This becomes a principle, with the text under "Canon" below.

### Core advice lives on the documentation side

- What matters most is the documentation-only installation and the complete installation.
  The workflow skills are additive: they improve behavior when installed.
- Anything important and core to seams lives in the foundation and documentation skills, not only in a workflow skill.
- A workflow-only installation is a compatibility option.
- This becomes a principle, with the text under "Canon" below.

### Descriptions say only when to use the skill

- Every skill's description is entirely a "when to use this" trigger.
  For a skill the model invokes, the description speaks directly to the model and tells it when to load the skill.
- Anything else, e.g., what the skill does or what it checks, is learned from the skill's body once it is loaded, so the description doesn't spend tokens on it.
- Every skill's description is rewritten to follow this rule.

### `seams-document` moves into `seams-quickstart`

- The documentation procedure becomes `seams-quickstart/references/documentation.md`, and every skill, role file, and prompt template that names it points to the new path.
- Quickstart's own text tells an agent to follow the procedure when its work changes behavior that documentation describes, and its description says so, which gives the procedure a moment an agent meets before any work.
- The procedure stays whole, as 0011 intended, and every installation still has it, because quickstart is in the foundation.
  It also ends the overlap between quickstart's CLI list and the procedure's discovery steps.
- `seams-document` is retired.

### The descriptions

- Every remaining skill uses the description in the table under "Every description mixes what the skill does with when to use it".
- Quickstart's description uses strong language so an agent in a project governed by seams always loads it, and it treats a project-installed copy of the skill as a sign that the project uses seams.
  It doesn't speak of "arriving" in a project.

### `seams-shape` is retired

- Its references are copied into both `seams-plan` and `seams-route`, so each skill stands alone at its own moment, and a workflow-only installation keeps the guidance for routing.
- A check in `make check` keeps the two copies identical.
- Each skill's instructions point to its own copy, and `seams-shape` is retired.

### Canon names when a copy is acceptable

- *Give each reader only what its task needs* says, "Point to files instead of copying them, so each fact keeps one home."
  The principle gains an exception for a copy that a check keeps identical, with the text under "Canon" below.
  Without it, the record side of `seams-review` would correctly report the copied references as drift from canon.

### `seams-track` joins the workflow group

- With `seams-shape` retired, the hand-off group would hold only `seams-track`, and the operator calls it a workflow skill.
- `seams-track` moves to the workflow group, and the hand-off group goes away.
- A documentation-only installation no longer includes `seams-track`, so its planner goes without the tracker guidance in `seams-track`'s references.
  `seams-plan` reads them only when `seams-track` is installed, and otherwise follows the project's `AGENTS.md` for its tracker.

### Retired skills and missing foundation skills

- The CLI may remove an installed copy of a skill that seams retired, but only when the user agrees.
- At a terminal, `seams skills update` asks whether to remove each retired skill's unmodified copies.
- When an agent or a script runs it, update removes nothing, and it reports the retired copies with the command that removes them.
- Modified copies stay, with a note.
- Update also adds every foundation skill an installation lacks.
  This replaces the single hard-coded `seams-document` case and covers `seams-review` from 0014.
- The same handling covers installed copies of `seams-reconcile`, which 0014 retires, so 0014's retirement lands with this change or after it.

## Set aside

- **Moving the shaping references into `seams-plan` alone**, with route reading them from there. A workflow-only installation, which has no `seams-plan`, would lose the guidance.
- **Keeping `seams-shape` with a sharper description.** Its moment would still always arrive inside a planning or routing session.
- **Leaving retired skills installed and only reporting them.** A stale copy of a retired skill is memory that can mislead an agent.
- **Splitting `seams-document` by moment**, with discovery and notes in `seams-quickstart` and creating an overview in `seams-overview`. Maintaining documentation during work would still land in quickstart, and the procedure would be spread across three skills.
- **Keeping `seams-document` with a trigger-only description.** Its own moment would stay weak.
- **Moving `seams-track` to the foundation, or keeping a hand-off group of one.** The operator calls it a workflow skill, and accepts that a documentation-only planner goes without its tracker guidance.
- **Copying `seams-track`'s references into `seams-plan`.** The operator chose not to add another set of copies.
- **Letting an agent or a script remove retired skills with an explicit option.** Every removal stays with the user at a terminal.
- **Telling the quickstart trigger to load on "arrival".** The operator wants strong language that makes an agent load it in any project governed by seams.

## Open questions

None.

## Changes on acceptance

### Canon

#### `docs/design/principles.md`

Add these two sections after "Make room for existing workflows":

> ## Keep the core in the documentation skills
>
> The rules and procedures at the core of seams, e.g., how authority works, when to ask the operator, and how to judge work against canon, live in the shared foundation and documentation skills.
> The workflow skills build on them and improve how work gets done when they are installed, but they never hold the only copy of a core rule.
> A documentation-only installation is the baseline. A workflow-only installation is a compatibility option, and it may lack some of this advice.
> When a core rule first appears in a workflow skill, move it to the foundation or documentation skill that owns it, and point to it from the workflow skill.
>
> ## Add a skill only for a moment no skill covers
>
> A skill earns its place by being loaded at the right time.
> A new skill needs its own moment, a reader and a time to load it that no existing skill covers, and a description that makes that moment obvious.
> Otherwise add a reference to the skill that owns the moment.
> When guidance would sit in a skill that is unlikely to be loaded at that moment, prefer a small skill with a clear moment.

Add this paragraph at the end of "Give each reader only what its task needs":

> A skill can carry its own copy of a reference that another skill also uses, when each skill needs it at its own moment and must work on its own.
> Keep such copies identical with a check, so the fact still has one version.

These changes take effect at acceptance because they decide where each skill's guidance lives, which the audit applies now and any new skill must follow, and because they permit the copies the selected work creates.
No invariant changes, and none enters as **Planned**.

### Work selected

Acceptance selects these outcomes:

- Every remaining skill's description is rewritten to the agreed text.
- The rule for skill frontmatter in `AGENTS.md` says that a description says only when to use the skill, so later skills follow it.
- The shaping references are copied into `seams-plan` and `seams-route`, a check keeps the copies identical, the two skills' instructions point to their own copies, and `seams-shape` is retired.
- `seams skills update` adds missing foundation skills, asks at a terminal before removing unmodified copies of retired skills, reports retired copies with the command that removes them when an agent or a script runs it, leaves modified copies with a note, and reports what it did.
- The documentation procedure moves into `seams-quickstart`, every skill, role file, and prompt template that names it points to the new path, and `seams-document` is retired.
- `seams-track` moves to the workflow group, the hand-off group goes away, and `seams-plan` reads `seams-track`'s references only when it is installed.

The collection goes from twelve skills after 0014 to ten.

Acceptance does not select any other merge, rename, or change in invocation.
It does not change `seams-plan`'s split between its core and its router-specific parts, which a later proposal handles.

Documentation affected: [the guide](../../docs/guide.md) (the skill tables, the groups and their diagram, the adoption modes, and the sentence about `seams-shape` staying whole), [the design overview index](../../docs/design/overviews/index.md) (the skill table), [the CLI design overview](../../docs/design/overviews/npm-cli.md) (update and retired skills), [the CLI README](../../cli/README.md), `AGENTS.md`, and every skill that names `seams-document` or `seams-shape`.
No new design overview is expected.
