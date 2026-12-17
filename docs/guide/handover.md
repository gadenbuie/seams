---
title: Take over a project
description: See how a maintainer can answer a new question from a real seams proposal, principle, implementation, and test. Try the same check on your own project.
---

# Take over a project

Suppose you’ve just taken over maintenance of the seams command line tool.
Someone reports a bug:

> I ran `seams skills update`. It updated most of my skills, but it left an old copy alone.
> Why didn’t it replace that one too?

The person who wrote the updater is on vacation.
You have the repository, the issue, and your usual coding agent.
Can you decide whether this is a bug?

The report is fictional.
The project records, code, and tests below are real.

## Start with what you can check

Ask for the entry for that copy in `seams skills check`.
Suppose it says `unmanaged`.
The [guide to installed skills](maintenance.md) says that means seams can’t identify the copy.
It might be perfectly good code from a version installed between releases.

In the [CLI design overview](../design/overviews/npm-cli.md), look for “The scan” and “Update”.
They explain how the tool compares a copy with the package and its release history, and point you to the files that do the work.

You can check the explanation yourself:

- [The scan](https://github.com/gadenbuie/seams/blob/main/cli/src/skills/scan.ts) distinguishes an older copy it recognizes from one whose origin it can’t establish.
- [The updater](https://github.com/gadenbuie/seams/blob/main/cli/src/skills/check.ts) lists `unmanaged` copies under `kept`.
- [The test](https://github.com/gadenbuie/seams/blob/main/cli/test/skills-check.test.ts) named “leaves modified and unmanaged copies byte for byte and lists them under kept” compares the contents before and after the update.

Now you know the behavior is deliberate enough to have a test.
You still need to know whether the project wants to keep it.

## Find the reason

[The upgrade proposal](https://github.com/gadenbuie/seams/blob/main/.agents/proposals/0016-seams-upgrade.md) records the decision.
If seams can’t show that the copy is unchanged, replacing it might erase someone’s work.

The reason has a life beyond that proposal.
You’ll find it in [the project’s principles](../design/principles.md) under “Prefer safe to run over self-cleaning”.
The project accepts that people may have to clean up leftover files by hand so they can run a command without first checking everything it might change.

That’s enough to answer the report:

> The updater left the copy alone because it couldn’t tell whether you’d edited it.
> Replacing it would risk losing your work.
> Compare it with the packaged version before deciding what to keep.

## Use the reason on a new question

A different contributor proposes a command that resets a project to the default setup.
Should it quietly remove files that look obsolete?

There’s no need to find the author of the updater or feed the upgrade discussion to another model.
The same principle tells you what to propose: show which files would go away and ask before removing anything that might be someone’s work.

That principle doesn’t authorize building a reset command.
It gives the next contributor a starting point for a design decision nobody had to anticipate when writing the updater.

## What would your team inherit?

The context needed to continue building a piece of software should belong to the project, not to the people or agents who built it.
You can change the author, the model, or the whole team without having to reconstruct the conversation that gave the software its shape.

> Every time you work on your software, you should be making it easier for someone else to work on it.

Pick a part of your own system that would be difficult to take over.
Ask a teammate and their agent to trace one promise a user depends on.
For example, what happens to work in progress when a request times out?

| What the new owner needs                | Where they might find it                                           |
| :-------------------------------------- | :----------------------------------------------------------------- |
| Who depends on the promise, and why?    | The project vision, a proposal, or a user report.                  |
| Which tradeoffs can they reconsider?    | Principles, invariants, and the reasons behind them.               |
| How does the system keep the promise?   | A design overview with references to code.                         |
| How can they tell if they’ve broken it? | A test, a reproducible check, or evidence from the running system. |
| What’s still unresolved?                | The active work item, including any decision that needs an answer. |

If you’re the only person who can answer one of those questions, you’ve found a useful place to start.
Repair the record your teammate actually looked for.
The team taking over still owns the quality of the result.
They can now make an informed choice about what to preserve and what to change.

[Set up seams in an existing project](setup.md) or [check the records for drift](decisions.md).
