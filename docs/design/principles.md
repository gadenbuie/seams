---
title: Principles
description: Read when deciding between options, so decisions follow the operator's standing preferences.
---

# Principles

Principles record the operator's standing preferences for decisions along the path from an idea to implementation.
They cover choices such as how code is structured, which tools to use, how errors behave, when compatibility matters, and whether to prefer feature breadth or depth.
They let agents apply the operator's judgment when several options could work.
Each principle says what to prefer and how to apply it.
A principle has an opposite that a reasonable project could prefer, so it says which of two good things wins, e.g., "clear over clever".
A statement whose opposite no project would choose, e.g., "write correct code", isn't a principle yet.
Ask what it costs, and record the preference that the cost shows.
When a principle and an invariant disagree, the invariant wins.

## Account for the strengths and limits of both parties

Every convention in seams should fit how operators and agents actually work, and it should account for the mistakes each party tends to make.

| Party    | Strengths                                                       | Limits                                                                                                                                             |
| :------- | :-------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| Operator | Intent, judgment, and knowing what the project is for           | Can read only a limited amount in one sitting. Can't cheaply check a detailed plan. Learns most by using the software.                             |
| Agent    | Reads everything, writes detail quickly, and follows procedures | Can't tell which text the operator stands behind. Builds software from a half-formed plan as written. Keeps no memory between sessions or workers. |

When you add or change a convention, name the limit it accounts for.
If a convention helps one party by adding work for the other, look for a version that helps both.
For example, a read-back saves the operator from reading a detailed plan, and it costs the planner one short summary.

## Give each reader only what its task needs

Each reader should receive the smallest set of statements its role and task need.
An implementer doesn't need unselected ideas, and a reviewer shouldn't read the implementer's notes, because the notes would weaken an independent review.
Point to files instead of copying them, so each fact keeps one home.
A skill can carry its own copy of a reference that another skill also uses, when each skill needs it at its own moment and must work on its own.
Keep such copies identical with a check, so the fact still has one version.

## Make room for scratchpads

Experiments, research, and background can be useful without becoming plans or maintained documentation.
Give these low-friction notes their own home and keep them out of general listings and searches.
Move any content that informs a decision or selected work into the artifact that owns it.

## Settle consequential decisions before the work, and leave the rest

Decide product behavior, persistent data, public or shared interfaces, safety, and acceptance before an implementer starts.
Leave choices that are local and easy to reverse to the implementer.
A mechanical change or a well-understood bug fix needs a work record and verification, and it doesn't need a proposal.
Add detail when work is selected and when its risk calls for it, not before.
Processes in seams scale more by the size of the decisions being made than by the size of the work.
For example, a task without consequential decisions may skip the formal proposal phase.
Changes to canon are a clear signal of highly important decision making.
Work that needs coordination across several areas also keeps the fuller process, and each project decides what counts as coordination.

## Record how decisions are made, not every decision

Turn decisions into principles that can answer future questions.
A list of past decisions can't answer a new question, and it leaves the operator to turn the list into lessons by hand.
When a proposal rejects an option, record the reason as a principle if the reason applies beyond that one proposal.
The history of a single decision stays in its proposal.

Canon records accepted intent, not implementation details or explanations of how the built system works.
If a proposal's canon change seems to need implementation before it can land, reconsider its type.
Rewrite it as intent that can guide work now, or keep it in the proposal and work items until implementation provides the explanation needed in user documentation or a design overview.
Do not delay the canon edit until implementation.
A **Planned** invariant still belongs in canon because it binds new work before existing code satisfies it.

## Keep looking for chances to learn

Canon improves through the work, not only in sessions set aside to write it.
The seams skills watch for moments when canon could have said more, and suggest what they find without waiting to be asked.
The operator still accepts every change before it enters canon.

Two moments matter most.
Some questions have to reach the operator, because nobody can predict every problem before work starts.
For example, a change can break an unrelated test or expose an assumption elsewhere in the code.
Other questions are avoidable, because canon already held the answer or should have held it.
And when the operator makes a decision, its reason may apply beyond the case at hand.

After each question or decision, ask whether canon could have answered it or should answer the next one like it.
If so, propose the principle, non-goal, or invariant that would.
If not, keep the answer on the work item and don't turn a single case into a rule.

## Build in small parts that the operator can use early

Systems made of small, separate parts are cheaper to build and cheaper to change.
Land the smallest interface that lets the operator use the core behavior first, e.g., a command line tool before a web UI.
Later interfaces, e.g., a web UI or an MCP server, are then built on that core.
When work lands, give the operator something to try, e.g., "the command now does X, run it like this", and not only a summary to read.
Size each unit of work so one agent can finish it in one session.

## Prefer repair, replacement, or revert over added layers

When something breaks, fix it where it breaks, replace the part, or revert it.
Don't add a guard, timer, lock, queue, or flag around a problem unless a requirement names the need for it.
When the same kind of problem keeps coming back, change the design so the whole kind of problem goes away.

## Build on established ideas

seams applies older ideas to agent-assisted coding, and it avoids reinventing them.
Use plain words alongside the established term so readers can find the source.
Use the established term itself when it makes an agent more likely to behave the way the operator wants.
The [supporting ideas](../supporting-ideas.md) document cites the source of each idea.
Avoid military doctrine as a source when a reasonable alternative exists.

## Keep tools focused on information

Tools help people and agents find, read, and maintain project information without taking over the project's way of working.
A tool may report the source and authority of a statement, but it may not raise the statement's authority or treat retrieval as verification.

Prefer small commands with explicit inputs and bounded output.
An agent chooses what to look up and which documents to read.
Tools handle deterministic checks and leave judgments about intent, meaning, and current behavior to the operator and agents.

## Prefer safe to run over self-cleaning

Show what a change will do and ask for confirmation, rather than make it and ask for forgiveness.
A person should be able to run any seams command without first checking what it might change.
A command or option whose name says what it changes, e.g., `seams skills install` or `--update-index`, makes that change without asking, because calling it is the request, and it changes nothing beyond it.
A command that gathers several changes under one name, e.g., `seams skills update` or `seams init`, makes changes on its own only to files seams wrote and can show are unchanged.
For anything else, it shows what it would do and asks first, or only reports when no one is there to answer.
An agent may make such a change once the operator agrees.
A project can end up with leftovers it has to clear by hand; that is the cost.

## Format plain-text output as Markdown

Plain text that a tool prints for people and agents to read should use Markdown wherever reasonable.
Single-line results, warnings, and text meant to be copied verbatim can stay plain.
Markdown structure, such as headings, lists, and tables, states the shape of the output instead of leaving it to indentation or separators.
State a value once where it clearly describes every item that shares it, rather than repeating it on each row.
Prefer bulleted lists with at most two levels.
Use a table only when the data is truly rectangular, so that every row has the same columns.

Text quoted from a project document goes somewhere it cannot inject structure, such as a fenced code block.
Markdown output is a convenience, not a contract: the tools do not own rendering and do not try to control how a renderer treats what a document contains.

Stable machine output, such as a JSON format, keeps its own contract and does not follow this principle.

## Maintain documentation with the work

Documentation helps fresh agents and the operator understand the current system at a level that code can't provide on its own.
Implementers update the user documentation and design overviews affected by their work, because a separate documentation step loses the context that produced the change.
A new feature can be documented after its behavior becomes stable, and an existing feature keeps its documentation current as it changes.

Give each fact one owning document and update that document instead of appending implementation history.
Agents verify documentation claims against code and tests.
The operator reads the documentation to judge whether the resulting system matches their intent.

## Leave work tracking open

seams defines what a work tracker has to hold, and it leaves the choice of tracker to the project.
A tracker only has to say where things live, e.g., how it marks an open question on a work item.
The seams skills decide when things happen and who does them.

## Make room for existing workflows

Documentation, planning, and implementation form a connected path, and the boundary between them is not always sharp.
Preserve genuine shared procedures and hand-offs rather than forcing every skill or document into a separate category.

Operators often have strong preferences about how their work gets done, shaped by their projects and habits.
Make seams' core value available without asking operators to replace an existing workflow entirely.
A project should be able to use the parts that help it and keep the rest of its workflow intact.

Offer the complete path as the default because the workflow skills add value, but do not make adopting that path a precondition for benefiting from seams.
When a boundary would make a shared procedure less useful or duplicate it, keep the procedure shared and make the hand-off clear.

## Keep the core in the documentation skills

The rules and procedures at the core of seams, e.g., how authority works, when to ask the operator, and how to judge work against canon, live in the shared foundation and documentation skills.
The workflow skills build on them and improve how work gets done when they are installed, but they never hold the only copy of a core rule.
A documentation-only installation is the baseline.
A workflow-only installation is a compatibility option, and it may lack some of this advice.
When a core rule first appears in a workflow skill, move it to the foundation or documentation skill that owns it, and point to it from the workflow skill.

## Add a skill only for a moment no skill covers

A skill earns its place by being loaded at the right time.
A new skill needs its own moment, a reader and a time to load it that no existing skill covers, and a description that makes that moment obvious.
Otherwise add a reference to the skill that owns the moment.
When guidance would sit in a skill that is unlikely to be loaded at that moment, prefer a small skill with a clear moment.
