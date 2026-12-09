# How seams works

Operators decide what to build and work with coding agents. seams helps you sort the project's information, invoke skills at each stage of work, and review the result.
The [design docs](design/index.md) contain the rules, and the [skills](../skills/) contain the procedures that agents follow.

## The problem seams addresses

A project that uses coding agents collects ideas, plans, notes, rules, task records, and summaries.
An agent reads all of it, and it can't tell which text you still stand behind.
A plan you dropped last month can steer today's work as easily as a rule you rely on.
You can't read all of it either, so you often find the misreading late, when you review code that went in the wrong direction.

seams handles the problem with these conventions:

- It gives each statement a type and a home, so agents can tell what binds them.
- It moves your effort to the start of the work, where you and an agent agree on what to build.
- It hands work between agents only through files and the tracker, so no agent depends on another agent's memory.
- It gives you documentation and working software to review after implementation, so you can check the result without rebuilding the whole design from the code.

## Authority and grounding

Agents need to know how much weight a statement carries in their context and whether the code supports what the statement says. seams calls these properties authority and grounding.
The physical separation of canon, memory, and code makes both properties easier to see.

### Authority says how much weight a statement carries

**Authority** is the weight a statement carries in a particular context.
There is no single ranking that answers every question.
Canon carries the most weight for intent and constraints.
An accepted proposal and its work items carry more weight for an implementer working within the selected scope.
Code, tests, and runtime evidence carry the most weight for what exists.

A vision defines the system's overall shape, which features fit, and the criteria for judging their value and priority.
It writes down judgment you would otherwise have to supply each time an agent assesses a feature.
Principles record your standing preferences for decisions along the path from idea to implementation, such as structure, tools, errors, compatibility, and feature breadth or depth.
Invariants bind every stage.

A principle takes a side.
It says which of two good things wins, e.g., "clear over clever", and a reasonable project could prefer the opposite.
A statement nobody would argue with, e.g., "write correct code", isn't a principle yet.
Asking what it costs shows the preference behind it, and that preference is what you record.
An invariant is a rule you won't trade for any gain, and a reviewer can tell whether a change breaks it.
A preference you would trade under some pressure is a principle, however firmly you hold it.

Permission to act is a separate question from authority.
An accepted proposal authorizes the work it describes.
A note or a draft is a record of an idea, not a decision to act.
A detailed plan in `.agents/plans/` doesn't become binding because it is well written, and an old proposal doesn't become active because an agent finds it useful.
Only you can accept a proposal or a change to canon.

### Grounding says what the code supports

**Grounding** is how much the code and tests back the statement.
A statement can be planned, applied, or enforced:

- **Planned** means that nothing follows the statement yet.
- **Applied** means that some decisions or code follow it.
- **Enforced** means that a test or a lint checks it.

Grounding changes as the project changes.
A principle you wrote on the first day is an aspiration.
After a dozen decisions have followed it, the same principle is harder to set aside.
An invariant that the code doesn't follow yet is marked **Planned**, so agents treat it as a rule for new work and not as a description of the current code.

One way to raise grounding is to link each invariant to the files it governs.
Each governed file starts with a line that names its invariant, and a lint checks the links in both directions.
An agent that opens the file then finds the rule at the moment it needs it.

## How seams sorts information

### Canon, memory, and reality

For statements, authority and grounding decide which group the statement belongs to.
Code, tests, and runtime evidence form reality.
Each group has a physical home, so an agent can often tell how to treat a statement before reading it.

| Group   | Home                                                                      | Meaning                                                                                                 |
| :------ | :------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------ |
| Canon   | Named files in `docs/design/`, with an optional `invariants/` folder      | The vision, principles, and invariants you accepted. Only you accept changes to canon.                  |
| Memory  | `.agents/`, the tracker, `docs/design/overviews/`, and user documentation | Working records and maintained explanations that agents use to continue work and understand the system. |
| Reality | The repository and running system                                         | The code, tests, and runtime evidence that show what exists.                                            |

Memory has no single form, owner, or location.
A project's memory includes proposals, plans, work items, design overviews, user documentation, and other records.
Tools built for agent memory often add a separate store beside the project, one that only the agents read and write. seams doesn't treat memory that way.
The project already remembers through the records it keeps, and those records serve you and the agents alike. seams helps you find the records, assess their value, and direct agents to maintain them as the system evolves.

Memory needs maintenance.
Age and detail do not turn a document into canon, and documentation cannot prove what the system does.
Only code, tests, and runtime evidence can do that.
Local working notes follow the same rule: they are a scratch pad for experiments, research, and background, not a source of decisions, however long they last.

Another way to see these types is by their level of detail and whether they describe what you want to build or how the system works.

```mermaid
quadrantChart
    title Types of project information
    x-axis ⇠ What we want to build --> How the system works ⇢
    y-axis ⇠ Detailed --> High-level ⇢
    quadrant-1 Understanding
    quadrant-2 Direction
    quadrant-3 Planning
    quadrant-4 Implementation

    "Vision": [0.12, 0.92]
    "Principles": [0.19, 0.86]
    "Invariants": [0.26, 0.81]

    "Proposals": [0.34, 0.62]
    "Plans": [0.34, 0.38]
    "Issue tracker": [0.46, 0.27]
    "Experiments and notes": [0.35, 0.13]

    "Design overviews": [0.75, 0.85]
    "User documentation": [0.86, 0.73]

    "Commit messages": [0.62, 0.19]
    "Function references": [0.82, 0.29]
    "Code and tests": [0.88, 0.10]
```

In a new project, a proposal records the selected direction and a plan organizes the work.
As the code takes shape, agents move lasting explanations into design overviews and verify them against the code and tests.
The proposal remains useful because it explains why you made the decision.
A completed plan is usually less useful than the code, Git history, and work record.
Create an overview only when it helps a maintainer understand the system.

Drift is a gap between two things that should agree, which nobody decided to accept.
Canon, memory, the code, and your current intent should agree with each other, and drift can open between any two of them.
A gap you accepted carries a marker, e.g., a **Planned** invariant, or a draft or deferred proposal, so drift is a gap with no marker.
The most serious kind is memory guiding work like canon even though you never accepted that direction.
For example, an agent might build from a detailed draft plan without realizing it was never accepted.
The [invariants](design/invariants.md) prevent this by giving each kind of statement a home and saying where its authority applies.
Other kinds build up as the work moves: landed work that does more or less than you accepted, an invariant the code breaks, a principle your recent decisions contradict, documentation that no longer describes the code, or a decision recorded only in a commit message.
The `seams-review` skill looks for them.

You decide what to commit and what to keep local, and you record that choice in `.gitignore`.
Every reader, human or agent, can read what you commit. seams recommends committing canon and accepted proposals early, because their accepted intent guides agents as they work.
We prefer not to commit plans while the tracker holds the active work, because the finished code and Git history say more than the plan did.
Notes are scratch work, so we recommend against committing them.
When you adopt seams, the agent looks for existing conventions for where these files live and whether the project commits them, and asks you to revisit those choices during the process.

### Kinds of seams

A seam is a boundary in the project's information, and seams takes its name from these boundaries.
Each kind of seam answers a different question about the same information:

- **Authority seams** separate statements by type.
  They answer, "What kind of claim does this statement make, and how much weight does it carry in this context?"
- **Work seams** separate statements by scope.
  They answer, "Which unit of work does this statement belong to?"
- **Context seams** separate readers from information they don't need.
  They answer, "Which statements should this reader receive when it starts work?"

At a context seam, each reader gets the statements its role and task need, and nothing else.
An implementer gets its work item, the canon that governs it, and the code.
It doesn't get draft proposals.
A reviewer gets the work item, the canon, and the change.
It doesn't get the implementer's notes, so its review stays independent.

## The skills

The conventions become a workflow when you or an agent invokes a skill.
A skill is a procedure that the coding agent loads at a particular moment.
It isn't a program that runs on its own.

Each skill's frontmatter records its group and who may invoke it. **Operator** means you run the skill when you want that stage of work. **Agent** means the agent loads it when the situation calls for it. **Any** means either of you can invoke it. `seams skills list` reads the same frontmatter and prints these values.

You can install one or all of the skills with `seams skills install` or a skill installer such as Vercel's skills.sh (`npx skills add gadenbuie/seams`), but installing the skills alone doesn't change a project.
To adopt seams' conventions, invoke `/seams-adopt` with your coding agent.

### Shared foundation

| Skill              | Invocation | Use it to                                                                                              |
| :----------------- | :--------- | :----------------------------------------------------------------------------------------------------- |
| `seams-adopt`      | Operator   | Set up seams and its documentation homes, or move an existing project to it.                           |
| `seams-orient`     | Agent      | Explain something to you or ask you a question you can answer quickly.                                 |
| `seams-quickstart` | Any        | Get a short tour of a project's information and the CLI, and maintain documentation with the work.     |
| `seams-review`     | Any        | Review a change, an epic, or the project's documents against what you accepted and what the code does. |

### Documentation and planning

| Skill            | Invocation | Use it to                                                                                             |
| :--------------- | :--------- | :---------------------------------------------------------------------------------------------------- |
| `seams-overview` | Operator   | Create or refresh a design overview, with its scope agreed before the agent researches and writes it. |
| `seams-propose`  | Operator   | Write a proposal, identify affected documentation, and move accepted rules into canon.                |
| `seams-plan`     | Operator   | Turn a proposal into tracked units, including the documentation each unit affects.                    |

### Implementation workflow

| Skill         | Invocation | Use it to                                                                           |
| :------------ | :--------- | :---------------------------------------------------------------------------------- |
| `seams-route` | Operator   | Send units to agents, review their implementation and documentation, and land them. |
| `seams-track` | Agent      | Read and write the project's chosen tracker.                                        |
| `seams-work`  | Agent      | Carry out one unit, maintain its documentation, and record questions.               |

### The boundary between documentation and implementation

The groups follow the path from documentation toward implementation.
Proposals and plans belong to documentation and planning because they record intent, decisions, and selected work. `seams-plan` and `seams-route` each carry their own copy of the guidance for splitting and sequencing work, so each works without the other. `seams-track` belongs to the implementation workflow.
It connects agents to the project's chosen tracker, and it isn't a tracker or a requirement to adopt a particular tracker product.
A documentation-only installation writes ready items into the tracker by following the project's `AGENTS.md`.

```mermaid
flowchart LR
    subgraph DOCS["Documentation and planning"]
        Overview["seams-overview"]
        Propose["seams-propose"]
        Plan["seams-plan"]
    end

    Tracker[("Your tracker")]

    subgraph WORKFLOW["Implementation workflow"]
        Route["seams-route"]
        Track["seams-track"]
        Work["seams-work"]
    end

    Propose --> Plan
    Plan --> Tracker
    Tracker --> Route
    Route --> Work
    Track ~~~ Work

    subgraph FOUNDATION["Shared foundation"]
        direction LR
        Adopt["seams-adopt"]
        Orient["seams-orient"]
        Quickstart["seams-quickstart"]
        Review["seams-review"]
        Adopt ~~~ Orient ~~~ Quickstart ~~~ Review
    end

    Plan ~~~ Adopt
```

The shared foundation is disconnected from the main path because its skills are used as needed rather than forming a stage.
The invisible link between `seams-plan` and `seams-adopt` only positions the foundation beneath the path.
It is not a dependency.

### Adoption modes

You can adopt either side of the boundary or the complete collection.
Each mode includes the shared skills it needs, and each uses the tracker as its work record and hand-off.

| Selection                            | Installed groups                                  | Process hand-off                                                                                                                          |
| :----------------------------------- | :------------------------------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------- |
| `--docs`                             | Shared foundation, and documentation and planning | Ready items in your tracker go to your existing implementation process. `seams-route`, `seams-track`, and `seams-work` are not installed. |
| `--workflow`                         | Shared foundation, and implementation workflow    | Ready work comes from your existing decision and planning process. Unresolved decisions return to that process.                           |
| `--docs --workflow`, or neither flag | The complete collection                           | The connected path runs from an idea through planning and the tracker to implementation.                                                  |

The implementation workflow is a small layer over the shared foundation.
It adds only `seams-route`, `seams-track`, and `seams-work`, needs no service or agent runner, and runs in your existing agent harness.
Small changes can skip the formal proposal and planning stages.
Multi-agent routing is also optional: an agent can carry one ready item with `seams-work` without invoking `seams-route`.

For a custom installation, `seams skills install` accepts repeated `--skill` options.
Explicit skills combine with `--docs` or `--workflow` by union, and installation never removes an unselected or previously installed skill.

## From an idea to reviewed work

The complete collection supports the five stages in the table below.
A documentation-only installation hands ready items to your existing implementation process after planning.
A workflow-only installation starts with ready work from your existing decision and planning process.
Most of your effort goes into the decisions and the final review.
During implementation, you answer the questions only you can answer.

| Stage      | Who              | What happens                                                                                                                                     | You run                    |
| :--------- | :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------- |
| 1. Idea    | You              | You say "we should do X".                                                                                                                        |                            |
| 2. Propose | You and an agent | You decide together what X means. You accept, reject, defer, or withdraw the proposal.                                                           | `/seams-propose <idea>`    |
| 3. Plan    | An agent         | The planner turns the accepted proposal into units of work in the tracker. You confirm its outline and read-back.                                | `/seams-plan <proposal>`   |
| 4. Do      | Agents           | A router sends each unit to an agent, gets it reviewed, and lands it on an integration branch.                                                   | `/seams-route <root item>` |
| 5. Review  | You and agents   | Agents verify the documentation and the change. You read the documentation, try the software, and decide whether the result matches your intent. | `/seams-review <proposal>` |

```mermaid
flowchart LR
    A["1. Idea"] --> B["2. Propose"]
    B --> C["3. Plan"]
    C --> D["4. Do"]
    D --> E["5. Review"]
    D -->|"Escalations that change scope or direction"| B
    E -->|"Corrections or a new direction"| B
```

A proposal can help with any change, but you don't need one for an obvious, straightforward extension of the project's intention.
For a clear change, you can simply ask the agent to rename a function or fix a failing test.
Use a proposal whenever the work interacts with the project's vision, principles, or invariants, or coordinates across multiple design areas.
Once you know what you want, you can go straight to `seams-plan` when it's installed, or ask the agent for a single work item when one session is enough.
Before taking a shortcut, the agent explains its approach and confirms the next step with you, or chooses it itself when running on its own.

If you installed the implementation workflow, the agent uses `seams-work` to do the work.
With a documentation-only installation, you hand the ready item to your existing implementation process.
Either way, the agent records the work in the tracker and asks you when canon doesn't answer a question.
You review the result.

### Stage 2: Propose

A proposal is a short document in `.agents/proposals/` that you write with an agent.
Think of it as a Python Enhancement Proposal (PEP) for your own project.
Its purpose is to make the whole idea easy to see and judge before anyone plans the implementation.
It records the question, the options you looked at, what you agreed, what you set aside, and what is still open.
A proposal or plan can also be a folder, `NNNN-slug/index.md` in the same home, when it needs supporting files beside it.

Coding agents and harness planning features are good at turning a direction into an implementation plan, but they often start that work too early.
Questions about files, functions, interfaces, and tests compete with the design questions you are still trying to answer.
You can end up discussing how to build a feature before you have decided what it should do or whether it belongs in the project.

Keeping the proposal separate gives each decision the right level of detail.
You review the problem, scope, decisions, limitations, and fit with the project at the level where you can accept or reject the idea.
Once you accept it, the planner and implementers add the details their work needs.
That detail belongs to planning and implementation, when fewer people need to review it.
A PEP with the detail of an implementation plan would bury the decision its readers need to make.
So would a proposal.

Every proposal ends with one of these statuses:

- **Accepted** means the work is selected.
  The durable parts, e.g., new principles or invariants, move into canon at acceptance, and the proposal becomes history.
- **Rejected** means you decided against it.
  If the reason applies beyond this proposal, it becomes a principle.
- **Deferred** means you have decided not to do the work now.
  The proposal stays in memory, and no work follows from it.
- **Withdrawn** means the proposal is no longer relevant.

Accepting a proposal records your intent.
The agent applies its approved canon changes at that point, not after implementation.
Other work can then follow the new intent, even before the code catches up.
If an invariant is not yet true in the code, the agent marks it **Planned**.
It still binds new work, but it does not describe the current system.

Canon records accepted intent, not implementation details.
If a proposed rule only makes sense after implementation, the agent rewrites it as a rule that can guide work now or moves it to the document that owns that information.
Implementation details stay in the proposal and work items.
Lasting explanations move into user documentation and design overviews as the system takes shape.

The later stages can run without you only if the proposal and canon answer the questions agents will encounter.
Principles do most of this work, because a principle can answer a question nobody thought of when it was written.

### Stage 3: Plan

The planner breaks the accepted proposal into units of work, in layers of increasing detail, a method known as stepwise refinement.
Each unit goes into the tracker with its scope, what it must prove, and what it depends on.
A unit is ready only when no consequential decision is left for the implementer to make silently.
A consequential decision is one about product behavior, persistent data, public or shared interfaces, safety, or acceptance.

A plan document records its status in its frontmatter, and the status takes four values. `draft` means the planner has written the plan and you have not yet confirmed its outline and read-back.
Work does not start from a draft, and search tools that skip drafts will not find it. `active` means you confirmed the plan, and the planner sets it. `done` means every unit in the plan has landed, and when the plan document is the tracker, a closing unit in the plan sets it. `abandoned` means you dropped the work or the plan was replaced, and the planner sets it and says why in the plan body.

You don't need to read the units.
Before creating them, the planner shows you a short outline and a **read-back**.
A read-back says, in your terms, what the implementers will build, what they may not do, and when they will stop and ask.
You confirm the read-back, or correct it, before any unit is created.
The practice of restating an instruction before acting on it is called read-back, or closed-loop communication, in aviation and team research.

The plan sequences the work so that you can use something early.
The first unit to land is usually the smallest interface that exercises the core behavior, e.g., a command line tool, and later units build a web UI or other interfaces on top of it.
If you want to change direction after trying it, little has been built yet.

### Stage 4: Do

An agent can carry one ready unit with `seams-work`, or you can use `seams-route` to coordinate several units and agents.
A router chooses an agent of a suitable size for each ready unit.
Each agent works in its own branch and worktree.
Each unit is reviewed independently and landed one at a time.
The tracker holds the state of every unit, so a fresh router can resume a run that another router started.

In a workflow-only installation, these ready units come from your existing decision and planning process.
In a documentation-only installation, your existing implementation process owns this stage and reads the ready items from the same tracker.

Questions and corrections often arise during implementation.
The agent records them on the work item, and the answer becomes part of the work rather than disappearing into a conversation.

An escalation returns to stage 2 when it changes the selected scope or direction.
You and an agent revise the proposal or write a new one, and the planner updates the affected work items after you accept the change.
An answer within the existing scope stays on the work item, and implementation continues.

Agents maintain the user documentation and design overviews affected by each unit in the same body of work.
Agents can draft a new feature's documentation after its behavior becomes stable, but they must complete it before the work closes.
A change to existing behavior or structure updates the documents that already describe it.

A design overview explains how the current system fits together and why difficult parts work that way.
It gives a maintainer exact references to the supporting code and tests.
It doesn't contain task status, execution checklists, or a narrative of the latest change.
A design overview can also own the detailed current contract for a subsystem, such as lifecycle rules, ordering guarantees, and failure behavior, and it may use words such as "must" and "never".
That wording does not make the overview canon.
The overview states the contract, canon, an accepted proposal, or your direct request permits a change to it, and code and tests show what the system does now.
An intentional contract change updates the overview, the code, and the tests together.
Exhaustive field schemas and function signatures stay in code or generated reference.
Most concepts and flows belong inside their owning subsystem overview.
A standalone cross-cutting document can use a `concept_` or `flow_` filename prefix in the same flat `overviews/` folder.
When you want a design overview created or refreshed outside a unit of work, run `/seams-overview`.

### Stage 5: Review

Review gives you a way to understand what the agents built and to bring the result back in line with your intent.
Agents can check documentation against the code, run the tests, and verify specific claims.
You can then read the documentation and try the software instead of reconstructing the whole system from its implementation.

Documentation is useful review material because it presents the system at a higher level than the code.
A guide, a design overview, or a help page can reveal a mismatch between your mental model and the software, an awkward connection between components, or a warning that points to a design problem.
After you understand the system, you may still choose to review the code for correctness or style.

The `seams-review` skill runs these checks from two sides.
The intent side asks whether what got built is what you accepted, and compares the whole change with the proposal and its read-back, because each unit was only reviewed against its own work item.
The record side asks whether the documents describe what got built.
Run `/seams-review <proposal>` at the end of an epic, or `/seams-review` with no argument to review the records since the last review.
You can also run it on a schedule you set up; a review that runs while you are away only reports, and changes no documents.

Agent checks can show that documentation agrees with the code at a particular revision.
They don't show that the design is what you want.
Your review supplies that judgment.
Corrections can become a new work item, a proposal, or a proposed change to canon, depending on what needs to change.

When the work is ready, the agent gives you something to try, e.g., "the command now does X, run it like this", and not only a summary to read.
You decide when to merge the result.

## Questions during the work

When an agent encounters a consequential question, it first checks canon.
If canon answers the question, the agent follows canon.
If not, the agent records the question on the work item and stops the affected part of the work.
The planner or router picks the question up when those skills are installed.
Otherwise, the question goes to your existing decision and planning process.
The person or agent that answers it uses canon where possible and passes the remaining decision to you with options and a recommendation.

Some questions have to reach you, because nobody can foresee every problem.
For example, a change can break an unrelated test, or the code can turn out to rely on an assumption nobody wrote down.
Other questions are avoidable, because canon held the answer or should have held it.
After you answer a question or make a decision, the agent asks whether canon could have answered it, or should answer the next one like it.
If so, the agent proposes the principle, non-goal, or invariant that would have answered it.
The aim is that fewer avoidable questions reach you over time.

The same check covers decisions you make in conversation, e.g., while discussing a proposal.
The agent notices whether your reason applies beyond the case at hand and has an opposite that a reasonable project could prefer.
If it does, the agent offers to record the principle.
If it doesn't, the answer stays on the work item, because one case isn't a rule.
The agent only suggests, and you accept every change to canon.

Every answer is recorded on the work item.
A one-off answer stays there.
An answer that changes canon becomes a proposed canon change, and after you accept it, it reaches canon in one of these ways:

- If the change stands on its own, it is merged right away, even if the work that raised it is still in progress.
- If the change is tied to the implementation, it is merged when that implementation is merged.

These two timings apply to new answers discovered during implementation.
A proposal's approved canon changes have already landed at acceptance.

## How agents coordinate

Agents don't remember earlier sessions, and they don't talk to each other directly in seams.
They coordinate through the traces they leave in shared places: the tracker, the repository, and commits.
One agent can leave a question on a work item, a second agent can answer it, and a third agent can use the answer.
The research term for this kind of coordination is stigmergy.

The tracker is the agents' working surface.
Canon holds the accepted direction, and documentation holds maintained explanations.
Any tracker works if agents can read and write it from the command line.
The `seams-track` skill has notes for kata, GitHub issues, Markdown files, and other trackers.

## The optional command line tool

seams ships an optional command line tool, the npm package `@grrrck/seams`.
An agent uses it to find and read the project's documents without loading all of them, and to install the skills.
The conventions do not require it: every step in seams also works with ordinary file edits.

A project records where its documents live in a manifest, the file `.agents/seams.json` that `seams-adopt` writes after you choose the documentation homes.
The manifest records the home of each document type: canon, design overviews, proposals, and plans.
The manifest also takes an optional `notes` entry for the local notes home.
When the entry or the whole manifest is absent, the tool still discovers an existing `_dev/notes/` on its own, and it never creates the folder: a project without notes simply has none, and a missing notes home produces no warning.
When the manifest is absent, the tool looks in the conventional layout instead: `docs/design/` for canon and design overviews, and `.agents/proposals/` and `.agents/plans/` for proposals and plans.
A project with a custom home always needs the manifest, because otherwise the tool looks in the default places.
A project that does not use a home can say so in the manifest by setting that entry to `null`, for example `"plans": null`.
Only proposals, plans, and notes can be disabled, because canon and the design overviews are what seams is for.

The reading commands help an agent start work without reading everything:

| Command                         | What it shows                                                                                                                                                                                                                                                                          |
| :------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seams list`                    | The documents in the documentation homes, grouped under a heading for their type with a `Base path:` line for the home and one bullet per document: path relative to the base path, size, title, then the description and, for proposals and plans, `status: <status>` as sub-bullets. |
| `seams find "<text>"`           | The places the text appears, grouped by type and then by document, with each document's clipped excerpts in one fenced code block with source line numbers.                                                                                                                            |
| `seams read <document>`         | A whole document, one section with `--section <heading>`, or a line range with `--lines <a-b>`.                                                                                                                                                                                        |
| `seams read outline <document>` | The document's headings with their line ranges and sizes in a table, so the agent can choose what to read.                                                                                                                                                                             |

The commands print their results as Markdown, so an agent reads the output the same way it reads a seams document.

General `seams list` and `seams find` omit notes, so an ordinary documentation read does not surface them.
Notes appear only when the caller asks for them: `seams list --type notes` lists them, `seams find "<text>" --type notes` searches them, and `seams read` opens one by its path.

The examples write the command as `seams`.
When the tool is not installed as a command, run the same commands through npx, e.g., `npx @grrrck/seams list`.
The README describes how to install the skills and start a project with the CLI.

## Setting up seams in a project

The `seams-adopt` skill sets up a new project or moves an existing one to seams.

### Start adoption and choose whether to install skills

Run `seams init` with the selection you want:

```sh
npx @grrrck/seams init
npx @grrrck/seams init --docs
npx @grrrck/seams init --workflow
npx @grrrck/seams init --docs --workflow
```

The first and last commands select the complete collection.
Add `--dry-run` to any command to see its selection without writing files.

`init` starts adoption first and installs skills only when you ask.
When an agent runs it, or no terminal is available, `init` installs nothing.
Add `--install-skills` to install the selected skills, and add `--scope project|global` to choose where; `--scope` needs `--install-skills` in this mode, and the scope defaults to project.
At a terminal, `init` asks whether to install for this project, install globally, or skip, and skip is the default.
It asks which agent harnesses to install for only after you choose a scope.
With `--install-skills`, the scope question defaults to project and still offers skip, and an explicit `--scope` skips the question.

Either way, `init` tells the agent to run `seams skills get seams-adopt` and read the skill before continuing, with references read as needed.
It names the adoption mode you selected, whether or not skills were installed.
If you ran `init` with `npx` or `npm exec`, keep the same package argument so the agent reads from the same bundle.
At project scope, an install leaves `seams-adopt` out of the installed copies, because the skill runs once.
A global install keeps `seams-adopt` installed so it can serve many projects.
The agent explains what it proposes and agrees it with you before it writes, moves, or rewrites any file.
When you start adoption with `seams init`, the agent proposes an `AGENTS.md` line that introduces the CLI, with examples for browsing, searching, and reading project documents and a pointer to `seams quickstart`, and adds it once you agree.
Agents can still read the files directly.

`seams install` accepts the same `--docs` and `--workflow` flags when you want to install skills without starting adoption. `seams skills install` also accepts repeated `--skill <name>` options for a custom selection or for explicit skills added to a group selection.
For example:

```sh
npx @grrrck/seams skills install --workflow --skill seams-overview
npx @grrrck/seams skills install --skill seams-review --skill seams-track
```

Use `seams skills list` to see every bundled skill's group and invocation.
Every `seams skills` command that takes a skill name accepts it with or without the `seams-` prefix, so `seams skills get adopt` and `seams skills get seams-adopt` print the same skill.
An install adds the selected skills, but never removes an unselected or previously installed skill.

The skills install for any agent the [`skills` library](https://github.com/vercel-labs/skills) supports.
Pass `--agent <name>` for one of them, or let seams install for the agents it detects.
The CLI looks for installed skills in every folder that library knows, in the project or, with `--scope global`, in your home folder, and it keeps no file of its own to track them.
Each bundled skill carries a hash of its own content in its frontmatter, a short code that changes when any file in the skill changes.
The CLI compares an installed copy with that hash, with the skill the package ships now, and with the skills earlier releases shipped.
A copy is in one of these states:

| State       | What it means                                                                           |
| :---------- | :-------------------------------------------------------------------------------------- |
| `ok`        | It matches the skill in the package.                                                    |
| `outdated`  | It is an unchanged copy from an earlier release.                                        |
| `modified`  | Its content no longer matches its own hash, so someone edited it.                       |
| `retired`   | seams no longer ships the skill, and the report names the skill that replaced it.       |
| `unmanaged` | seams cannot account for it, for example a copy installed from GitHub between releases. |

`seams skills check` lists every copy with its state, the folder it is in, and the agents that read that folder.
The command `seams doctor` reports the same states.

`seams skills update` refreshes outdated copies, and it changes only copies seams can show are unchanged since it wrote them.
It leaves modified and unmanaged copies for you to reconcile and lists them.
When a folder that holds seams skills lacks a shared foundation skill other than `seams-adopt`, update installs it there, unless that would replace a copy of it seams can't show is unchanged in the shared `.agents/skills` folder, and then it names the skill like any other it didn't install.
When a folder lacks another skill of a group that is installed there, update names the skill and the command that installs it, and it never brings back a skill you deleted.
Earlier releases kept a file named `seams-skills.json`.
Update deletes it if it finds one and says so, because seams wrote it and it holds none of your work.

When a copy belongs to a skill seams retired, update says what replaced it.
Agents that share a folder share the copy, so removing it removes it for all of them, and every question names the folder and the agents that read it.
At a terminal, update asks about each retired copy, and it removes only a copy you haven't changed.
When an agent or a script runs update, it removes nothing and prints the command that removes the copy.
An agent can remove a retired copy after you agree.

Without the CLI, copy or link the folders for your selected mode from [the skill table](#the-skills) into your agent harness's skill directory.
Keep the folders together so references to sibling skills still resolve, then run `seams-adopt`.

A documentation-only or complete project usually has this layout:

```text
AGENTS.md            where things live, which tracker to use, how to run checks
docs/design/
  index.md           navigation for canon and overviews
  vision.md          purpose, users, outcomes, and non-goals
  principles.md      the operator's standing preferences for decisions
  invariants.md      rules that must hold
  invariants/        optional canon files split by topic
  overviews/         maintained memory about the current design
    index.md
    <system-or-subsystem>.md
    concept_<topic-slug>.md  optional standalone concept
    flow_<flow-slug>.md      optional standalone flow
.agents/proposals/   proposals
.agents/plans/       plans
_dev/notes/          local working notes, uncommitted by default
.agents/seams.json   the manifest that records where each document type lives
<tracker>            work items, e.g., kata, GitHub issues, or Markdown files
```

Keep a useful existing documentation home when the project already has one.
Otherwise, use `docs/design/` when it works with the project's package builds and generated sites.
When repo-level `docs/` is unavailable, use `.agents/design/` with the same structure, make sure Git tracks it, and record the location in `AGENTS.md`.

Workflow-only adoption keeps the canon, overviews, notes, and tracker homes.
It keeps the project's existing proposal and plan homes when they exist, but does not create empty ones for a project that does not use them.
The manifest records those existing homes and sets an unused proposal or plan home to `null`.
In every mode, `AGENTS.md` records where the homes are and which tracker the project uses.

`AGENTS.md` also records the selected mode's process hand-off as an instruction, not a description of the workflow:

- Documentation-only adoption instructs agents to send ready tracker items to the project's existing implementation process.
- Workflow-only adoption instructs agents where ready work comes from, where unresolved direction goes, and to run implementation through `seams-route` or `seams-work`.
- Complete adoption needs no hand-off line; the homes and the tracker carry the connected path from proposals and plans through the tracker to implementation.

Start small. A new project needs a short `AGENTS.md`, a few lines of vision, and a tracker.
Add principles and invariants when real decisions produce them.
When the skill writes your vision, principles, and invariants with you, it asks questions and drafts only from your answers.
It reads the project's history first, so it can ask about specific decisions, e.g., a pull request that was closed without merging, and leave the reasons to you.
You can skip any question, and nothing enters canon until you accept it.
Create individual design overviews when the system has connections, constraints, or reasoning that code and user documentation can't explain cheaply on their own.

What you commit is your choice.
If the project already has a convention, adoption follows it.
Otherwise, seams recommends committing canon and accepted proposals early, because their accepted intent guides agents as they work.
A workflow-only project commits the documents in the proposal and plan homes it kept, when those homes exist.
Plans can stay uncommitted when the tracker holds the active work.
Once the work is done, the code and Git history are usually more useful than the old plan.
Notes are scratch work, so seams recommends ignoring them too.
For each home you exclude, add its folder to `.gitignore` with a short comment that explains the choice.

After the final adoption report, the skill offers a guided tour of the setup and its actual hand-off.
You read each file, say what you expect it to do, and check your understanding.
The tour moves one stop at a time, and you can skip a stop or end it whenever you like.

## Upgrading a project to a new release

When a project that already uses seams moves to a newer release, run `seams upgrade` and give its output to your agent, the way `seams init` hands a new project to the agent.
The command changes no file.
It prints the steps for the move, and with `--json` it prints the state the steps come from: the release the manifest records, the release you are running, the state of each installed skill copy, and the changelog sections in between.

The steps cover what needs your judgment.
The agent first explains the conceptual changes in the changelog, such as a new meaning for a term or a retired skill.
It then runs `seams skills update` for the mechanical part, and it asks you before it deletes or replaces anything: a modified copy, a retired copy, or a copy seams can't account for.
It suggests a run of `/seams-review` to look for places where the new skill text disagrees with the project's documents, and it runs the review only if you agree.
It ends with `seams doctor` and `seams check`.

The changelog is `cli/CHANGELOG.md` in the repository and ships in the package.
Each release's section starts with migration notes: what a project that uses seams has to check or change, with conceptual changes first.
The command `seams upgrade` prints the sections after the release the manifest records, up to the release you run.

When you confirm that the upgrade is complete, the agent runs `seams upgrade record`.
It sets `seamsVersion` in `.agents/seams.json` to the release you run, and it changes nothing else.
The command `seams skills update` doesn't move that value, so an upgrade that stops partway starts again from the right release the next time you run `seams upgrade`.

## Where the ideas come from

Each idea in seams comes from an older field, e.g., software architecture, human factors, organization theory, or lean product development.
The [supporting ideas](supporting-ideas.md) document names the source of each idea and says where the comparison to agent-assisted coding stops.
