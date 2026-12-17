---
title: From proposal to review
description: Separate the decisions in a plan from the instructions, decide when agents should ask for help, and use what you learn on the next change.
headingIds: github
---

# From proposal to review

By the time you finish a long planning session, you may know exactly what you want.
The plan is full of decisions you made along the way.
Some will guide the project for years.
Others won’t matter once the work is done.

If another agent starts a related feature tomorrow, how will it know which is which?

## Why separate the proposal from the plan?

A colleague asked the author of seams to review a plan they’d worked out with several models.
Here are two excerpts, with the project details left out.
On line 96 of 497, a single checkbox said:

> `turn.text`: the last assistant message's text without known tags; test with a tool call

A seam is a boundary where you decide what carries over.
Here there’s one at the semicolon.
The first half defines what extension authors can count on.
That decision has to survive the end of this task.
The second half tells an implementer how to check it.

Line 424 raised a different question:

> Long-term goal: a simple core, with as much as possible built as extensions.

You could want one extension without wanting that to be the rule for the whole project.
If you say “looks good,” what have you agreed to?

A **proposal** gives you a place to decide what accepting an idea means.
A **plan** gives agents the detail they need to carry it out.
A long plan is fine when you don’t have to search it for the decisions that need you.

Each step below is marked with the [group](skills.md) its skills come from: shared foundation, documentation and planning, or implementation workflow.
The first two groups are the core of seams.
The implementation workflow is a suggestion that works well, and you’re welcome to replace it with your own preferred workflow.

## Decide what to build <span class="skill-group" data-group="Documentation and planning"></span>

Here’s a simplified example based on [the real seams updater](handover.md).
Imagine you maintain a tool that installs files in other people’s projects.
Some people edit those files.
You want to offer an easy way to update them when you release a new version.

```text
/seams-propose How should updates handle files people have edited?
```

You and the agent compare options.
Should an update bring every file up to date, leave edited files alone, or try to merge the changes?
The proposal records what each choice would cost.
Here’s the part you might agree to:

> Replace files we installed if we can tell they haven’t changed.
> Keep edited files and list them so people can finish the update by hand.
> We won’t try to merge changes for them.

You can **accept**, **reject**, **defer**, or **withdraw** the proposal.
A draft doesn’t authorize work.
If you accept a principle that should guide other commands too, the agent records it in [canon](decisions.md) at acceptance.
An agent planning another command can use that principle before anyone writes the updater.

## Check the plan without reading every task <span class="skill-group" data-group="Documentation and planning"></span>

Give `/seams-plan` the accepted proposal’s path.
The planner shows you how it will split the work, which parts depend on each other, and what you can try first.
It also gives you a **read-back**:

> First you’ll be able to preview which files would change.
> Then you can apply the update.
> I’ll leave edited files alone and report them.
> If we can’t tell who wrote a file, I’ll ask before going further with that case.

Maybe you thought the command would show a comparison of each file, not just a list of names.
This is a good time to say so.
The planner creates the work items after you confirm the outline and read-back.

### What one agent gets

The tracker holds enough detail for a fresh agent to start without the conversation.
For example, one item might include:

> **Scope:** Add a check that the updater preserves local edits.
> Use the existing update command.
> Don’t change its public options.
>
> **Verify:** Install two files from an older release.
> Edit the first and run the update.
> Check that the first is unchanged and listed as skipped, and that the second matches the new release.

A proposal that stops at “preserve local edits” may be enough for you to judge the direction.
An implementer also needs to know what to compare and a reviewer needs a way to tell whether it worked.

## Let agents do the work <span class="skill-group" data-group="Implementation workflow"></span>

One agent can take a ready item with `seams-work`.
For several items, give `/seams-route` the parent item’s tracker reference.
The routing agent assigns independent work to agents in separate working copies, gets each change reviewed, and brings the changes together one at a time on an integration branch.
You decide when to merge the result.

If you already have a way to implement and review changes, [keep your implementation process](setup.md).
Your agent writes ready items to your tracker, and your usual process takes it from there.

Questions, answers, and evidence stay with each item.
If someone else takes over halfway through, they can use the tracker, repository files, and commits to continue.

### When the agent stops <span class="skill-group" data-group="Shared foundation"></span>

Suppose the agent finds files from before the installer kept track of what it wrote.
You might get a question like this:

> Should the fallback for a missing content hash compare against the current template or return an unknown state?

To answer, you have to work out what either choice would do to someone’s files.
The agent already has the code in front of it.
It can do that work for you:

> We can’t tell whether people edited some files from older versions.
> I suggest we leave those files alone and list them.
> Some people will have to finish the update by hand, but we won’t risk overwriting their work.
> Is that the tradeoff you want?

The [`seams-orient` skill](skills.md) tells the agent to bring the question to you this way.
It starts from what people who use the software see, and ties the choice to the project’s vision and intent, so you weigh in on the decision rather than on implementation details you would have to reconstruct first.

Better still, if your project already has a rule that settles the question, the agent can apply it.
When the rules don’t answer a consequential question, the agent records it on the work item and stops the part of the work that depends on the answer.
It can continue independent work.

The boundary is what the choice changes: product behavior, stored data, a shared interface, safety, or what counts as done.
A local choice that’s easy to undo, like where to put a private helper, stays with the implementer.
If the answer changes the agreed scope, revisit the proposal and update the affected work.

## Try the result <span class="skill-group" data-group="Shared foundation"></span>

Run `/seams-review` with the proposal path or tracker reference.
Reviewing each item separately can miss a gap between them.
The agent checks the whole change against the proposal and read-back, and checks the documentation against the code and tests.

Now try the update on a disposable project where you’ve edited a file.
The test can show that the updater left your work intact.
Can you tell from the report what you have to do next?

That’s something you can learn from the first usable version.
You may decide the report needs a change, the instructions need an example, or the tradeoff itself needs another look.

## What carries over

Suppose the reason you accepted extra manual work was that people should feel safe running a command without first checking which files it might change.
An agent can suggest keeping that reason as a principle.
You decide.

The next person adding a cleanup command has a different problem, but they can use the same judgment.
They don’t even have to know there was an update plan.

[See how that decision actually works in seams](handover.md).

## Choose where to spend your tokens

A strong model can help you think through a difficult design choice.
Once you’ve settled it, how many more times do you want to pay a model to reason it out?

The planner recommends a model tier for each task.
The routing agent matches those tiers to models your tools support.

- **Low:** Add the specific test described in the work item above.
- **Medium:** Fit a new check into an unfamiliar update path, following behavior you’ve already agreed on.
- **High:** Review the design for cases where an update could lose someone’s work.

A clear task can make a faster, cheaper model a good fit.
Review is part of the cost.
If changes keep coming back for fixes, the routing agent can move more work to a stronger model.
Even with a single model, a fresh session benefits from a clear scope and checks.

For several similar changes, get the first one working and reviewed before other agents copy the pattern.
Independent work can then proceed in parallel with a tested example to follow.

## When to skip the proposal <span class="skill-group" data-group="Documentation and planning"></span>

If the updater reports the wrong file name, ask for the fix directly.
A direct request authorizes the change.
The agent still records the work, checks the result, and keeps the documentation accurate.
A single clear task doesn’t need a separate plan or a team of agents.

Use a proposal when the work changes project rules, crosses several areas of the design, or leaves you unsure what to build.
If you know what you want but need to split up the work, start with `/seams-plan`.
If you already have a way to do that, [keep your planning process](setup.md).
