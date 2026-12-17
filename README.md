# seams

<img src="docs/assets/patchwork/project.webp" width="220" align="right" alt="A patchwork project folder holds a conversation, code, and checks together.">

**When the chat ends, what does your project remember?**

seams is a set of Markdown conventions and skills for coding agents.
Keep the decisions you make together where the next contributor (you, your agents, or your colleagues) can use them.

[Try it on a plan](docs/guide.md) · [Set up seams](docs/guide/setup.md)

<br clear="right">

## “Didn’t we just decide that?”

You spend an hour planning a change with your agent.
You say “okay, go!” The first question back is one you thought you’d settled.
Later, in the diff, you find a decision you wish the agent had asked you about.

A plan can record every choice you made and still leave you as the only person who knows how to make the next one.

seams help agents know which problems can be solved from decisions you’ve already made and which problems still need you.

## Your project already remembers

A teammate taking over tomorrow would look in a few familiar places.
With coding agents, that handover happens every time you start a fresh session.

| Record            | Question                  |
| :---------------- | :------------------------ |
| Git history       | What changed?             |
| Tests             | What should still work?   |
| Documentation     | How does it fit together? |
| Design principles | Why do it this way?       |

seams builds on the records you already keep.
Its skills help agents see your vision, know what’s important, and keep documentation up-to-date.

[See where each decision lives](docs/guide/decisions.md)

## What carries over to the next change?

Advice you give on one work item:

> “Don’t retry that call.
> A local file read fails the same way every time.”

The project’s principle:

> “Retry a failure from an external system.
> When the failure is ours, fail fast and say what broke.”

That’s a **seam**: a decision for one task becomes a principle that might guide many.
Agents notice when a principle is new, changing, or out of date, and they draft it.
You decide whether it stays.

If you keep it, whoever writes an *uploader* knows to retry a dropped connection and to stop on a file it can’t read.
You never discussed an uploader.

Principles live in the project’s files, so git shows how they arrived and changed.
Anyone can see how the project’s principles evolved.

[Take over a real part of seams](docs/guide/handover.md)

## Spend your time on the decisions that need you

Agree on what to build before you get into how to build it.
The clearer the project’s vision and the principles that matter, the more precisely an agent can plan the work.
You find out when a feature contradicts the vision before you agree to it.

1. **Design.** Review a proposal that says what you’d be agreeing to and what can wait.
1. **Plan.** The agent tells you what it understood.
   You check it before the agent writes the tasks.
1. **Implement.** Agents follow the project’s rules and ask when those rules leave a big decision open.
1. **Review.** An independent reviewer checks the change.
   You try it and decide what’s right.

Some contradictions only show up once work starts.
Agents raise them, you decide, and the project learns.

[See an example update plan](docs/guide/work.md)

## Keep your workflow

Use seams for planning, implementation, or both.
Keep your coding agent and tracker.

**Ask your agent**

```text
Run npx @grrrck/seams init to set up seams in this project. Work with me as you go, and check in with me before you move or rewrite anything.
```

Your agent proposes [where to keep decisions](docs/guide/decisions.md#where-the-records-live) before changing files.

[Try it without installing](docs/guide.md) · [Choose a setup](docs/guide/setup.md) · [CLI](docs/cli.md) · [Supporting ideas](docs/supporting-ideas.md)

## Work on seams itself

Start with [AGENTS.md](AGENTS.md), the [design](docs/design/index.md), and the [skills](skills/).
