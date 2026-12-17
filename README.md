# seams

**When the chat ends, what does your project remember?**

seams is a set of Markdown conventions and skills for coding agents.
Your agents keep the decisions you make together in the project, where the next person or agent can use them.

[Try it on a plan](docs/guide.md) · [Set up seams](docs/guide/setup.md)

## “Didn’t we just decide that?”

You spend an hour planning a change with your agent.
You say “okay, go!” The first question back is one you thought you’d settled.
Later, in the diff, you find a decision you wish the agent had asked you about.

A plan can record every choice you made and still leave you as the only person who knows how to make the next one.

## What passes from one stage to the next?

Here’s an example based on the seams updater.

**Design.** Decide what to build before getting into how to build it.

> Let people update the files we installed without losing their edits.
> We’ll leave merging their changes for later.

**Plan.** Check the agent’s [read-back](docs/guide/work.md) before it writes the tasks.

> I’ll update the files we installed.
> If you’ve edited one, I’ll leave it alone and tell you what I skipped.

**Implement.** Once you’ve decided the behavior, a faster, cheaper model can write the test.

> Install two files.
> Edit one. Run the update.
> Check that only the untouched file changed and the report names the other one.

**Review.** A reviewer checks the work against the proposal.
You try it and notice a case you missed.

> We can’t tell who wrote some older files.
> Should we skip those too, even if that leaves more work for you?

Your answer might give the agent a reason to suggest a principle:

> **When in doubt, preserve the user’s work.**

If you accept that principle, the next person writing an *uninstaller* has a reason to keep files you edited.
You never had to discuss an uninstaller.

## Your project already remembers

Git remembers what changed.
Tests record what you expect.
Your docs explain how things work.
A teammate taking over tomorrow needs to know which decisions still stand, too.

With coding agents, that handover happens every time you start a fresh session.
A **seam** is a boundary where you decide what carries over.

“Leave this file alone” belongs on one issue.
A principle that should guide every change belongs with the project’s design.

The skills tell agents to check the rules before asking you, record your answer on the work item, and update the docs with the code.
They can suggest a new rule, but only you can accept it.

[See what a new maintainer inherits](docs/guide/handover.md)

## Keep your workflow

Use seams to plan work for your existing process, bring your own ready tasks, or use both halves.

```sh
npx @grrrck/seams init
```

Run this in your project and give the output to your agent.
It proposes [where to keep decisions](docs/guide/decisions.md#where-the-records-live) before changing files.

[Choose a setup](docs/guide/setup.md) · [Browse the skills](docs/guide/skills.md) · [CLI](docs/cli.md) · [Supporting ideas](docs/supporting-ideas.md)

## Work on seams itself

Start with [AGENTS.md](AGENTS.md), the [design](docs/design/index.md), and the [skills](skills/).
