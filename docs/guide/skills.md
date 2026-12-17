---
title: Skills
description: Find the skill for a task, see who invokes it, and install a group or an individual skill.
---

# Skills

A skill is a set of instructions your coding agent loads when you need it.
No seams service runs in the background.
If your agent supports slash commands, you can type `/seams-propose` followed by your idea.
Otherwise ask the agent to use the skill by name.

In the tables, **you** means you ask for the skill, **agent** means the agent loads it when the situation calls for it, and **either** means both of you can invoke it.

## Shared foundation

Every [setup option](setup.md) includes these skills.

| Skill              | Who    | When to use it                                                                          |
| :----------------- | :----- | :-------------------------------------------------------------------------------------- |
| `seams-adopt`      | You    | Set up a project or bring existing documentation and work into seams.                   |
| `seams-quickstart` | Either | Get oriented in a project and find the documents a change affects.                      |
| `seams-orient`     | Agent  | Explain a decision, ask a question, or report what you can try.                         |
| `seams-review`     | Either | Check a change against what you accepted or check project records against the software. |

## Documentation and planning

Add this group with `--docs`.
The planner uses the tracker instructions in `AGENTS.md` when the workflow skills aren’t installed.

| Skill            | Who | When to use it                                                              |
| :--------------- | :-- | :-------------------------------------------------------------------------- |
| `seams-propose`  | You | Explore an idea, weigh alternatives, or decide on an existing proposal.     |
| `seams-plan`     | You | Turn an accepted proposal, tracker item, or direct request into work items. |
| `seams-overview` | You | Create or refresh a design overview for a subject or file you name.         |

## Implementation workflow

Add this group with `--workflow`.
You can start with one ready item without running a team of agents.

| Skill         | Who   | When to use it                                                               |
| :------------ | :---- | :--------------------------------------------------------------------------- |
| `seams-work`  | Agent | Start, resume, or finish one item, including documentation and checks.       |
| `seams-route` | You   | Give agents a set of planned items to implement, review, and bring together. |
| `seams-track` | Agent | Read or update work in the project’s chosen tracker.                         |

## Install skills without changing your workflow

Run `npx @grrrck/seams skills list` to see the bundled skills, their groups, and who invokes them.
Use `seams install` to install both groups, or select one:

```sh
npx @grrrck/seams install --docs
```

You can also add individual skills to a group or choose just the ones you want.
For example, if you already plan your own work but want agents to write design overviews on request:

```sh
npx @grrrck/seams skills install --workflow --skill seams-overview
```

Repeat `--skill` to select more than one.
The CLI accepts names with or without the `seams-` prefix.
Installing a selection doesn’t remove previously installed skills.

The installer uses the [skills library](https://github.com/vercel-labs/skills) to detect coding agents.
Use `--agent <id>` to choose a specific one, or `--dry-run` to preview the installation.
Unlike `init`, a group install with `seams install` includes `seams-adopt` even at project scope.
Use [setup](setup.md) when you’re ready to agree on project conventions, or [check installed copies](maintenance.md) to see which agents can use them.
