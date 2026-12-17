# seams

You want your best model’s help designing an API.
Do you need it to update every call site?

With seams, you spend your time on design.
Markdown conventions and agent skills turn your decisions into tasks a faster, cheaper model can handle and a reviewer can check.

[Try it on one feature](docs/guide.md) · [Set up seams](docs/guide/setup.md)

## When I say “okay, go!” what have I agreed to?

**Design.** You’re designing a chat export API.
Should an extension have access to the whole conversation?
With a strong model, you work out a proposal: give one built-in extension just the final reply.
Keep the API private while you try it.

**Plan.** Before creating tasks, the planning agent checks with you:

> I’ll build one extension that saves the final reply in a chat as plain text.
> If it needs earlier messages, I’ll stop and ask.

**Implement.** A cheaper model can take this task from your tracker:

> Save the final reply.
> Test with two replies and a tool call.
> Only the last reply should appear in the file.

If review keeps finding problems, the routing agent can move work to a stronger model.

**Review.** An independent review finds the code matches the proposal.
The tests pass.
You open the saved reply and can’t tell what question it answers.
Good thing you tried it before publishing the API.

## Why seams?

Another agent starts a second extension.
Was “only the final reply” a shortcut for the first one, or a privacy rule for *every* extension?

That’s a seam between one feature and the whole project.
Keep the shortcut in the proposal.
Put a privacy rule in the project’s invariants.
Now each agent knows what you decided without having to ask again.

[Follow the example](docs/guide/work.md) · [See what a fresh agent reads](docs/guide/decisions.md)

## Keep your workflow

Use seams to plan work for your existing process, or give agents ready tasks from your own tracker.

```sh
npx @grrrck/seams init
```

Give the output to your coding agent.
It asks before changing project files.

[Choose a setup](docs/guide/setup.md) · [Browse the skills](docs/guide/skills.md) · [CLI](docs/cli.md) · [Supporting ideas](docs/supporting-ideas.md)

## Work on seams itself

Start with [AGENTS.md](AGENTS.md), the [design](docs/design/index.md), and the [skills](skills/).
