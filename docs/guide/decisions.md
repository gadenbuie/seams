---
title: What the project remembers
description: Learn what existing project records can tell you, what governs new work, and how to keep a decision useful after the original conversation ends.
---

# What the project remembers

If you’ve ever run `git blame` to find a commit and then followed a link to the issue that explains it, you’ve used parts of your project’s memory.

The code tells you what someone did.
Git tells you when it changed.
The discussion tells you they considered the change you’re about to make and had a good reason to turn it down.
Does that reason still apply?

seams builds on the records you already use in your projects, and adds just a couple more files to keep track of the project’s vision.
A new contributor and a new agent ought to be able to find the same answer, even when neither has access to the original chat.

## What each record can tell you

| If you want to know…                     | Start with…                                                                                     |
| :--------------------------------------- | :---------------------------------------------------------------------------------------------- |
| What’s this project for?                 | The vision and the criteria for judging whether a feature fits.                                 |
| What would we do in a similar situation? | A principle that explains a tradeoff or an invariant that sets a limit.                         |
| What did we agree to build?              | An accepted proposal or a direct request recorded on a work item.                               |
| What’s left to do?                       | The tracker, including open questions, progress, and checks.                                    |
| Why did this change?                     | Git history and the issue or proposal behind the change.                                        |
| How does it work now?                    | User documentation and design overviews, checked against code, tests, and the running software. |

<a id="canon-memory-and-reality"></a>

## Canon, memory, and reality

In everyday language, all of these records help the project remember.
When you need to settle a disagreement, seams makes a finer distinction.

Suppose an old plan says to replace all installed files during an update.
A design principle says to preserve local edits.
A user reports that their changes disappeared.
Which source should the agent believe?

**What should happen?** The principle tells you what the project values.
Your accepted vision, principles, and invariants make up **canon**.
Only the operator, the person or team deciding what to build, can accept changes to it.

**What work did we authorize?** The plan is **memory**, along with proposals, work items, documentation, and notes.
Look for the accepted proposal or direct request behind the plan.
Only those can authorize work, and neither overrides canon.
The plan alone doesn’t give an agent permission to replace edited files.

**What happened to this user?** Check **reality**.
Try to reproduce the problem with their version, inspect the code, and run the tests.
A principle says what you intended.
It can’t tell you whether the updater kept that promise.

The weight a source carries for a particular question is its **authority**.
You can accept the user’s report, find that the plan is out of date, and keep the principle.
There’s no single ranking that answers all three questions.

<a id="what-belongs-in-canon"></a>

## What belongs in canon

> Every time you plan a change or settle a decision about your project, you’re also teaching it something about how you want it to be built.

Start with the reason you gave for a decision.
If it could help with a different decision tomorrow, consider keeping it.

- **Vision** describes who the project is for and what they should be able to do. “People can update their tools without learning how the installer works.”
- **A principle** takes a side when two good things compete. “Prefer leaving an extra file behind to risking the loss of someone’s edits.” Another project might reasonably favor an exact copy of the latest release.
- **An invariant** states a rule you’d reject a change for breaking. “An unattended update never overwrites a file the user has edited.”

These are examples of different commitments.
An invariant wins over a principle.
A one-time exception like “skip this file until I finish editing it” belongs on the work item.

An agent can suggest a principle when you explain your choice.
If you disagree, or think of your choice as a one-time decision, it stays out of canon.
The number of times a suggestion turns up in a chat or plan makes no difference.

<a id="a-rule-can-be-ahead-of-the-code"></a>

### A rule can be ahead of the code

You can settle a decision about the vision, a principle, or an invariant while you’re planning a change.
Once you accept it, it applies to all future work at once, including work you already planned and work in flight.
It may also contradict code the project already has.
The decision stands and new work follows it, so the code is what changes.

Suppose you accept a new invariant and discover that the updater breaks it.
The agent applies the approved change to canon at acceptance and marks the invariant **Planned**.
New work must follow it immediately.

How much support a statement has in the implementation is its **grounding**.
A rule can be planned, applied in code, or enforced by a test or a lint check.
Acceptance changes intent.
Implementation changes reality.

<a id="where-the-records-live"></a>

## Where the records live

Keep useful locations you already have.
The conventions tell agents how to treat what they find there.
If you’re starting from scratch, here’s one layout:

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

A proposal can explain why you chose a design years ago.
A maintainer needs to know what survived the intervening changes.

When that’s hard to reconstruct, keep a **design overview**.
It can describe a contract between components in detail, including what each must do when something fails.
It points to the code and tests you can use to check its claims.
The word “must” in an overview doesn’t give it authority to change the contract.

Agents update affected overviews and user documentation with the code.
You can also ask for `/seams-overview` followed by a subject or a path.
See [how seams organizes its own overviews](../design/overviews/index.md).

Local notes hold experiments and background, including ideas you discard.
If you act on a finding, put the relevant part in the proposal or work item so nobody needs your private notes to continue.

## Three kinds of seams

A seam is a boundary where you need to decide what carries over.

- **Authority:** A goal in an old plan can inform a discussion.
  It can’t settle one the way an accepted principle can.
- **Work:** Agreeing to update installed files doesn’t authorize changing how the installer handles new projects.
- **Context:** A reviewer needs the agreed scope, the rules, and the change.
  Leaving out the implementer’s scratch notes lets the reviewer form an independent opinion.

When the records and the software disagree without an agreed reason, seams calls it **drift**.
Run `/seams-review` without an argument to look for drift in the records since the last review.
For a specific change, give it a branch, a range, or a work item.

[Take over a real part of seams](handover.md) or [browse project records with the CLI](maintenance.md).
