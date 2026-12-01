---
title: Markdown CLI output
description: The topic it would change, plain-text output of the seams CLI commands
status: accepted
created: 2026-12-01
source: Operator request in session, 2026-12-01
---

# Proposal: Markdown CLI output

Accepted on 2026-12-01.
Amended on 2026-12-01: the amendment at the end of this proposal changes how `find` quotes excerpts.
The canon change is applied when the proposal's work lands, not at acceptance.

- **Related:** [0003-npm-cli.md](0003-npm-cli.md) (the CLI and its output today), the principle *Keep tools focused on information* in `docs/design/principles.md`

## Summary

The seams CLI's plain-text output becomes Markdown, wherever reasonable.
Output is also token efficient: information repeated in every row of a listing moves to a place that describes all items at once, lists stay at most two levels deep, and tables appear only for truly rectangular data.
JSON output keeps its stable contract and does not change.

## Motivation

Today every command has two output forms: `--json` for stable machine output, and plain text for people and agents.
The plain text is not Markdown.
It uses ad hoc conventions: fields joined with `·` on one line, indentation for grouping, and prose sentences for notices.

Verified from the code:

- `list` prints one line per document: ` <path> · <bytes>B · <authority> · <title>` under a type heading (`cli/src/commands/list.ts`).
- `find` prints `<path>:<line> · <authority> · <heading>` with an indented excerpt line under each result (`cli/src/commands/find.ts`).
- `impact` and `reconcile` print group labels, then indented `path · authority · status` entries, with reference lines nested a further level (`cli/src/commands/impact.ts`, `cli/src/commands/reconcile.ts`).
- `read` prints a summary line and outline lines like ` <start>-<end> · <bytes> bytes · #### Title` (`cli/src/commands/read.ts`).
- `check` and `doctor` print indented `[severity] id: message` lines; `skills` prints `·`-joined lines and arrow lines (`cli/src/commands/check.ts`, `cli/src/commands/doctor.ts`, `cli/src/commands/skills.ts`).

The audience for plain text includes agents reading CLI output as part of navigation.
Markdown is what agents and people read everywhere else in a seams project, so one formatting convention covers project documents and command output.
The `·` separator and indentation carry no meaning a reader can rely on; Markdown structure does.
Repeating the same field on every row, e.g., the same authority label on ten consecutive `find` results, spends tokens and attention without adding information.

## Agreed

- Plain-text CLI output is generally formatted as Markdown, wherever reasonable.
- Output is token efficient: when a piece of information is repeated in every row and it makes sense structurally, it moves to a place that clearly describes all items, so it is stated once.
- Bulleted lists are preferred, with at most two levels.
- Tables are used only for truly rectangular data, where every row has the same columns.
- The conversion covers all commands.
  The planner sizes the work into smaller groups of commands, e.g., read commands and reporting commands, so each unit fits one session.
- The rules become a new principle in `docs/design/principles.md`, so they also guide future tools and other projects that use seams.
- Hoisting is allowed at either level: a value may be stated once for a whole listing, or once at a group heading when it is constant within the group, whichever reads clearest.
- What stays plain: single-line results, e.g., `new` printing the path it created, warnings on stderr, and text meant to be copied verbatim.
  The JSON envelope is unchanged.

## Open questions

None that block planning.
Choices about exact Markdown shapes for each command, e.g., which fields a `find` result keeps on its row, are local and easy to reverse, so they belong to the implementer within the rules above.

## Changes on acceptance

### Canon

Add this principle to `docs/design/principles.md`:

> ## Format plain-text output as Markdown
>
> Plain text that a tool prints for people and agents to read is Markdown, wherever reasonable.
> Single-line results, warnings, and text meant to be copied verbatim can stay plain.
> Markdown structure, such as headings, lists, and tables, states the shape of the output instead of leaving it to indentation or separators.
> State a value once where it clearly describes every item that shares it, rather than repeating it on each row.
> Prefer bulleted lists with at most two levels.
> Use a table only when the data is truly rectangular, so that every row has the same columns.
>
> Stable machine output, such as a JSON format, keeps its own contract and does not follow this principle.

### Work selected

Accepting this proposal selects one outcome: the plain-text output of every `seams` command is Markdown that follows the new principle, and the operator can run each command and read its output as Markdown.

- Every command's text output is converted: `list`, `find`, `read`, `impact`, `check`, `doctor`, `reconcile`, `skills`, `new`, `init`, and `install`, plus their subcommands.
- Text output stays bounded where it is bounded today, and stderr warnings stay plain.
- `--json` output and its envelope are unchanged.
- The planner breaks the conversion into units, e.g., by command group; acceptance selects the whole conversion, and the work is done when the last unit lands.
- Not selected: changes to what commands read or write, new commands, color or other terminal styling, and changes to the JSON shape.
- The canon change above is applied when this work lands, not at acceptance.

Documentation affected: the design overview `docs/design/overviews/npm-cli.md` describes output conventions and is updated with the work; `README.md` and `docs/guide.md` show command output examples and are updated where their examples change.
A planned overview becomes current only as implementation makes its claims true.

## Amendment 2026-12-01: find quotes excerpts in fenced code blocks

Accepted on 2026-12-01, in session with the operator.

After the conversion landed, reviews of the output found that an excerpt quoting document text could open a Markdown block of its own inside its bullet.
A leading code fence did it (seams#znrx), then a leading HTML tag and the other html_block openers such as comments and processing instructions (seams#mqmf).
Each case needed another escape, and the list kept growing.
The lesson is about ownership.
The Markdown output is a convenience.
The project does not own rendering, and it is not the output's job to control or worry about how a renderer treats every construct a document may contain.
Text quoted from a document should sit where it cannot change the structure of the output at all.

Agreed in this amendment:

- `seams find` groups results by document.
  A `##` heading names the file, and the matched lines appear inside a fenced code block with leading line numbers:

  ````
  # Notes

  ## `_dev/notes/html-block-demo.md`

  ```
  2|<div> needle sits inside an html block and the block is short </div>
  ```
  ````

- A heading of a matched section may be listed with its line number next to the group.

- The fence is long enough that excerpt text cannot close it early.

- The escaping from seams#znrx and seams#mqmf is removed with this work.
  Inside a fence, excerpt text is literal, so `escapeLeadingBlockMarker` has nothing left to do.

Canon: the principle *Format plain-text output as Markdown* in `docs/design/principles.md` gains two sentences, applied when this work lands:

> Text quoted from a project document goes somewhere it cannot inject structure, such as a fenced code block.
> Markdown output is a convenience, not a contract: the tools do not own rendering and do not try to control how a renderer treats what a document contains.

Choices the amendment leaves to the implementer: where the hoisted authority line goes in the new shape, one code block per document or one per match when a document has several matches, whether excerpts stay squashed windows or become whole source lines now that line numbers anchor them, and whether groups keep a separator.
