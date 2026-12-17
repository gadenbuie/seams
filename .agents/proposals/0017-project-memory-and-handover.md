---
title: What the project remembers
description: Read when deciding whether the purpose of seams should explicitly include passing judgment to future contributors and agents.
status: draft
created: 2026-12-17
source: Operator discussion about introducing seams to colleagues
---

# Proposal: What the project remembers

- **Related:** [Documentation as part of project memory](0002-documentation-as-memory.md), [Eliciting canon](0012-eliciting-canon.md), [Vision](../../docs/design/vision.md), [Keep looking for chances to learn](../../docs/design/principles.md#keep-looking-for-chances-to-learn)

## Summary

The context needed to continue building a piece of software should belong to the project, not to the people or agents who built it.
Should the vision of seams name that outcome explicitly?
Today it describes agreement between an operator and an agent and the work that follows.
The same project may outlast both of them.

## Motivation

You spend an hour planning a feature with a coding agent.
By the time you say “okay, go!” the plan contains your reasons for building the feature, decisions about what it will do, and instructions for changing the code.
How carefully do you have to read it to know what you just agreed to?

During implementation an agent asks you a question you thought you’d settled.
You have to understand several implementation details just to recognize the question.
Meanwhile the agent makes a different decision that you would have wanted to discuss.
With several plans in flight you may be the only person who knows which decisions they share.

A team taking over the project faces much the same problem.
They inherit responsibility for security, performance, scale, and reliability.
They need to know what promises to preserve, why a tradeoff made sense, and how to tell whether a change breaks it.
Those are expensive things to reconstruct when the authors have moved on.
With coding agents, a handover like this happens every time a fresh session starts.

## Agreed

The operator endorsed the following ideas as the explanation of seams.

### Your project already remembers

Code and tests show what exists and what gets checked.
Git history records changes, issues carry the work, and documentation explains what the system does and how to use it.
People already consult these sources.
Keep useful records where they are and give agents instructions for finding, interpreting, and maintaining them.

“Your project remembers” describes the experience of working on a project over time.
It does not collapse the distinctions in [the information model](../../docs/design/invariants.md).
Canon records accepted intent, memory includes working records and maintained explanations, and reality is established by code, tests, and runtime evidence.
Each answers a different question.

### The project should learn from working with you

> Every time you plan a change or settle a decision about your project, you’re also teaching it something about how you want it to be built.

A plan can record your choice without recording the judgment that would let someone make the next choice.
A reason that applies to other work may be worth keeping as a principle.
Agents can suggest one. Only the operator can accept it.
A choice that applies once stays with the work.
The aim is to preserve useful judgment, not to write a rule after every change.

In the other direction, agents bring back the consequences of an unresolved choice in terms the operator can judge.
An unfamiliar implementation detail may reveal an important product decision.
Fewer avoidable interruptions leave room for those questions and for learning by using the software.

### Someone else should be able to carry on

> Every time you work on your software, you should be making it easier for someone else to work on it.

The next contributor might be an agent in five minutes, a colleague tomorrow, or another team next year.
They should be able to understand why the software took this shape, challenge the assumptions, and change direction deliberately.
The new team still owns the quality of the software.
Preparing for a handover is part of ordinary development, not a documentation project just before the authors leave.

### Why the name fits

seams is about decoupling the continued development of software from the particular people, agents, models, and conversations that produced it.
There are boundaries between what the project promises and what the code does, between a feature decision and a standing preference, and between design and implementation.
At each seam, what needs to pass to the next reader, and what authority does it carry?

### What follows

- People can contribute without depending as heavily on the original authors.
- Agents can work without depending on the original conversation.
- Operators can delegate without continuously repeating themselves.
- Less expensive models can carry out increasingly well specified work.
- Reviewers can judge changes against the intentions of the project.
- Teams can transfer ownership without losing as much of the knowledge acquired while building the software.

Cost and repeatability follow from how the work is organized.
It can be worth spending more time with a strong model on a hard design question if other agents can use the answer across many tasks.
A small task may cost less to do directly.
Writing, checking, and maintaining records also cost time and tokens.

## What exists today

[Proposal 0002](0002-documentation-as-memory.md) already made documentation part of the work.
[seams-orient](../../skills/seams-orient/SKILL.md) asks agents to notice reasons worth keeping.
[seams-plan](../../skills/seams-plan/SKILL.md) separates the operator’s read-back from instructions for implementers.
[seams-work](../../skills/seams-work/SKILL.md) makes questions and evidence available on the work item.
[seams-review](../../skills/seams-review/SKILL.md) checks both intent and records.
These are instructions to agents, not evidence of a particular saving or a guarantee that a future contributor will understand every choice.

## Set aside

- **A separate memory system.** The people taking over need to inspect and change the same records agents use. A private store for a particular agent makes that harder.
- **A log of every decision.** Replaying past answers leaves the next contributor to work out which reasons still apply.
- **Cost as the purpose.** Lower cost is welcome. Preserving judgment across changes in people and tools matters even to a team that uses just one model.

## Open questions

The remaining choice is whether to make this purpose explicit in canon or leave it as an explanation of the existing vision.
No new invariant is proposed.

## Changes on acceptance

### Canon

Append this paragraph to **Purpose** in [vision.md](../../docs/design/vision.md) at acceptance:

> The context needed to continue building a piece of software should belong to the project, not to the people or agents who built it.
> Each change should make it easier for the next contributor to understand what the project is for, which decisions still apply, and how to check their work without recovering the original conversation.

### Work selected

Only the addition to the vision above.
It would guide future choices about the conventions and skills immediately.
It requires no new storage, skill, CLI command, or mandatory document.

The operator separately requested that the [homepage](../../README.md) and [guide](../../docs/guide.md) explain the existing practice in these terms.
That request stands independently of the proposed wording.
The existing [brand overview](../../docs/design/overviews/brand.md) covers the site. No new overview is needed.
