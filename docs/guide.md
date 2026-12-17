---
title: Try seams on one feature
description: Start with a plan you already have. Try a read-back, then choose how much of seams to use with your coding agent.
---

# Try seams on one feature

Pick a feature where you care about the outcome but would happily leave most of the code to an agent.
Find the plan you’d normally review, whether it’s a file, an issue, or the last message in a chat.
You don’t need to install anything for this experiment.

## Ask for a read-back

Give your coding agent the plan and this prompt:

```text
Separate the decisions I need to make from the implementation plan.
Tell me what I’ll be able to try first, what you’ll leave alone,
and when you’ll stop and ask. Don’t start work yet.
```

Look for a sentence you’d want to correct.
For instance, compare these two answers to a request for extensions:

> I’ll implement extension support and add tests.

> You’ll be able to try one extension that ships with the app.
> I won’t make it possible to install someone else’s extension.

The second answer starts a useful **read-back**.
If the whole reason you wanted extensions was to install one a friend wrote, you’ve caught a difference that could change the whole plan.

## Give the next session a fair chance

Save the agreed scope and how you’ll check it in one work item.
Open a fresh session and ask what the item authorizes.
If the answer depends on what you said in the first chat, that’s the part still missing from the record.

The prompt gets you one read-back.
The seams skills give agents instructions for doing this across a project, including how to handle a decision you didn’t see coming.
In seams, the person who has the final say on what to build is the **operator**.
That’s you.

## Where seams fits in your workflow

<a id="the-boundary-between-documentation-and-implementation"></a>

Your tracker is where planning meets implementation.
You can use seams to get work ready for your own implementation process, or bring your own ready issues and use seams to carry them out.
You can also use both halves.

- [Follow one extension from proposal to review](guide/work.md). See the decision you’d make, the work item an agent gets, and what to try before you expand the API. <a id="from-an-idea-to-reviewed-work"></a>
- [See what a fresh agent reads](guide/decisions.md). Find out which records to trust when an old plan, an accepted rule, and a passing test disagree. <a id="canon-memory-and-reality"></a>
- [Choose a setup](guide/setup.md) for a new or existing project, with or without the command line tool. <a id="adoption-modes"></a><a id="setting-up-seams-in-a-project"></a><a id="start-adoption-and-choose-whether-to-install-skills"></a>
- [Find a skill](guide/skills.md) by what you want to do and see which ones your agent loads on its own. <a id="the-skills"></a>
- [Update a project](guide/maintenance.md) and check which installed skills you’ve edited before replacing them. <a id="upgrading-a-project-to-a-new-release"></a>

[CLI reference](cli.md) · [Supporting ideas](supporting-ideas.md) · [Design documents](design/index.md) <a id="the-optional-command-line-tool"></a>
