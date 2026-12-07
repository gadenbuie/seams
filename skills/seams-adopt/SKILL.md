---
name: seams-adopt
description: "Set up seams in a new project, or move an existing project's documentation and work tracking to seams: create canon and design overviews in docs/design/ or a compatible project-specific home, the .agents/ folders, a short AGENTS.md, and choose a work tracker. For existing projects, sort current documents by type before moving anything. Run only when the operator asks for it, as /seams-adopt [notes]."
metadata:
  author: Garrick Aden-Buie (@gadenbuie)
  version: "2.0"
  invocation: operator
  group: foundation
---

# Adopt seams

Set up only what the project needs now.
A new project needs a short `AGENTS.md`, a few lines of vision, and a tracker.
Principles and invariants come later, from real decisions.
In an existing project, the main risk is turning old notes into rules or old plans into active work, so sort before you move.

Read the project's own instructions and its actual files before editing anything.
Preserve uncommitted work that isn't yours.

Your session may have started with `npx @grrrck/seams init`, which hands adoption to you and installs the seams skills only when the operator opted in.
Continue with the steps below.
The CLI is optional: every step also works with ordinary file edits.

## Skills may not be installed

You may be reading this skill from the CLI bundle (`seams skills get seams-adopt`) in a project with no seams skills installed. `<skills>` below means the directory that holds the seams skill folders.
When the skill files this skill names are not there, read them with the same CLI package and launcher the handoff used for `init`, e.g., `seams skills get seams-document` for `<skills>/seams-document/references/documentation.md`.
Without the CLI, ask the operator for the skill folders.

Do not assume the other seams skills are installed.
Name `seams-propose`, `seams-plan`, `seams-track`, `seams-route`, or `seams-work` as something the project can use only when it is installed; otherwise, say they are available through `seams skills get <name>` and let the operator decide whether to install them with `seams skills install`.
Whether the skills are installed does not change the adoption mode, and the handoff's mode applies even when nothing is installed.

## Determine the installation mode

Adoption follows the skill groups the project selected, so determine the installation mode before you set anything up.
The mode is one of three values, each a selection of skill groups the project uses, whether or not the skills are installed yet:

- **documentation-only**: the shared foundation, the documentation and planning skills, and the shared shaping and hand-off skills are selected, and ready work goes to the project's existing implementation process;
- **workflow-only**: the shared foundation, the shared shaping and hand-off skills, and the implementation workflow skills are selected, and ready work comes from the project's existing decision and planning process;
- **complete**: every group is selected, and the connected path from an idea through planning to implementation holds.

Determine the mode from the evidence, in this order:

1. When this session began with `seams init`, use the adoption mode its instructions name, even when it installed no skills.
1. Otherwise, read the installed skills: the project's `.agents/skills/` folder, the harness's skills directory, or the `groups` record in `.agents/seams-skills.json`.
   The documentation and planning group is present when `seams-propose` or `seams-plan` is installed, and the implementation workflow group is present when `seams-route` or `seams-work` is installed.
1. When the evidence cannot distinguish the mode, e.g., a custom selection of explicit skills or no installed skills at all, ask the operator which mode the project uses instead of guessing.

Do not add a mode file or a manifest entry for the mode.
Keep the mode in the adoption report and record the mode's hand-off line in `AGENTS.md` when the mode has one, whether or not the installer recorded a skill selection.
Let the mode guide every step below.

## Agree before you write

Before you create, move, or rewrite any project file, tell the operator in plain language what adoption will do and get their agreement.
Cover the adoption mode and why you chose it, whether the seams skills are installed, what you would create or move, and the `AGENTS.md` line that introduces the CLI when adoption started with `seams init`.
Reading the project needs no agreement; writing does.
Ask again before any later step that goes beyond what the operator agreed.

## Choose the design root

1. Keep a useful existing home for the same kind of documentation.
   Record it in `AGENTS.md` instead of moving documents to a new default.
1. Otherwise, use `docs/design/` when it can coexist with package builds, generated documentation sites, and the project's publishing conventions.
   Move generated output or exclude maintainer-only source files when the project's tools allow it.
1. When repo-level `docs/` is unavailable, use `.agents/design/` with the same structure.
   Ensure Git tracks the files and agents can discover them through `AGENTS.md`.
   Stop and ask the operator when ignore rules or local conventions would leave the documents untracked or hard to find.

Use `<design-root>` below for the chosen path.
Follow `<skills>/seams-document/references/documentation.md` when creating or moving design overviews.

## The layout

```text
AGENTS.md            where things live, which tracker to use, how to run checks
<design-root>/      the chosen design root
  index.md           navigation for canon and design overviews
  vision.md          purpose, users, outcomes, non-goals
  principles.md      how the project decides between options
  invariants.md      rules that must hold; planned ones are marked Planned
  invariants/        optional canon files when invariants are split by topic
  overviews/         maintained memory about the current design
    index.md         navigation for the overviews
    <system-or-subsystem>.md
    concept_<topic-slug>.md  optional standalone cross-cutting concept
    flow_<flow-slug>.md      optional standalone cross-subsystem flow
.agents/proposals/   proposals (seams-propose)
.agents/plans/       plans
_dev/notes/          local working notes
<tracker>            work items: kata, GitHub issues, Markdown, or another tracker
```

Whether each home is committed is the project's choice.
The seams guide states the commit defaults as advice, and the project's `.gitignore` records which homes stay out of the repository (see "Choosing which documents to commit").

The named root files and optional `invariants/` folder are canon.
Everything under `overviews/` is memory.
The index files provide navigation and don't make independent rules.
When invariants are split by topic, `invariants.md` becomes an index and each invariant lives in exactly one topic file.

Most concepts and flows belong in their owning subsystem overview.
Use the optional prefixes only for standalone documents that cross subsystem boundaries or need shared links.
Don't create an overview for every file, feature, or unit of work.

If the project already keeps these things under other names, keep its names and record where each type lives in `AGENTS.md`.
The types and their limits matter, and the file names do not.

The layout above is the complete mode.
Documentation-only adoption keeps every home shown.
Workflow-only adoption keeps the canon, overviews, notes, and tracker homes, and adds the proposal and plan homes only when the project already has them, as "The project manifest" says.
Do not create empty proposal or plan homes for a workflow-only project that has none.

## The project manifest

After the operator chooses the documentation homes, write `.agents/seams.json` as the machine-readable record of where each type lives, and record it in `AGENTS.md`.
Follow `<skills>/seams-adopt/references/manifest.md` for the manifest shape and validation, and for migrating frontmatter in an existing project.
In a workflow-only adoption, record the project's existing proposal and plan homes when it uses them, and write `null` for the homes it does not use, as the manifest reference describes.
Do not create a home only to fill its manifest entry.

## The notes home

Working notes are a scratch pad for short-lived experiments, research, and background.
They are ancillary to the project's decisions and do not change its intent or direction.
Seams recommends ignoring the notes home by default.
A project can choose to commit notes, but if the operator has no preference, leave them uncommitted.
A project does not need notes, so adoption never chooses a notes home on its own.

Before suggesting a home, search the project's existing conventions:

- `AGENTS.md` and `.agents/seams.json` for a declared notes home;
- `_dev/notes/`, `docs/notes/`, and `.agents/notes/` for an existing folder.

Present the candidates you find to the operator.
When nothing exists, suggest `_dev/notes/`.
The operator confirms the home before you create it or record it.

Once the operator confirms the home:

1. Record it as the manifest's `paths.notes` entry, and name it in `AGENTS.md` as a scratch pad for short-lived, lowest-weight project memory.
1. Create the directory only when the operator wants a home now.
   The CLI reads an existing notes folder and never creates one.

The commit conversation ("Choosing which documents to commit") decides which document homes the project commits and which it excludes.

## AGENTS.md

`AGENTS.md` is read in every session, so every line should change how an agent behaves.
Keep it short, and point to files instead of copying them.
When the project already has an `AGENTS.md`, follow its established patterns instead of replacing its shape.
Keep the file token efficient, because every agent session loads it.
Orient and constrain only: advice that matters to one role, e.g., advice only a planner needs, belongs in the skills.
Point to sources of truth instead of restating them, so linking to canon beats repeating canon.
Write each line as an instruction to the agent, not a description of the project: "Use `.agents/proposals/` for proposals; they have no authority until accepted", not "Proposals live in `.agents/proposals/` and authorize nothing until accepted".

Include:

- one or two sentences on what the project is;
- where canon lives, and that canon changes only with the operator's approval;
- where design overviews and user documentation live;
- use the proposals home for proposals and the plans home for plans; a proposal has no authority until it is accepted;
- keep ephemeral notes in the notes home, the scratch pad for short-lived work;
- respect `.gitignore`: never force-add a document it ignores;
- the manifest `.agents/seams.json` as the machine-readable record of the documentation homes;
- the tracker, and the `seams-track` reference to use;
- setup and check commands;
- safety limits, e.g., what agents must never run or touch.

When adoption started with `seams init`, either through its agent handoff or because the operator says they used it to start adoption, add one short line about the CLI.
Otherwise, omit it.
For example:

> You can use the seams CLI to work with this project's design and memory documents: `seams list` to browse, `seams find <query>` to search, and `seams read <path>` to read.
> If `seams` is not on your PATH, use `npx @grrrck/seams` or read the files directly.
> Run `seams quickstart` for a short introduction.

The installation mode adds at most one hand-off instruction, written like the lines above and never as a description of the workflow:

- documentation-only: send ready tracker items to the project's existing implementation process;
- workflow-only: where ready work comes from, where unresolved direction goes, and that implementation runs through `seams-route` or `seams-work`;
- complete: no hand-off line; the homes above and the tracker carry the flow.

When a line names a seams skill that is not installed, add how to get it (`seams skills get <name>`) or leave the skill out.
Leave out feature lists, architecture essays, and anything already in canon.

## New project

1. Choose the design root with the operator using the rules above.
1. With the operator, write `<design-root>/vision.md`: purpose, users, outcomes, and non-goals.
   A few lines is enough.
   Ask before you draft.
   Read "Prepare before asking" and "Questions for the vision" in `<skills>/seams-adopt/references/eliciting-canon.md` first, and write only from the operator's answers.
1. Add `principles.md` and `invariants.md` only if the operator already holds principles or rules.
   Do not fill them with guesses.
   To find them, follow "Walk through a real decision" and "Sort what comes out" in `<skills>/seams-adopt/references/eliciting-canon.md`.
1. Write `<design-root>/index.md` as a short index of the canon files and overviews.
   Create `overviews/index.md`, but don't write individual overviews before there is a design to explain.
1. Choose a tracker with the operator.
   An existing tracker wins over introducing a second one.
1. Write `AGENTS.md`.
1. Write `.agents/seams.json` as `<skills>/seams-adopt/references/manifest.md` says.
1. Create `.agents/proposals/` and `.agents/plans/` in documentation-only and complete adoption.
   A workflow-only project creates only the proposal and plan homes its manifest names.
1. Choose the notes home with the operator following the rules above, and record it in the manifest and `AGENTS.md`.
1. Hold the commit conversation with the operator as "Choosing which documents to commit" says.
1. Pick the first piece of work with the operator.
   Documentation-only adoption uses `seams-propose` when the work needs discussion, or `seams-plan` for a clear change, and hands the ready item to the project's existing implementation process.
   Workflow-only adoption takes the first ready item from the project's existing decision and planning process and carries it with `seams-work`, or with `seams-route` when the work should be split.
   Complete adoption uses `seams-propose` if it needs discussion, or `seams-work` if it is a clear change.

## Existing project

### 1. Set the scope

Identify what the operator wants moved, the documents and trackers involved, the active work, and the current revision.
Record what must not change.
Do not rewrite product commitments to fit seams.
The mode bounds the move: preserve useful existing documents and active work in every mode, and a workflow-only adoption leaves the project's existing decision and planning documents where they are, recording their homes instead of moving or relabeling them.

### 2. Sort statements by type

Sort statements, not files.
One document often mixes several types.

| What the statement is                                                   | Where it goes                                                                                                                                                                  |
| :---------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Purpose, direction, users, non-goals                                    | `vision.md`                                                                                                                                                                    |
| A way of choosing between options that has an acceptable opposite       | `principles.md`                                                                                                                                                                |
| A rule the project won't trade for any gain, which a reviewer can check | `invariants.md` (mark it **Planned** if the code doesn't follow it yet)                                                                                                        |
| A plan, idea, or option that was never accepted                         | `.agents/plans/` or a proposal, as memory                                                                                                                                      |
| Short-lived research, experiments, and background                       | The notes home, once the operator confirms it                                                                                                                                  |
| The reasoning behind a past decision                                    | The proposal or record it came from; turn it into a principle if it applies widely                                                                                             |
| Selected scope, status, sequence, hand-offs                             | The tracker                                                                                                                                                                    |
| A current contract for a subsystem, even in "must" wording              | Keep it in the owning design overview, checked against the code and tests, unless the operator says it binds regardless of a change's other benefits; then it is an invariant. |
| A description of current behavior or system structure                   | Check it against the code and tests, then keep it in its owning user document or design overview. Fix or remove prose that misstates it.                                       |

Sort by a statement's authority and purpose, not by words such as "must" or by a file's overall label.
Don't guess which statements bind.
Ask the operator which of them the project won't trade for any gain, and leave the rest in their owning overview.

A statement whose opposite no project would choose, e.g., "write correct code", is a platitude, not a principle.
Rewrite it as the ranking its cost shows, or drop it.
"Sort what comes out" in `<skills>/seams-adopt/references/eliciting-canon.md` gives the acceptable-opposite test and the floor question that separates a principle from an invariant.
Decisions the operator made but never wrote down, which show in merged pull requests, closed issues, and history, are sorted the same way, and the guide says how to find them ("Prepare before asking").

Present the sorted list to the operator before moving anything.
In a workflow-only adoption, the proposal and plan rows point at the project's existing homes, and the homes keep their names and formats.
A workflow-only project with no proposal or plan homes keeps never-accepted plans and ideas where they already are, or moves them to the tracker as backlog items through `seams-track`.
When two documents contradict each other, ask the operator which holds.
Do not pick the longest or newest one by default.
Nothing becomes canon without the operator's acceptance, so present the proposed canon files to them as a proposal (`seams-propose`) when it is installed, and as a reviewed change in a workflow-only adoption or when it is not installed.

### 3. Choose or keep the tracker

Keep the existing tracker if agents can use it to find, read, and record work, mark open questions, and close on evidence (see `seams-track`).
Move active work only: its objective, acceptance, scope, dependencies, decisions, evidence, and next action.
Keep completed work as read-only history.
Do not turn old ideas into active items.

### 4. Cut over

1. Move or relabel documents according to the sorted list.
   Keep canon and design overviews physically separate.
   Give each rule, contract, and status one owning home.
   Let design overviews repeat enough context to explain connections, with links to the owning documents.
1. Write `.agents/seams.json` and migrate frontmatter as `<skills>/seams-adopt/references/manifest.md` says.
1. Update `AGENTS.md` and every affected link in the same change.
1. Name one active status source for each piece of work, and stop updating any other.
1. Hold the commit conversation with the operator as "Choosing which documents to commit" says.

### 5. Check representative paths

Walk at least these paths as a fresh agent would:

- from `AGENTS.md` to an active work item, the canon that governs it, and the checks;
- from the design index to a relevant overview and the code and tests that support its claims;
- a small mechanical task that reaches its checks without reading a proposal;
- a draft proposal or old plan that a reader can tell apart from canon and current-state overviews.

Run the project's checks.
Report unresolved conflicts and any check you could not run.

## Choosing which documents to commit

Hold one conversation with the operator about which documents to commit, after the homes and the tracker are settled and before the final report.
It runs once, and it covers the seams homes the project has: canon, accepted proposals, plans, and notes.
A workflow-only project commits canon and the documents in the proposal and plan homes it kept, when those homes exist.

First look for an existing pattern.
Read `.gitignore` and the project's commit history for a convention on these homes.
When a pattern exists, follow it and say so in the report instead of asking.
Stop and ask when following the pattern would leave canon or accepted proposals untracked.

When no pattern exists, ask the operator, and present the defaults as advice the operator can override:

- commit canon and accepted proposals early, because they record the project's accepted intent and change how agents work;
- leave plans uncommitted when the tracker already holds the active work, since the finished code and Git history are usually more relevant than an old plan;
- leave notes uncommitted, because they are scratch pads that do not change the project's intent or direction.

Record the operator's answers in `.gitignore` as ordinary file edits.
Every path that stays out of the repository gets one ignore rule with a short comment naming what it is and why it stays local.
Add ignore rules for no other paths.
Agents respect `.gitignore` and do not force-add ignored documents, and the ignore rules let future agents see which homes are local without asking.

## Output

Report the installation mode, the tracker, the design root, the manifest, the canon files and overview index created, what was moved and where, what the project commits, the cutover point, the paths you checked, and the decisions still waiting for the operator.
Describe only the selected path and its real hand-off, and name a seams skill as available only where it is installed or reachable through `seams skills get`.
Installing the seams skills in an agent harness is a separate step from adopting the conventions: say whether it happened, and how to do it when it did not.
End the report by offering the guided tour as the "Orientation" section says.

## Orientation

The report is the last mandatory step, and it ends with an offer of a guided tour of the new setup.
Ask the operator a real question, e.g., "Would you like a guided tour of what was set up?", and continue either way.
Declining the offer ends adoption normally.

When the operator accepts, take a slow, patient, clear educator role and keep these rules for the whole tour:

- Give one stop at a time, and stop and wait after each question instead of answering for the operator.
- The operator reads the real files: each stop points to a file and asks them to find and explain a piece, rather than you reciting the content.
- Before the operator explains a piece, ask them to predict what it does.
  A wrong prediction is useful data: walk through the actual behavior next and say plainly what was off.
- Pointers start precise, e.g., a named file and section, and loosen as the operator shows familiarity.
- Keep the escapes open: the operator can skip a stop or end the tour at any point.
- Describe only the selected path and its real hand-off: a documentation-only tour points ready work at the project's existing implementation process, and a workflow-only tour takes ready work from the project's existing decision and planning process.
- Connect each stop to the operator's previous workflow, as far as adoption has learned it, e.g., the old roadmap that became the vision file.

The tour reads only files the adopted project already has, and it never creates documents to tour.
Skip a stop whose file does not exist in this project, and say which file the stop would have used.

Take the stops in this order:

1. **The manifest, `.agents/seams.json`.** Ask the operator to open it and predict what an agent uses it for.
   After the prediction, walk through what it records: the home of each document type.
   Connect the stop to where the operator's documents lived before the move.
1. **`AGENTS.md`.** Ask the operator to read it and predict which lines change how an agent behaves in every session.
   After the prediction, walk through its job: it orients every session and points to sources of truth instead of copying them.
   Connect the stop to how the operator briefed agents before, or to the onboarding notes the project used.
1. **Canon, `<design-root>/`.** Ask the operator to open the index and predict what separates vision, principles, and invariants.
   After the prediction, walk through the types the project actually has, and skip the ones it has none of yet.
   Connect the stop to a rule the operator already held and where it landed.
1. **The tracker.** Ask the operator to open the tracker, or the reference to it in `AGENTS.md`, and predict how an agent records a unit of work there.
   After the prediction, walk through what a work item carries, e.g., its objective, decisions, and evidence.
   Connect the stop to the operator's previous way of tracking work.
1. **The seams skills.** Point to the skills only when they are files in this project, e.g., `.agents/skills/`; when they live outside the project or are not installed, say where they are or how to get them and skip the stop before asking anything.
   Ask the operator to predict what agents use the skills for.
   After the prediction, walk through their job: they hold the procedures agents follow, and `AGENTS.md` points to them.

End the tour with the operator explaining the whole setup in their own words, from memory.
Fill the gaps without judgment, and credit no insight the operator did not express.
