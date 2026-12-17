---
title: Set up seams
description: Choose which parts of your workflow to keep, install skills, and agree on where project decisions and work records live.
---

# Set up seams

You can use seams in a project that already has years of decisions in issues and design docs.
You don’t have to convert every old issue or reconstruct every decision.
Start with the records you already trust.
You can keep your current tracker and review tools in every case.

## Choose where to start

The easiest start is to ask your coding agent to set it up:

```text
Run npx @grrrck/seams init to set up seams in this project. Work with me as you go, and check in with me before you move or rewrite anything.
```

The agent runs the command and follows the instructions it prints.
It proposes [where to keep decisions](decisions.md#where-the-records-live) before changing files.

To choose the setup yourself, run **one** of these commands from your project with Node.js 22.20 or later and npm.
Give the output to your coding agent, or ask the agent to run the command and follow the instructions it prints.
Add `--dry-run` to preview the selection without writing files.

### I want to keep my implementation process

```sh
npx @grrrck/seams init --docs
```

Use seams for documentation, proposals, and planning.
Your agent writes ready items to your tracker using your project’s instructions.
Your usual process takes it from there.

### I already have a way to plan work

```sh
npx @grrrck/seams init --workflow
```

Bring ready items from your own planning process.
Use seams to implement and review them.
Unresolved questions about direction go back to your planning process.
Your agent keeps existing proposal and plan folders but won’t create empty ones.

### I want to use both

```sh
npx @grrrck/seams init
```

The default includes both groups, just like passing `--docs --workflow`.
You still choose how much a change needs.
A clear fix can go straight to one agent.

## Decide whether to install skills

Installing a skill makes instructions available to your agent.
Adopting the conventions means agreeing on how your project will work.
You can do either without the other.

**At a terminal**, `init` offers to install the [selected skills](skills.md) in the project or globally, or to skip installation.
The default is to skip.
If you choose a scope, you can pick the coding agents that should see the skills.

**When an agent runs the command** or there’s no terminal, it installs nothing unless you add `--install-skills`.
For example, to have an agent install the documentation and planning skills for this project:

```sh
npx @grrrck/seams init --docs --install-skills
```

Add `--scope global` to make them available across projects instead.
In agent mode, `--scope` requires `--install-skills`.
At a terminal, `--install-skills` makes project installation the default and an explicit scope skips the scope question.

Either way, `init` tells the agent to read `seams-adopt` from the same package, even if you skipped installation.
A project installation leaves out this setup skill.
A global installation keeps it for other projects.

### Without the CLI

Copy or link the [skill folders](https://github.com/gadenbuie/seams/tree/main/skills) for the shared foundation and your [chosen groups](skills.md) into your coding agent’s skills directory.
Keep the folders together so they can refer to one another.
Ask your agent to run `/seams-adopt` in the project.

## Review what your agent proposes

The agent reads your files and history before proposing changes.
It might find a closed pull request and ask why you turned it down.
It can’t tell from the code whether the idea was wrong for the project or just early.
You can skip a question.
Only the rules you accept go into [canon](decisions.md).

Before the agent moves or rewrites anything, check these choices:

- **Where should a fresh agent start?** `AGENTS.md` names the tracker, how to run checks, and where to look for decisions and design explanations.
  If you selected only one group, it also says how work passes to or from your existing process.
- **What can stay where it is?** Keep useful documentation in place.
  For new design files, the default is `docs/design/`.
  Use `.agents/design/` if your build uses `docs/` for something else.
  Make sure Git tracks the design files.
- **What should other people and agents see?** Commit canon and accepted proposals early.
  Plans can stay local when your tracker already holds the work.
  If you chose only the implementation workflow, commit the proposal and plan documents you kept.
  Leave scratch notes out of Git unless your project has a reason to share them.
  The agent records exclusions in `.gitignore` with your agreement.

The agent records the [locations you chose](decisions.md) in `.agents/seams.json` so the optional CLI can find them.
If you started with `init`, the agent also offers to add a line about the CLI to `AGENTS.md`.

For a new project, a short `AGENTS.md`, a few lines of vision, and a tracker are enough to start.
Let real decisions supply the principles and invariants.

## Check the result

Take the optional tour your agent offers or open a fresh session.
Ask where it would look to decide whether a feature fits, and where it would record work on that feature.
Check that it names your actual files and tracker.

If your agent can’t find a skill, run `npx @grrrck/seams skills check` in the project.
You may have started adoption without installing the skills.
You can [install them separately](skills.md) without repeating setup.

[Try it on a plan](../guide.md) or [see what another maintainer would need](handover.md).
