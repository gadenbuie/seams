# seams

seams is a set of conventions and agent skills for building software with coding agents.
It coordinates where project information lives so you and your agents can see and maintain the seams where decisions, plans, and code meet.
You put the conventions in your repository and install the skills in your agent harness.
You and your agents then invoke the skills when you discuss a feature, plan work, implement it, or review it.

seams isn't an application, an agent harness, or a work tracker.
No seams service runs in the background, and no skill acts until you or an agent invokes it.
You keep using your preferred coding agent, tracker, and review tools.

## Start a project

Run this in your project:

```sh
npx @grrrck/seams init
```

Or paste this into any agent that can reach your project:

```text
Run npx @grrrck/seams init to set up seams in this project.
```

The command tells your agent to read the `seams-adopt` skill from the CLI package.
It installs skills only if you choose a scope at the prompt or pass `--install-skills` in agent mode.
The agent reads your existing files, explains what it proposes, and asks before changing project files.
The CLI is optional, and the [setup section below](#install-the-skills-and-adopt-the-conventions) covers the steps without it.

You can adopt documentation and planning with your existing implementation process (`--docs`), adopt the implementation workflow with ready work from another decision and planning process (`--workflow`), or use both.
Using both is the default.
The guide explains the [skill groups and their hand-offs](docs/guide.md#the-boundary-between-documentation-and-implementation) and gives the [setup commands](docs/guide.md#start-adoption-and-choose-whether-to-install-skills) for each choice.

## Why use seams

A project that uses coding agents collects ideas, plans, notes, rules, task records, and summaries.
An agent can read an abandoned plan and an accepted rule without knowing which one should guide its work.
You can find the mistake only after the agent has built the wrong thing.

seams gives each kind of information a home and says what an agent may do with it.
The conventions also keep your decisions separate from the agent's working notes and from evidence about what the code actually does.

| Information                                     | Where it lives                                  | What an agent may do with it                                                                      |
| :---------------------------------------------- | :---------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| Vision, principles, and invariants you accepted | Named files in `docs/design/`                   | Follow them. Only you can accept a change. An accepted proposal's canon changes apply right away. |
| Design overviews and user documentation         | `docs/design/overviews/` and your documentation | Use them to understand the system, and verify their claims against code and tests.                |
| Proposals, plans, and work items                | `.agents/` and your tracker                     | Use them for the work they describe. A proposal authorizes work only after you accept it.         |
| Code, tests, and the running system             | Your repository and running services            | Use them as evidence of what exists.                                                              |

The names **canon**, **memory**, and **reality** refer to these three kinds of information.
They aren't names of software components, and a project can use different file paths when its agent instructions name those paths.
Memory has no single shape or home, and keeping it clear takes deliberate maintenance.

After `seams-adopt`, a project looks like this:

```text
your-project/
├─ AGENTS.md            tells agents where the seams are
├─ docs/design/         canon: what binds the project
│  ├─ vision.md         what the project is for
│  ├─ principles.md     how to decide
│  ├─ invariants.md     rules that always hold
│  └─ overviews/        how the system works now
├─ .agents/
│  ├─ proposals/        proposals for work
│  └─ plans/            implementation plans
└─ ...                  code and tests: what exists
```

seams adds no service and no build step.
It is opinionated about keeping different kinds of information apart, not about taking over your workflow.
This layout is one example, and you can put these files wherever they fit your project, though we recommend keeping each kind.

## Every hand-off leaves a record the next stage can read

With the complete collection, you start by discussing an idea with an agent.
For work that needs discussion, you run `/seams-propose` and decide what the proposal means.
You then run `/seams-plan` to turn the accepted proposal into tracked units of work, and `/seams-route` to send those units to agents.
Small, clear changes can go straight to an agent without a proposal or a detailed plan.
When you want a written explanation of how a system works now, run `/seams-overview`.

A proposal is like a Python Enhancement Proposal (PEP) for your own project.
It focuses on the problem, scope, decisions, and limitations, so you can judge whether the idea fits the project before anyone plans the implementation.
Coding agents often move quickly from an idea to files, functions, and work steps.
Those details are useful after you accept a direction, but they get in the way while you are still shaping it.
The proposal is a separate step because it protects the high-level decision, not because every change needs more process.

```mermaid
flowchart LR
    A["You and an agent<br/>discuss an idea"] -->|"Proposal"| B["You accept<br/>the proposal"]
    B -->|"Accepted proposal"| C["A planner writes<br/>work items"]
    C -->|"Work items"| D["Agents implement<br/>and review the work"]
    D -->|"Code, tests, and documentation"| E["You review the documentation<br/>and try the software"]
    D -->|"Questions that change scope"| A
    E -->|"Corrections or a new direction"| A
```

Each stage has an owner and leaves a record:

| Stage | Who              | What happens                                     | Record it leaves                       |
| :---- | :--------------- | :----------------------------------------------- | :------------------------------------- |
| 1     | You and an agent | Discuss an idea until you agree.                 | A proposal                             |
| 2     | You              | Accept the proposal, and decide what it means.   | An accepted proposal and updated canon |
| 3     | A planner        | Write small units of work a fresh agent can run. | The plan                               |
| 4     | Agents           | Implement, check each other, and land the work.  | Code, tests, and a design overview     |
| 5     | You              | Try the software, judge it, and correct course.  | Corrections or a new direction         |

The stages you own are the decisions: what to build, what binds the project, and whether the result is right.
Corrections or a new direction start the loop again.

Each stage leaves information for the next stage.
A proposal carries your decisions into planning, and work items carry the plan into implementation.
Agents update design overviews and user documentation as the system changes.
You can ask for a design overview directly with `/seams-overview`.
Only you can accept changes to canon.
Acceptance changes intent; implementation changes reality.
Accepting a proposal applies its canon changes immediately, while design overviews and user documentation change with implementation.

Especially in greenfield work, current-state explanations flow from **proposals to plans to design overviews**.
The proposal holds the selected direction, and the plan organizes execution.
As agents implement the design, they move the lasting explanation into an overview.
The proposal and plan remain history, while the overview describes the current system.
Not every unit needs an overview.

Markdown files and tracker records carry information between stages and fresh agent sessions.
Agents read the records from earlier stages instead of relying on another agent's session memory.

The skills tell agents how to record decisions, ask you questions, continue work in a fresh session, and report what you can try.
Agents do the planning, implementation, and review.
You make the product decisions, accept changes to the project's rules, and judge whether the finished work matches what you wanted.

You don't need every convention or skill on the first day.
A new project can start with a short `AGENTS.md`, a few lines of vision, and a tracker.
The [guide](docs/guide.md) explains the stages, the information types, and the skills in more detail.

## Start here

| I want to                                | Read                                                                                                                                |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| Understand how seams works               | [The guide](docs/guide.md)                                                                                                          |
| Choose documentation, workflow, or both  | [The guide's boundary and adoption modes](docs/guide.md#the-boundary-between-documentation-and-implementation)                      |
| Start a project with the CLI             | [Start a project](#start-a-project)                                                                                                 |
| Set up seams in a project                | [The guide's setup section](docs/guide.md#setting-up-seams-in-a-project) and the [`seams-adopt`](skills/seams-adopt/SKILL.md) skill |
| See which skills exist and who runs them | [The guide's skills section](docs/guide.md#the-skills)                                                                              |
| See the rules seams keeps                | [Vision](docs/design/vision.md), [principles](docs/design/principles.md), and [invariants](docs/design/invariants.md)               |
| Read what agents follow                  | [The skills](skills/)                                                                                                               |
| Know where the ideas come from           | [Supporting ideas](docs/supporting-ideas.md)                                                                                        |

## Install the skills and adopt the conventions

The [start of this page](#start-a-project) shows the command and the prompt.
Installing the skills and adopting the conventions are separate steps.
Without the CLI, use the [guide's group table](docs/guide.md#the-skills) to choose the skills for your adoption mode, then copy or link those skill folders into your agent harness's skill directory.
Keep the folders together so their references to sibling skills still resolve.
Then run `/seams-adopt` in your project to set up the conventions.
The skill reads your existing files and asks before moving or rewriting them.

## Work on seams itself

The canon for seams lives in [`docs/design/`](docs/design/index.md), its proposals live in `.agents/proposals/`, and its work is tracked in kata.
The [`AGENTS.md`](AGENTS.md) file is the entry point for agents working on seams itself.

Use the parts that fit your project.
