# seams

Decide what your coding agents build without reviewing every detail of how they’ll build it.

seams gives you conventions for your project and skills you install in your coding agent.
You agree on a proposal, your agent turns it into a plan, and you check what it understood before it starts work.
You keep your tracker and review tools.

[Try it on one feature](docs/guide.md) · [Set up seams](docs/guide/setup.md)

## If I say “looks good,” what have I agreed to?

A colleague sent me a plan they’d worked out with several models.
It made a good case for adding extensions.
Here are two of its 497 lines.

> **96** `turn.text`: the last assistant message's text without known tags; test with a tool call
>
> **424** Long-term goal: a simple core, with as much as possible built as extensions.

## There’s a seam at the semicolon.

Everything before it tells extension authors what they can count on.
Everything after it tells an implementer how to check it.
I want a say in the API.
I’m happy to leave the test to the agent.

And line 424? I might want to try one extension without making extensions the default for future work.

That’s where the name comes from.
At each **seam**, where a proposal becomes a plan or a plan becomes code, you decide what carries over.

If I want line 424 to guide future work, I can accept it as a project principle.
Otherwise the next agent has no reason to treat an old plan as a rule.

Here’s how you could split those two lines:

- **Proposal:** Should extensions get the final reply with the tags removed?
- **Plan:** Test the text an extension receives when the assistant calls a tool before replying.
- **Project principle:** Prefer extensions to adding features to the core.
  Only adopt this if you want it to guide future work.

## What the agent gives back

Suppose you agree on what `turn.text` means but leave the bigger question open.
Before creating work items, the planning agent gives you a short **read-back**:

> You’ll be able to try one extension that saves the final reply to a file.
> I’ll leave existing features in the core and won’t publish an API.
> If the extension needs access to earlier messages, I’ll stop and ask.

That’s a good time to say, “Wait, I do want other people to write extensions.”

The `seams-propose` skill helps you weigh the options.
Once you accept a direction, `seams-plan` asks you to check the read-back, then writes the work items in your tracker.

A fresh agent can pick up an item without the chat.
It can choose where a helper lives.
If it needs a decision you haven’t made about what an extension can see, it records the question and pauses that part of the work.
You try the extension before anyone builds a dozen more.

[Follow the example](docs/guide/work.md) · [See what a fresh agent reads](docs/guide/decisions.md)

## Try it on one feature

Give your agent a plan you’re about to review and ask:

> Separate the decisions I need to make from the implementation plan.
> Tell me what I’ll be able to try first, what you’ll leave alone, and when you’ll stop and ask.
> Don’t start work yet.

The [guide](docs/guide.md) shows how to use the answer.
For a clear bug fix, just ask for the fix.

## Set up seams

Run this in your project and give the output to your agent:

```sh
npx @grrrck/seams init
```

The command prints setup instructions and offers to install the skills at a terminal.
Your agent reads the project and asks before changing its files.
You can keep your own implementation process with `--docs` or bring ready work to `--workflow`.
The default includes both.

[Setup with or without the CLI](docs/guide/setup.md) · [Skills](docs/guide/skills.md) · [Supporting ideas](docs/supporting-ideas.md)

## Work on seams itself

Start with [AGENTS.md](AGENTS.md), the [design](docs/design/index.md), and the [skills](skills/).
