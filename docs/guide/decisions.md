---
title: What a fresh agent reads
description: Decide where to keep rules, proposals, notes, and design explanations, and what to do when they disagree with the code.
---

# What a fresh agent reads

Six months after you [tried one extension](work.md), you ask a new agent to add PDF export.
It finds this sentence in an old plan:

> Long-term goal: a simple core, with as much as possible built as extensions.

You might have agreed to that goal, or just to trying one extension.
The agent can search the whole repository and still not know which.
Where would *you* look for the answer?

<a id="canon-memory-and-reality"></a>

## Canon, memory, and reality

The answer depends on the question.

**Should we prefer extensions?** Look in **canon**, the project’s vision, principles, and invariants.
If you accepted the preference as a principle, the agent can apply it to PDF export without asking you again.
Only you can accept a change to canon.

**What did we agree to build last time?** Look in **memory**.
The accepted proposal and work items say what the experiment covered.
The plan explains how the agent intended to do it.
Finding a goal in that plan doesn’t make it a rule for PDF export.

**Can an extension produce a PDF today?** Check **reality**.
Read the code, run the tests, and try it.
A design overview can point the agent to the right interface.
Even a very good overview can’t prove what the interface does.

The weight a source carries for a particular question is its **authority**.
Permission to act is a separate question.
Only an accepted proposal or your direct request authorizes work, and neither can override canon.

<a id="what-belongs-in-canon"></a>

## What belongs in canon

Keep the reasons you’d want an agent to apply to a *different* feature.
The same project might say three different things about extensions:

- **Vision:** “People can adapt their exports without maintaining a copy of the app.” This describes who the project helps and how you’ll judge new ideas.
- **Principle:** “Prefer an extension even when adding a format directly to the app would take less code.” A principle says which of two good things you’d usually choose and what you’re willing to give up.
- **Invariant:** “Extensions never receive messages from other conversations.” You’d reject any change that broke this rule, even if it made an important feature possible.

An invariant wins over a principle.
Agents can suggest a rule when you explain a decision.
If the reason only applies once, leave it on the work item.

<a id="a-rule-can-be-ahead-of-the-code"></a>

### A rule can be ahead of the code

Acceptance changes intent.
Implementation changes reality.
If you approve a new invariant in a proposal, the agent records it in canon at acceptance, even if the code doesn’t meet it yet.
Mark it **Planned** so everyone knows the gap is deliberate.
New work must follow it immediately.

How much support a statement has in the implementation is its **grounding**.
A rule can be planned, applied in code, or enforced by a test or a lint check.
A passing test adds evidence without changing who gets to set the rule.

## Where the records live

Keep your existing locations if they work.
Otherwise a project might start here:

```text
AGENTS.md                  Where to look, how to test, which tracker to use
docs/design/
  index.md                 When to read each document
  vision.md                What the project is for
  principles.md            Which tradeoffs you prefer
  invariants.md            What must hold
  overviews/               How the system fits together today
    index.md               Which overview covers what
.agents/
  proposals/               Decisions under discussion and their outcomes
  plans/                   Plans, if you keep them outside the tracker
  seams.json               Where the CLI should look for documents
_dev/notes/                Local experiments and research
```

Your user documentation stays where your users read it.
Keep the status of each piece of work in just one place, your tracker.
That can be GitHub issues, kata, Markdown files, or another tracker agents can read and write.

### What to keep after the work lands

The proposal explains why you chose a direction.
The work item holds the checks and results.
What should a maintainer read to understand how extensions work *now*?

When the answer is hard to reconstruct, keep a **design overview**.
It can say exactly what extensions receive, how errors propagate, and where to check the code and tests.
It can even say “must” without becoming a rule you accepted for all future designs.
A change to the contract still needs authorization.

Agents update affected overviews and user documentation with the code.
You can also ask for `/seams-overview` followed by a subject or a path.
See [how seams organizes its own overviews](../design/overviews/index.md).

Local notes are different.
They’re a place for experiments, including ones you discard.
If you act on an experiment, put the relevant finding in the proposal or work item so nobody needs your private notes to continue.

## Three kinds of seams

The same file can be useful to one reader and misleading to another.
The boundaries help you decide what to pass along.

- **Authority:** A goal in an old plan can inform a discussion.
  It can’t settle one the way an accepted principle can.
- **Work:** The decision to try plain text export doesn’t authorize a PDF exporter.
- **Context:** A reviewer needs the agreed scope, the rules, and the change.
  Leaving out the implementer’s scratch notes lets the reviewer form an independent opinion.

When the records and the software disagree without an agreed reason, seams calls it **drift**.
Run `/seams-review` without an argument to look for drift in the records since the last review.
For a specific change, give it a branch, a range, or a work item.

[Set up these conventions in your project](setup.md) or [browse the records with the CLI](maintenance.md).
