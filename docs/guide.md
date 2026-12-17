---
title: Try seams on a plan
description: Take something you want to do in your project and find out which decisions would survive a change of agent or a handover to a colleague.
---

# Try seams on a plan

Think of something you’ve wanted to do in your project.
Something you haven’t worked out yet.

Now imagine someone else will do the work tomorrow.
How much of today’s conversation will they need?

The prompts below use the real seams skills.
Each one has your agent run `npx @grrrck/seams skills get <skill>`, which prints the skill and its references without installing them.
The agent follows the same instructions a project set up with seams would use and shows you what they produce in the chat instead of saving them in your project.
The commands need Node.js 22.20 or later and npm.

The skills will likely work in your project as it is and give you a taste of the workflow.
You’ll get better results once the project has [adopted seams](guide/setup.md).

## Work out what you want

Ask your agent to work the idea into a proposal:

```text
Run `npx @grrrck/seams skills get seams-propose` and use that skill to
work out the idea I described. Show me the proposal here in the chat.
Don't save it.
```

A **proposal** gives you a place to decide what accepting an idea means.
It records the question, the options you explored, what you agreed, what you set aside, and what is still open.
The agent works at your level of detail: what users would see, what the system would promise, and what it would cost.
You can **accept**, **reject**, **defer**, or **withdraw** it.
A draft doesn’t authorize work.

## Find one decision worth keeping

Think of a question you answered along the way.
Would you give the same answer on a different feature?

> “Leave this file alone.
> I’m still working on it.”

That answer belongs on the work item.
Once you’re done editing the file, it may never matter again.

> “I’d rather finish an update by hand than risk losing someone’s edits.”

That’s a reason another contributor could use when deciding what an entirely different command should do.
If you want the project to follow it, keep it with the project’s design principles.

The person or team who decides what to build is the **operator**.
Here, that’s you.
An agent can notice a reason worth keeping and suggest how to write it down.
You decide whether it should guide other work.

[See where decisions live](guide/decisions.md). <a id="canon-memory-and-reality"></a>

## Before you say “okay, go!”

When you accept the proposal, ask your agent to plan the work:

```text
Run `npx @grrrck/seams skills get seams-plan` and use that skill on the
proposal. Show me the outline and the read-back here in the chat. Don't
create files or tracker items.
```

In seams, that answer is a **read-back**.
Look for a sentence you’d want to correct.
You can agree on “update the project files” and still have very different ideas about what should happen to a file you’ve edited.

If you have to read the plan line by line to find those decisions, the plan is doing two jobs.
You need to decide what’s worth doing.
The agent needs instructions for doing it.
Those readers need different amounts of detail.

[See how a proposal and a plan work together](guide/work.md). <a id="from-an-idea-to-reviewed-work"></a>

## Close the chat

Put the agreed scope, the limits, and how you’ll check the result in one issue or Markdown file.
Link to any project rules you used.
That’s your work item.

Start a fresh session in the project, or ask a colleague who wasn’t part of the discussion.
Give them the work item, not your conversation.

```text
Run `npx @grrrck/seams skills get seams-work` and use that skill on this
work item. Tell me what you can decide from the project alone and where
you found each answer. What would you still need to ask me before you
could start? Don't change anything.
```

Compare the two answers.
If the second reader missed a decision, check whether you wrote it down, whether they could find it, and whether they could tell you’d agreed to it.
Those are three different problems.

If the new reader finds a question you hadn’t thought of, that’s a good reason to have the conversation.
The point is to spend your time on that question instead of answering the first one again.

[Try the same exercise as a new maintainer of seams](guide/handover.md).

## Where seams fits in your workflow

<a id="the-boundary-between-documentation-and-implementation"></a>

The prompts let you try the skills once.
The **conventions** give each kind of decision a place to live in your project.
The **skills** are instructions that tell your coding agent when to look there, when to ask you, and what to update before it finishes the work.

For example, you can use `/seams-propose` to work through an idea, `/seams-plan` to get a read-back and work items, and `/seams-review` to check the result against what you agreed to.

Already have a process you like?
Your tracker is where the two can meet.
Use seams to prepare work for your usual implementation process, give the implementation skills work you’ve already planned, or use both.

- [Set up seams](guide/setup.md) in a new or existing project. <a id="adoption-modes"></a><a id="setting-up-seams-in-a-project"></a><a id="start-adoption-and-choose-whether-to-install-skills"></a>
- [Find a skill](guide/skills.md) for the work you want to do. <a id="the-skills"></a>
- [Maintain a project](guide/maintenance.md) and update installed skills. <a id="upgrading-a-project-to-a-new-release"></a>

[CLI reference](cli.md) · [Supporting ideas](supporting-ideas.md) · [Design documents](design/index.md) <a id="the-optional-command-line-tool"></a>
