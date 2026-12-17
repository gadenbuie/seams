# seams

<img src="docs/assets/patchwork/project.webp" width="220" align="right" alt="A patchwork project folder holds a conversation, code, and checks together.">

**When the chat ends, what does your project remember?**

seams is a set of Markdown conventions and skills for coding agents.
Keep the decisions you make together where the next contributor can use them.

[Try it on a plan](docs/guide.md) · [Set up seams](docs/guide/setup.md)

<br clear="right">

## “Didn’t we just decide that?”

You spend an hour planning a change with your agent.
You say “okay, go!” The first question back is one you thought you’d settled.
Later, in the diff, you find a decision you wish the agent had asked you about.

A plan can record every choice you made and still leave you as the only person who knows how to make the next one.

seams helps agents tell which decisions you’ve already made and which ones still need you.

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
Its skills tell agents where to look, which decisions still apply, and what to update as they work.

[See where each decision lives](docs/guide/decisions.md)

## What carries over to the next change?

On one work item:

> “Leave this file alone.
> I’m still editing it.”

In the project’s principles:

> “I’d rather finish an update by hand than risk losing someone’s edits.”

That’s a **seam** between a decision about one task and a reason that might guide many.
Your agent can suggest a principle.
You decide whether to keep it.

If you do, someone writing an *uninstaller* knows why they should preserve local edits.
You never had to discuss an uninstaller.

[Take over a real part of seams](docs/guide/handover.md)

## Spend your time on the decisions that need you

Agree on what to build before you get into how to build it.
The more precisely you can describe a task, the easier it is to give it to a faster, cheaper model and check the result.

1. **Design.** Review a proposal that says what you’d be agreeing to and what can wait.
1. **Plan.** The agent tells you what it understood.
   You check it before the agent writes the tasks.
1. **Implement.** Agents follow the project’s rules and ask when those rules leave a big decision open.
1. **Review.** An independent reviewer checks the change.
   You try it and decide what’s right.

What you learn can guide the next design.

[See an example update plan](docs/guide/work.md)

## Keep your workflow

Use seams for planning, implementation, or both.
Keep your coding agent and tracker.

**Ask your agent**

```text
Run npx @grrrck/seams init to set up seams in this project. Work with me as you go, and check in with me before you move or rewrite anything.
```

Your agent proposes [where to keep decisions](docs/guide/decisions.md#where-the-records-live) before changing files.

[Try it without installing](docs/guide.md) · [Choose a setup](docs/guide/setup.md) · [Browse the skills](docs/guide/skills.md) · [CLI](docs/cli.md) · [Supporting ideas](docs/supporting-ideas.md)

## Work on seams itself

Start with [AGENTS.md](AGENTS.md), the [design](docs/design/index.md), and the [skills](skills/).
