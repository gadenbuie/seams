# seams and Superpowers: two theories of the agent's context

[Superpowers](https://github.com/obra/superpowers) and [seams](https://github.com/gadenbuie/seams) are open source projects that answer the same question: how should a person build software with a coding agent?
Neither runs as a service.
Both are mostly Markdown instructions with a little supporting code, and they take opposite approaches.

A coding agent is a program such as Claude Code or Codex that uses a large language model (LLM) to modify files and run commands through an agentic harness: the tools that give the LLM access to your computer and the prompts that guide it.
Everything the agent reads while it works is its **context**: the instructions it was given, the project files it opened, and the conversation so far.
A **skill** is a Markdown file of instructions that an agent loads when a situation calls for it.

seams and Superpowers both start from the fact that what an agent does depends on what is in its context.
They differ in what they do about that.

**Superpowers disciplines behavior.** It puts a software development process into the context at the start of every session and requires the agent to follow it.
Its instructions and guardrails aim to change how the model behaves in the repository.

**seams disciplines information architecture.** By that I mean how a project's information is organized: which statements are big ideas, which are working records, and which are the code itself, where each is kept, and how each reaches the context.
Its main intervention is structural: it changes the information system around the model rather than relying primarily on stronger prompts.
Because canon, memory, and the code each have their own physical home, an agent gets a strong signal about the authoritative weight of each statement.
This separation also makes it easier for people to see how decisions affect the project, because changes to documents that cover the big ideas stay separate from code changes.
Its operator-facing skills wait for the person to invoke them, while agents load supporting skills when their work calls for them.

I should admit up front that I don't have much experience with Superpowers.
I tried it briefly about a year ago, along with similar projects like [GSD](https://getshitdone.help/), which is also skills-based and quite similar in philosophy.
The claims about Superpowers come from its [repository](https://github.com/obra/superpowers), its [release notes](https://github.com/obra/superpowers/blob/main/RELEASE-NOTES.md), and its [maintainer's writing](https://blog.fsck.com/).

## Superpowers makes the process compulsory

Superpowers is a plugin built by [Jesse Vincent](https://blog.fsck.com) and his company, [Prime Radiant](https://primeradiant.com).
Its [README](https://github.com/obra/superpowers#readme) calls Superpowers "a complete software development methodology for your coding agents, built on top of a set of composable skills and some initial instructions that make sure your agent uses them." [Superpowers v7.0.2](https://github.com/obra/superpowers/releases/tag/v7.0.2) has fifteen skills and an MIT license, and its README gives sixteen install paths for coding agent tools such as Claude Code, Codex, and Cursor.

### The bootstrap

One of the fifteen skills, `using-superpowers`, is the **bootstrap**.
It is about sixty lines long.
Superpowers uses a hook, a command that the coding agent runs when a given event happens, to inject the bootstrap into the agent's context whenever a session starts, and in Claude Code whenever the session context is cleared or compacted.
The hook wraps the text in an `EXTREMELY_IMPORTANT` tag, and the text tells the agent:

> If you think there is even a 1% chance a skill might apply to what you are doing, you ABSOLUTELY MUST invoke the skill.

The bootstrap then lists "Red Flags", thoughts the agent might have, each paired with the reason to ignore it.
For the thought "This is just a simple question", it replies that questions count as tasks and the agent should check for skills.
This list treats the agent's own reasoning as the thing to defend against.

The person doesn't have to invoke anything.
Instead, Superpowers pushes the agent to behave in specific ways by telling it directly, and the agent then finds the right skill and announces that it is using it.

### The workflow the skills prescribe

The skills run in a fixed order:

1. `brainstorming` opens with "You build what you believe your human partner wants, and that belief is usually thinner than it feels." The agent asks questions one at a time and writes a design document.
   A gate follows: "Nothing gets built until your human partner approves the design doc."
1. `using-git-worktrees` creates an isolated copy of the repository for the work, after asking.
1. `writing-plans` turns the approved design into a plan, which the person reviews.
1. Execution happens one of two ways.
   In `subagent-driven-development`, the main session hands each task to a fresh subagent, a separate agent session with its own context, and a reviewer checks the result.
   In `executing-plans`, one session works through the plan.
1. `test-driven-development`, `systematic-debugging`, and `verification-before-completion` apply throughout.
1. `finishing-a-development-branch` offers three choices: merge, open a pull request, or keep the branch.

Once the person approves the design and the plan, the agent is expected to keep going.
The execution skills say: "A running plan does not wait on a human." The agent settles conflicts itself and records each decision in a ledger as a "Ruling".
Four things stop it: a destructive operation, a security-sensitive action, a side effect outside the worktree such as a merge or a push to a shared branch, and a plan so broken that every path forward is a guess.

### What persists

The design and the plan are dated files under `docs/superpowers/`.
The ledger lives in a scratch directory, and the skills delete it after a clean final review, so the commit history is what remains.
The core skills include no tracker, no proposal process, and no project memory.
Vincent publishes a separate plugin for searching past conversations, but the core skills do not call it.

Authority is a short, fixed order: "User instructions (CLAUDE.md, AGENTS.md, GEMINI.md, etc, direct requests) take precedence over skills, which in turn override default behavior." Inside a running plan, the execution skill adds that the spec is the binding authority, the plan is its argument, and the agent's judgment fills the gaps.
This order applies to the work in progress, and it does not label documents that persist.

### Tuning the model's behavior

Superpowers treats the model's tendencies as compulsions to tame.
It directs the model with mandatory skills, forceful instructions, and process guardrails so that the agent performs a specific process in the repository.
Vincent retunes those instructions and guardrails against what models actually do.
Version 7.0 rebuilt brainstorming after "a session designed an iOS app, never asked about platform, and built a web app." Version 7.0.1 softened it again, because users found the default questions annoying and formulaic.
The project measures its changes on a [public evaluation suite](https://github.com/prime-radiant-inc/superpowers-evals) of 94 scenarios across nine coding agent tools.

## seams sorts the project's statements by weight

seams is a set of conventions, [twelve skills](../guide.md#the-skills), and an [optional command line tool](../cli.md), written by Garrick Aden-Buie.
The **operator** is the person who decides what to build and works with coding agents.

seams starts from a different view of the same problem.
What an agent reads while it completes a task matters a great deal, but seams does not require every project to adopt its complete workflow.
It targets how and where information is stored in the project.

As human operators, our decision making, taste, and judgment are our most valuable contributions to a project.
Coding agents typically exhibit poor hygiene in separating high-level decisions from low-level implementation details.

For example, the planning features in coding agent tools often combine high-level design with implementation planning, and they assume you want to talk briefly and then start building.
By design, big design decisions, implementation steps, and status notes end up in the same document.
The project becomes a sea of advice that looks much the same from sentence to sentence.

As a human, you have to read through a plan and judge which statements could change the project's direction for the long term and which are small, inconsequential implementation choices.
The agent has just as much trouble.
An implementing agent can get lost in the minutiae of low-level details, or it can fail to tell the operator about a fundamentally large change that the operator would prefer to be consulted about.

seams separates the information stored in a project by giving each statement a type and a home:

- **Canon** is the name for the project's big ideas: the [vision](../design/vision.md), [principles](../design/principles.md), and [invariants](../design/invariants.md).
  It is called canon because these ideas are not changed lightly, and they tell the operator and the agents alike what the project is about.
  An agent does not change canon on its own judgment.
  The reason is weight more than permission: a change to a big idea is a big deal, so the operator and the agent discuss it first.
  The operator usually makes the change by working with an agent.
  These statements usually live in named files in `docs/design/` so that people and agents can find them easily.
  The folder also holds design overviews, which are memory, not canon: `design/` names the subject, while the specific location within it signals the statement's weight.
- **Memory** is the working record: proposals, plans, work items, [design overviews](../design/overviews/index.md), user documentation, and local notes.
  Memory informs the agent, and it does not become binding because it is detailed, recent, or long-lived.
  Memory is not an extra system.
  It is the documentation and code comments that agents and people already write in a repository. seams weighs the value of each, and keeps existing documents where they belong, such as user-facing documentation or comments, or places new ones where their weight fits.
- **Reality** is the code, tests, and running system, the only evidence of what exists.

Here the two projects differ in kind: Superpowers directs the model with instructions, while seams also uses instructions but mainly changes where project information lives and which readers receive it.
Canon holds the ideas that govern everyone's work, so an agent can check a change against them instead of inferring direction from scattered plans and documents.
The location itself says that an idea is big and that it matters.

Because canon, memory, and the code live in separate places, people and agents can distinguish a big idea from a working record and from the code itself without reading closely.
The separation also makes changes visible: a change to canon is easy to recognize as a big deal, and a session's work item, proposal, or proposed canon change has a distinct place.
A question recorded on a work item stays with the project instead of disappearing into a conversation.

seams does not mainly work by granting or denying permission.
It leans into how coding agents already work: they act on what they read, so placement gives them a clearer signal about weight. seams calls that weight a statement's [**authority**](../guide.md#authority-says-how-much-weight-a-statement-carries), and it tracks separately how much the code backs the statement, which it calls [**grounding**](../guide.md#grounding-says-what-the-code-supports).
Authority depends on the question.
Canon carries the most weight for intent and constraints, an accepted proposal and its work items carry more weight within their selected scope, and code, tests, and runtime evidence decide what exists.
A draft proposal, for example, is memory and authorizes nothing, while an accepted proposal authorizes the work it describes.

Agents can read any file in the repository; no mechanism restricts them to particular statements.
Their prompts and tasks direct their attention, so seams puts information in common places where agents with relevant roles are likely to look.
A reviewer can start with the work item, canon, and change instead of the implementer's notes: form follows attention.

The optional command line tool helps agents navigate the project's knowledge efficiently.
An agent can list, find, or read only the documents it needs instead of loading the entire documentation set, reducing tokens, time, and cost.
During memory maintenance, it can use the same commands to surface relevant information.
The commands print Markdown. `seams list` and `seams find` group results by document type, `seams list` shows a proposal's or plan's status, and `seams read` shows an authority label such as `canon` or `memory (verify against code)`.
The label reports what a document is, not whether its contents are true.

### Operators and agents invoke skills

Operators and agents use twelve skills to apply the seams procedures.
The operator runs six: `seams-adopt`, `seams-propose`, `seams-plan`, `seams-route`, `seams-reconcile`, and `seams-overview`.
Agents (or their operators) load five others when their work calls for them: `seams-document`, `seams-orient`, `seams-shape`, `seams-track`, and `seams-work`.
Either the operator or an agent can run `seams-quickstart`.
Each skill's frontmatter lists its group and who may invoke it.

With the complete collection, the operator and agents can move work from an idea through a proposal and plan to implementation.
If no consequential decision remains open, they can skip the formal proposal and detailed plan and match the process to the decisions involved rather than the amount of work.
A proposal helps them focus on the problem, scope, decisions, and limitations before implementation details take over.
When the operator accepts the proposal, an agent applies its durable parts to canon right away, even before the code catches up.
If the code does not yet follow an accepted invariant, the agent marks it *Planned*; the invariant still binds new work immediately.

A planner turns the accepted direction into units of work and records them in the project's chosen tracker, such as GitHub issues, Markdown files, or kata.
The planner can also create a plan document or folder in `.agents/` when the work needs supporting files.
Agents update the affected user documentation and design overviews as part of implementation.
Afterward, the operator can run `seams-reconcile` to find drift among canon, memory, and code.
For code review, the operator can use external tools rather than another seams workflow.

The operator can run `seams-route` to send each unit to a subagent in its own worktree, or let one agent carry a ready unit without orchestrating subagents.
An agent acting as router follows one firm instruction: "You do not implement units yourself." The operator still decides when to merge the result.
I find `seams-route` and `seams-work` to be useful, but you can skip their installation with [`--docs`](../guide.md#adoption-modes) if you would rather keep your own workflow process.

Canon also helps an agent handle consequential questions, such as those about product behavior, shared interfaces, or safety.
Often the principles or invariants already answer the question, and the agent can decide it on its own by following them.
When canon does not answer a consequential decision, the agent records the question on the work item and stops that part of the work.
The question goes back to the operator or the project's existing decision process.
Canon states this as an [invariant](../design/invariants.md#7-an-agent-records-an-unanswered-consequential-question-and-stops): "The agent doesn't choose an answer silently."

## What each approach assumes

The two projects differ on three points, each a consequence of their different perspectives on the problem.

### What goes wrong

Superpowers assumes the agent is capable but moves too fast, builds from a thin guess about what the person wants, and talks itself out of process.
It locates the problem in the model's behavior and uses prompting and process guardrails to direct that behavior, including rules written so that the agent cannot argue its way out: "You cannot rationalize your way out of this."

seams assumes the agent is capable but prone to guess and fill in missing details on its own.
It tries to influence the material in front of the model and right-size that information to the task.
When high-level decisions and implementation details are blended together, the model has trouble assessing their relative value and weight.
Physical separation reduces that guesswork: the model can distinguish canon from one-off decisions made during planning.
Giving decision-making [principles](../design/principles.md) their own named place also helps the model understand how to make similar decisions in the future.

### The role of the human

In Superpowers, the person is a partner at two gates, the design and the plan.
After those, the execution skills tell the agent to decide and keep going, because "a session parked on a question costs their whole day and buys nothing." Vincent describes the project as a way "to let everyone make use of my experience managing teams of juniors (and then teams of agents)." It packages one practitioner's method for directing workers.

In seams, the operator's time is the scarce resource, spent on deciding what to build and accepting changes to canon.
The [vision](../design/vision.md) says seams "is not an autonomous pipeline, and it doesn't aim for the longest unattended run." seams also expects the operator to stay involved during implementation.
Canon gives the operator a way to judge when work has gone off the rails.
If implementation requires a canon change, the agent stops and brings the decision back to the operator.
That moves the conversation from implementation details back to the principles governing the work.

Each side weighs the same two costs, a wrong guess against a stopped agent, and reaches a different answer.
This is a real disagreement.

### The unit of work

Superpowers treats the session and the plan as its unit.
The process is re-injected at each start, and the artifacts of a run are mostly disposable.

seams treats the project as its unit and assumes an agent "keeps no memory between sessions or workers." So it maintains design overviews as current memory, keeps proposals and plans as history, and runs `seams-reconcile` to find drift between canon, memory, and code.

Each approach also has a cost the other avoids.
The Superpowers bootstrap is paid for in every session, and the maintainers note that "its size is paid for constantly." seams puts the weight on the operator, who has to choose its operator-facing stages and maintain the document homes, and it cannot govern an agent that never reads the project's `AGENTS.md`.
In short, Superpowers expects the person to supply intent up front and the agent's discipline to carry it through. seams expects intent to keep arriving throughout a project, so it gives intent a place to be written down, and it expects the agent to ask at the right moment.

## Side by side

| Question                              | Superpowers                                                                        | seams                                                                                                         |
| :------------------------------------ | :--------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ |
| Latest release                        | [7.0.2](https://github.com/obra/superpowers/releases/tag/v7.0.2), November 3, 2026 | [0.2.0](https://github.com/gadenbuie/seams/releases/tag/v0.2.0), December 2, 2026                             |
| GitHub stars on December 2, 2026      | 331,213                                                                            | 0                                                                                                             |
| Contributors                          | 44 listed by GitHub                                                                | 1: me                                                                                                         |
| Where does it intervene?              | Model behavior, through prompting and process guardrails                           | The project's information structure: document homes, weights, and context for each reader                     |
| What starts a skill?                  | The agent, because the bootstrap requires it                                       | The operator for stage skills, or an agent for supporting skills                                              |
| What does it add to every session?    | The bootstrap, through a hook                                                      | Only instructions in the project's `AGENTS.md`                                                                |
| Where do ideas become decisions?      | `brainstorming` writes a design document to `docs/superpowers/specs/`              | `seams-propose` writes to the proposals home, `.agents/proposals/` by default                                 |
| Where do plans live?                  | A dated file in `docs/superpowers/plans/`                                          | Units in the project's tracker, with optional files or folders in the plans home, `.agents/plans/` by default |
| What records the work?                | A ledger, deleted after the final review                                           | One record per work item in the tracker                                                                       |
| What tells an agent which text binds? | A fixed order of user instructions, skills, then defaults                          | The type and home of each document, the question being answered, and acceptance by the operator               |
| Who changes direction?                | The agent, within limits, logging each ruling                                      | Only the operator changes canon; agents decide local choices and stop on unanswered consequential questions   |
| What does it say about writing code?  | A great deal: test-first development, root-cause debugging, evidence rules         | Little: it governs how decisions are made and recorded                                                        |
| Which parts must a project adopt?     | The core methodology and its bootstrap                                             | Documentation and planning, the implementation workflow, or both                                              |
| How does it reach an agent?           | A plugin for each of sixteen install paths                                         | Files in the repository, plus an optional command line tool                                                   |

## Where they agree

The projects share more than their contrast suggests:

- Neither is a work tracker.
  The Superpowers ledger is temporary, and in seams "each project chooses its own tracker."
- Both gate work on an explicit go-ahead: an approved design document and plan in one, an accepted proposal or a direct operator request in the other.
- Both can recommend a workflow that gives implementation to a fresh subagent and reviews it independently.
  Both also stop a fix loop that is not converging: Superpowers after five rounds, and seams after three findings against the same mechanism.
- Both want evidence before anyone calls work done.
  Superpowers' [`verification-before-completion`](https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md) says "evidence before assertions always", and [`seams-work`](https://github.com/gadenbuie/seams/blob/main/skills/seams-work/SKILL.md) says "A summary or a checked box is not evidence."

## Could they work together?

The two mostly act at different levels.
Superpowers describes how to work inside a unit: test first, debug from the root cause, verify before claiming success. seams describes what binds the work and where its decisions and records go.
Version 0.2.0 explicitly allows each side of seams to coexist with another process.
I have not tried them together, so what follows is an inference.

A documentation-only seams installation could prepare ready items in the tracker and hand implementation to Superpowers.
A workflow-only installation could accept ready work from another decision and planning process, with Superpowers supplying that earlier process.
Neither combination is built in.
A project would have to define the hand-off and keep one work record.

The first conflict is that both have an idea-to-plan stage. `brainstorming` and `seams-propose` both turn an idea into an agreed design, and each writes to its own folder.
A decision recorded in two places is the problem seams exists to prevent, so a project would have to choose one of them for each stage.

The second is the trigger.
The Superpowers bootstrap says to invoke skills before any response, and seams says nothing runs until it is invoked.
Superpowers does rank an instruction file above its skills, so a line in `AGENTS.md` could in principle say which skills to use and when.
The execution-side skills, which cover test-driven development, debugging, and verification, could supply the engineering discipline that seams leaves to the project.

## What the evidence shows

Neither project has independent evidence that its approach produces better software. [Vincent reports](https://blog.fsck.com/2026/06/15/Superpowers-6/) that, in the project's own testing, builds made without Superpowers' skills were faster and cheaper but "significantly buggier".
The [evaluation suite](https://github.com/prime-radiant-inc/superpowers-evals) is public, and I found no independent replication.
Critics on [Hacker News](https://news.ycombinator.com/item?id=48739459) report heavy token use and argue that newer models no longer need the process.
Others describe a reviewed design that "actually matches my mental model."

seams has no comparative measurements.
Its [supporting ideas](../supporting-ideas.md) page cites older research in other fields and says where the comparison to agent-assisted coding stops.
I am using seams to develop seams itself, and in my daily work.
Its goal is less about producing better software than about making software production easier and more enjoyable for the humans and agents involved.
By that measure, it is working very well for me.

## Facts and dates

The Superpowers description and installation figures were checked on 2026-11-30, and the repository metadata in the table was checked on 2026-12-02. [Anthropic's official plugin marketplace](https://primeradiant.com/claude-plugin-stats/) showed 1,123,984 installs on 2026-10-16, its latest data point, and that count excludes installs from other sources.
Superpowers changes quickly, with seven major versions in about a year, and its README lags its skills in places, so this article follows the skills.
The seams description is of version 0.2.0.
