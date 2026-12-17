---
title: From proposal to review
description: Follow an extension through a proposal, a plan, a question during implementation, and a review of the working software.
---

# From proposal to review

Suppose your chat app can export a conversation.
You’d like to let people add their own export formats without changing the app.
Your agent suggests an extension API.

There’s a smaller idea worth trying first.
Could one extension save just the final reply as plain text?
You could learn what an extension needs from the app before promising other developers an API you’ll have to support.

This example uses [all the skills](skills.md).
If you already have a planning or implementation process you like, [choose where it takes over](setup.md).

## Decide what to build

Ask your agent:

```text
/seams-propose Should we let extensions export chat replies?
```

A **proposal** is a decision you can review separately from the instructions for building it.
You and the agent consider alternatives, including keeping export in the app.
The proposal spells out the costs of the choice and what you’d leave for later.
Here’s the part you might agree to:

> **Try one extension inside the app.** Give it the final assistant reply as plain text, without the app’s formatting tags.
> Keep the existing conversation export.
>
> We’ll have two export paths to maintain while we try this.
> In return we can change the interface as we learn what an extension needs.
> We won’t publish the API or load third party code.

One more question deserves its own answer: should the project generally favor extensions over adding features to the core?
You can say yes to the experiment and leave that question open.

A draft doesn’t authorize work.
You can **accept** the proposal, **reject** it, **defer** it until later, or **withdraw** it if the question no longer matters.
When you accept, the agent applies any changes you approved to the project’s standing rules, called [canon](decisions.md), right away.
The rest of the decision applies to this work alone.

For a real example, look at [what accepting the seams CLI proposal selected](https://github.com/gadenbuie/seams/blob/main/.agents/proposals/0003-npm-cli.md#work-selected-by-acceptance).
The public commands needed a decision.
The choice of a test library could wait for the implementer.

## Check the plan without reading every task

Give `/seams-plan` the accepted proposal’s path.
The planner breaks the work into parts that a fresh agent can finish in one session.
It puts something you can use early in the sequence.

Before creating the work items, the planner shows you an outline of what depends on what, along with a **read-back**:

> First you’ll be able to save the final reply from a chat.
> Try it in a conversation where the assistant used a tool.
> The file should contain only the answer you saw, without formatting tags.
>
> I’ll keep the old export and leave the API private.
> If the extension needs earlier messages or tool results, I’ll stop and ask.

Correct the read-back if it’s off.
Once you confirm, the planner records it with the work in your tracker.
The plan can be as detailed as the implementers need.

### What one agent gets

Here’s an excerpt from a possible work item:

> **Scope:** Pass the final reply to the bundled text exporter as `turn.text`.
> Keep the code that strips formatting tags inside the app.
>
> **Check:** Run the exporter on a conversation with an earlier reply, a tool call, and a final reply containing known tags.
> Compare the saved file with the final reply stripped of those tags.
> Verify that the existing export still includes the whole conversation.
> Update the export help with both choices.

### Why separate the proposal from the plan?

A colleague once sent me a thoughtful plan they’d worked out with several models.
On line 96 of 497, a single checkbox said:

> `turn.text`: the last assistant message's text without known tags; test with a tool call

There’s a seam at the semicolon.
Everything before it tells extension authors what they can count on.
Everything after it tells an implementer how to check it.
I want a say in the API.
I’m happy to leave the test to the agent.

Line 424 raised a different question:

> Long-term goal: a simple core, with as much as possible built as extensions.

I could want one extension without wanting that to be the rule for the whole project.
That’s why [standing decisions live apart from individual plans](decisions.md).

## Choose where to spend your tokens

A strong model can help you reason through what an extension should be allowed to read.
Once you’ve settled that, how many more times do you want to pay a model to think it through?

The planner recommends a model tier for each task.
The routing agent matches those tiers to models your tools support.
For example:

- **Low:** Given sample conversations and the expected files, implement the text exporter and test that the files match.
- **Medium:** Find where the app handles a failed export and fit the new exporter into that path.
  The behavior is settled, but the agent has to work out how the existing code handles it.
- **High:** Review a plan for opening the API to other developers.
  Which parts of the conversation would each design expose?

The point of a more detailed task is to leave less for the next agent to infer.
If the planner can settle a question once for several tasks, a cheaper model may be enough for each one.
For a single obvious fix, writing a plan could cost more than doing the work.

Review is part of that cost too.
If the cheaper model’s changes keep coming back for fixes, the routing agent can move more work to a stronger model.
Even if you only use one model, the scope and checks still tell a fresh session what you meant.

## Let agents do the work

One agent can take a ready item with `seams-work`.
For several items, give `/seams-route` the parent item’s tracker reference.
The routing agent assigns independent work to agents in separate working copies, gets each change reviewed, and brings the changes together one at a time on an integration branch.
You decide when to merge the result.

Suppose you later decide to add several similar exporters.
Have one agent finish the first and get it reviewed before other agents copy the pattern.
Independent tasks can then run in parallel without repeating the first mistake across every format.

The tracker holds progress, decisions, open questions, and evidence for each item.
A new agent can resume from the tracker, repository files, and commits.
It doesn’t need a transcript or a message from the last agent.

### When the agent stops

Suppose a tool call fails and the assistant never writes a final reply.
Should the app save an empty file, show an error, or disable export?
Reusing the previous reply could save the wrong answer.

The agent checks the project’s rules first.
If they don’t settle it, the agent records the question on the work item and pauses the affected work.
You get the options, the consequences, and a recommendation.
You don’t get a question about where to put a private helper.

That distinction applies to any unresolved choice about product behavior, stored data, public or shared interfaces, safety, or what counts as done.
Known choices of that kind belong in the proposal or planning discussion before work starts.

If you choose to disable export, the answer goes on the item.
If you decide to export tool results too, that changes the scope.
Revisit the proposal and update the affected work after you agree on the change.
A reason that could guide other features may be worth [keeping as a principle](decisions.md#what-belongs-in-canon).

## Try the result

Run `/seams-review` with the proposal path or tracker reference.
The review compares the whole change with what you accepted, including the read-back.
It also checks whether the updated help and design explanations agree with the code and tests.
Reviewing each item separately can miss a gap between them.

Now open a conversation, ask a follow-up question, and save the reply.
Read the file on its own.
Can you tell what question it answers?

The file might contain exactly what you asked for and still be useless without the question.
That’s something to learn with one extension, while you can still change your mind about the API.

## When to skip the proposal

If the exporter includes a formatting tag you already agreed to remove, ask for the fix directly.
A direct request authorizes the change.
The agent still records it in the tracker, checks the result, and keeps the documentation accurate.
A single clear task doesn’t need a separate plan or a team of agents.

Use a proposal when you’re changing the project’s direction or rules, coordinating across several parts of the design, or still deciding what the change should mean.
If you already know what you want but need to split up the work, start with `/seams-plan`.
