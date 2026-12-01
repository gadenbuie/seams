---
title: Separable documentation and workflow adoption
description: Read when changing how seams separates documentation and planning from its optional implementation workflow, or how users install either part.
status: accepted
created: 2026-12-01
source: Operator request in session on 2026-12-01
---

# Proposal: Separable documentation and workflow adoption

Accepted on 2026-12-01.

- **Related:** [Documentation as part of project memory](0002-documentation-as-memory.md), [An npm CLI for seams](0003-npm-cli.md), [A seams-overview skill](0005-seams-overview-skill.md), and [Adoption follow-through](0008-adoption-follow-through.md)

## Summary

This proposal separates seams' documentation and planning path from its implementation workflow without dividing their genuine shared hand-offs.
A user could adopt documentation and planning with their existing implementation process, adopt the implementation workflow with ready work from another planning process, or adopt both.
Both remain the default, all existing skill names stay unchanged, and the only new skill is `seams-document`.

## Motivation

The current skills and installation experience present seams as one collection.
Someone who wants maintained canon, design overviews, proposals, plans, and documentation review also receives routing and implementation skills.
That makes it harder to see that they can keep their existing implementation process.

Verified from the current files:

- The shared documentation procedure lives in `seams-work/references/documentation.md`, although `seams-work` primarily governs implementation units.
- Six other skills use that procedure: `seams-adopt`, `seams-overview`, `seams-propose`, `seams-plan`, `seams-reconcile`, and `seams-route`.
- A documentation-only installation that omits `seams-work` therefore loses procedures it needs.
  An installation that includes `seams-work` to obtain them also exposes implementation instructions.
- The README and guide tell users to install the whole skills folder because the skills refer to each other.
- `seams init` installs every bundled skill except the transient adoption skill at project scope.
- `seams skills install` supports repeated `--skill` options, but it has no documentation or workflow group.
- Renaming an installed skill would leave its old copy unmanaged and change the name users invoke.
  The CLI has no alias or rename migration.
- The vision already says that seams does not require every file or every skill.
  The accepted CLI proposal says easy setup and skill installation should provide value without requiring a project to adopt a new execution system.

Proposal 0002 previously set aside a focused documentation skill because documentation procedures were deliberately distributed through the existing skills.
Independent documentation adoption gives that choice a new constraint: the shared procedure needs a documentation-owned home that does not require the implementation workflow.

## The boundary

The boundary follows the gradient from documentation to implementation rather than dividing skills by whether they produce documents.
Proposals and plans belong on the documentation side because they record intent, decisions, and selected work.
Routing and implementation belong on the workflow side.

`seams-shape` remains whole because planners use its decomposition and sequencing guidance while routers use its dispatch and flow guidance.
`seams-track` is the middle hand-off to the project's chosen tracking system.

```mermaid
flowchart LR
    subgraph DOCS["Documentation and planning"]
        Overview["seams-overview"]
        Propose["seams-propose"]
        Plan["seams-plan"]
        Reconcile["seams-reconcile"]
    end

    subgraph HANDOFF["Shared shaping and tracker hand-off"]
        Shape["seams-shape<br/>kept whole"]
        Track["seams-track<br/>tracker hand-off"]
    end

    subgraph WORKFLOW["Implementation workflow"]
        Route["seams-route"]
        Work["seams-work"]
    end

    Propose --> Plan
    Plan --> Shape
    Plan --> Track
    Shape --> Route
    Track --> Work
    Route --> Work

    subgraph FOUNDATION["Shared foundation"]
        direction LR
        Docs["seams-document"]
        Adopt["seams-adopt"]
        Orient["seams-orient"]
        Quickstart["seams-quickstart"]
        Docs ~~~ Adopt ~~~ Orient ~~~ Quickstart
    end

    Plan ~~~ Adopt
```

The foundation is disconnected from the path because its skills are used as needed rather than forming a stage.
The invisible alignment link between `seams-plan` and `seams-adopt` only positions the foundation beneath the hand-off; it is not a dependency.

### The groups

| Group | Skills | Responsibility |
| :-- | :-- | :-- |
| Shared foundation | `seams-document` (new), `seams-adopt`, `seams-orient`, `seams-quickstart` | Establish, read, maintain, and explain project information |
| Documentation and planning | `seams-overview`, `seams-propose`, `seams-plan`, `seams-reconcile` | Explain the current system, decide what to build, plan the work, and review information for drift |
| Shared shaping and hand-off | `seams-shape`, `seams-track` | Shape plans and hand ready work to the project's chosen tracker |
| Implementation workflow | `seams-route`, `seams-work` | Carry ready work through implementation, alone or through routed agents |

`seams-document` owns the shared documentation procedure moved out of `seams-work`.
This is the existing procedure in `seams-work/references/documentation.md`, not a new documentation format or a new set of rules.
It tells an agent how to:

- find the project's documentation homes and read only the documents relevant to the task;
- treat documentation as a guide to code and tests rather than proof of current behavior;
- decide when a design overview is worth creating, and scope and structure that overview;
- update user documentation and design overviews affected by a change in the same body of work;
- keep each fact in one owning document and keep status and execution history in working records;
- verify documentation claims, references, and links during review; and
- reconcile stale, duplicated, contradictory, or unused documentation.

For example, an agent adding a CLI option uses this procedure to find the affected CLI documentation and design overview, update them with the code change, and verify the resulting claims against the implementation and tests.
`seams-overview` uses the same procedure when it writes a standalone overview, while `seams-work` uses it when implementation changes affect documentation.
`seams-quickstart` is different: it orients a reader in an existing seams project rather than maintaining documentation.

### What `seams-track` hands off

`seams-track` is not a tracker, database, service, or replacement for kata, GitHub Issues, Markdown files, Linear, or Jira.
It teaches agents how to use the tracker named in the project's `AGENTS.md`, with tracker-specific instructions for kata, GitHub Issues, Markdown, and other systems.

Those instructions cover finding and reading existing work, creating ready units with parents and dependencies, recording progress and decisions, marking open questions, filing backlog items, linking commits, leaving hand-offs, and closing with evidence.

`seams-plan` uses the skill to write ready units into the project's tracking system.
`seams-route` and `seams-work` use the same records to continue implementation.
Another implementation process can also read those ready items without using seams' implementation skills.
The tracker is therefore the hand-off between documentation and implementation, not a requirement to adopt a particular tracker product.

## Adoption modes

| Selection | Installed groups | Hand-off |
| :-- | :-- | :-- |
| `--docs` | Shared foundation, documentation and planning, shared shaping and hand-off | Ready items in the project's tracker move to its existing implementation process; `seams-route` and `seams-work` are not installed |
| `--workflow` | Shared foundation, shared shaping and hand-off, implementation workflow | Ready work from the project's existing decision and planning process moves through seams' implementation workflow |
| `--docs --workflow`, or no group option | The complete collection | The connected path from an idea through implementation |

The same choices apply to `seams init`, `seams install`, and `seams skills install`, so installation and adoption cannot select different boundaries.
Selecting no group preserves the current full installation as the default.
Explicit `--skill` selection remains available for custom installations.

Adoption follows the selected mode:

- Documentation-only adoption sets up the information model and tracker hand-off, but `AGENTS.md` points ready work to the project's existing implementation process rather than to `seams-route` or `seams-work`.
- Workflow-only adoption sets up or reuses the shared information and tracker foundation, then accepts ready work from the project's existing decision and planning process.
- Complete adoption keeps the current connected path.

Cross-skill hand-offs become conditional on the selected groups.
For example, a small accepted proposal can go to `seams-work` in a complete installation or to the project's existing implementation process in a documentation-only installation.
Routing can send an unresolved decision to `seams-propose` when it is installed or record it for the project's existing decision process otherwise.

The implementation workflow is lightweight in a specific sense: it adds two execution-facing skills over shared shaping and tracker infrastructure, it does not require a service or agent runner, small changes can skip the formal proposal and plan, and multi-agent routing is optional.
The user documentation should explain those limits rather than presenting the whole path from an idea to implementation as a single all-or-nothing process.

The existing invariants can remain shared because both adoption modes use the tracker as their work record and hand-off.
They govern authority, accepted work, tracker records, ready units, unanswered questions, coordination, evidence, and documentation maintenance rather than prescribing `seams-route` or `seams-work`.

## Installation and updates

The current skill names remain unchanged.
`seams skills list` shows each skill's group and who may invoke it (`operator`, `agent`, or `any`) so users can discover the boundary without encoding it in every name.
The new `seams-document` name uses a verb like the other skills.

Installation and updates keep the current safety behavior:

- Installation selects skills to add or update; it never removes an unselected or previously installed skill.
- Updates continue to manage the selected copies and may add a newly required shared skill, such as `seams-document`, without adding an unselected documentation or workflow group.
- Existing full installations remain full installations.
- A fresh documentation-only or workflow-only installation stays within that selection on later updates.
- Modified, unmanaged, and divergent copies keep their current protection.

## Agreed

From the operator's request and review on 2026-12-01:

- Make the boundary between documentation support and workflow support clear to users.
- Explain that the workflow layer is lightweight.
- Make it possible to adopt documentation and planning alone, the implementation workflow alone, or both.
- A documentation-only user can keep their existing implementation workflow.
- Treat the boundary as a gradient toward implementation rather than dividing skills by whether they produce documents.
- Place `seams-propose` and `seams-plan` on the documentation side.
- Keep `seams-shape` whole because it is useful in both planning and routing.
- Keep `seams-track` in the middle as the hand-off to the project's chosen tracking system.
- Add `seams-document` as the documentation-owned home for the shared documentation procedure.
- Keep the existing skill names and make group and invocation metadata visible in `seams skills list` and the guide.
- Express the guiding principle in terms of connected documentation, planning, and workflow; respect for operators' existing workflow preferences; access to seams' value without wholesale workflow replacement; and the value of offering the complete path by default without requiring it.
- Selecting both groups is the default when the user gives no group option.
- Include the final Mermaid boundary diagram in this proposal and the user-facing documentation.
  Use flowchart subgraphs for the boundaries, keep the main path horizontal, and show the shared foundation as a disconnected horizontal block centered beneath the hand-off.

## Set aside

- **Installation groups without moving the documentation procedure.** Documentation-only installation would still need `seams-work` and its implementation instructions, so the main confusion would remain.
- **Splitting `seams-shape` between planning and routing.** The operator chose to keep it whole because both sides benefit from the same shaping guidance.
- **A separate documentation-only plan format.** The operator chose `seams-track` as the hand-off to the user's tracking system instead.
- **A `seams-new-*` family for creation-oriented skills.** `seams-overview` also refreshes documents, `seams-propose` handles the full decision lifecycle, and `seams-plan` prepares tracker units.
  The existing `seams new <proposal|plan|overview>` CLI command only scaffolds a document, so similar skill names would confuse two different interfaces.
- **Renaming existing skills into documentation and workflow families.** The operator chose to keep the current names and expose groups through the CLI and documentation instead.
  Renames would also change existing invocations and leave old installed copies unmanaged without a migration.

## Open questions

None.
Acceptance would select the installation flags and adoption behavior described above.
Internal group metadata, update migration, and test structure belong to planning and implementation.

## Changes on acceptance

### Canon

The following changes take effect at acceptance because they record the intent that will guide planning, implementation, review, and other new work.
No invariant changes are needed, and no invariant enters as **Planned**.

#### `docs/design/vision.md`

Add this outcome:

> - A project can use seams' documentation and planning skills with its existing implementation process, or use seams' implementation workflow with ready work from another planning process.

#### `docs/design/principles.md`

Add this principle:

> ## Make room for existing workflows
>
> Documentation, planning, and implementation form a connected path, and the boundary between them is not always sharp.
> Preserve genuine shared procedures and hand-offs rather than forcing every skill or document into a separate category.
>
> Operators often have strong preferences about how their work gets done, shaped by their projects and habits.
> Make seams' core value available without asking operators to replace an existing workflow entirely.
> A project should be able to use the parts that help it and keep the rest of its workflow intact.
>
> Offer the complete path as the default because the workflow skills add value, but do not make adopting that path a precondition for benefiting from seams.
> When a boundary would make a shared procedure less useful or duplicate it, keep the procedure shared and make the hand-off clear.

### Work selected

Acceptance selects these outcomes:

- Add `seams-document` and move the shared documentation procedure from `seams-work/references/documentation.md` into its ownership.
  Update all skill references so documentation and planning installations never require `seams-work` for documentation procedures.
- Define the shared foundation, documentation and planning, shared shaping and hand-off, and implementation workflow groups described above.
- Add `--docs` and `--workflow` to `seams init`, `seams install`, and `seams skills install`.
  Selecting both or neither installs the complete collection; each single option installs its selected groups and their shared dependencies.
  Preserve explicit `--skill` selection and the current project-scope treatment of `seams-adopt`.
- Show group and invocation metadata in `seams skills list` and the guide.
- Update adoption and cross-skill hand-offs for documentation-only, workflow-only, and complete installations.
  Documentation-only projects hand ready tracker items to their existing implementation process.
  Workflow-only projects accept ready work from their existing decision and planning process.
- Preserve selected groups during checks and updates, add `seams-document` to existing installations without adding an unselected group, and keep existing protection for modified, unmanaged, and divergent copies.
- Update `README.md`, `docs/index.md`, `docs/guide.md`, `docs/cli.md`, `docs/design/overviews/index.md`, and `docs/design/overviews/npm-cli.md` for the new adoption modes and skill ownership.
  Include the boundary diagram in the guide, with summaries and links from the README and home page.
- Add tests for default and group installation, group listing, adoption hand-offs, updates, and skill references.
  `make check` passes.

Acceptance does not select separate npm packages, renamed existing skills, a split of `seams-shape`, a new tracker or tracker service, a separate documentation-only plan format, or new workflow orchestration in the CLI.
It does not start the work.

Documentation affected: `README.md`, `docs/index.md`, `docs/guide.md`, `docs/cli.md`, `docs/design/overviews/index.md`, and `docs/design/overviews/npm-cli.md`.
No new design overview is expected; the existing overview index and npm CLI overview can explain the resulting structure and behavior.
