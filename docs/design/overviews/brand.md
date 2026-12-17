---
title: The seams brand
description: Read when changing how the seams site looks, or when making anything else that should look like seams.
---

# The seams brand

## Scope

The audience is anyone who changes the seams site or makes a new surface that should look like it, such as a diagram, a slide, or a social card.
This overview covers the visual identity: the idea behind it, the palette and what each color means, the type, the stitch motif and where it appears, the motion rules, and the cautions that keep the look from drifting.
It leaves page copy to the writing rules in `AGENTS.md`, the site's content to `README.md` and `docs/`, and the exact values to the sources named below.
The claims here are memory, not canon: verify them against `docs/index.md`, `docs/assets/patchwork/`, `assets/css/home.css`, `assets/js/home-layout.js`, `assets/favicon.svg`, and `docmd.config.json`.

## The idea

seams is about joins: the places where one kind of project information meets another, and where one stage of work hands off to the next.
The brand takes that literally.
Everything is paper, ink, and thread.
A dashed line marks a join.
Rust marks a choice for the reader.

The site is a Persuade surface at the top, since the home page asks the reader to adopt the conventions, and a Read surface everywhere else, since the guide and the design documents are for reading.
The home page may be expressive.
The reading pages keep the same paper, ink, and type and drop the decoration.

## Palette

The site defines its colors as `--home-*` custom properties at the top of `assets/css/home.css`, in a light and a dark set. docmd's own variables (`--bg-color`, `--link-color`, and the rest) are pointed at those tokens, so the guide, the design pages, the search box, and the sidebar inherit the same palette without separate rules.
The illustrations use the same fabrics in both themes.
Check them against both backgrounds when changing the palette.

| Token                  | Light     | Dark      | Meaning                                              |
| :--------------------- | :-------- | :-------- | :--------------------------------------------------- |
| `--home-paper`         | `#fafaf9` | `#1a1516` | The canvas. A warm off-white, and a warm near-black. |
| `--home-surface`       | `#ffffff` | `#241c1d` | Article cards and the menubar.                       |
| `--home-ink`           | `#2a1a24` | `#ece5dc` | Text. A dark plum-brown, never pure black.           |
| `--home-muted`         | `#6d5e66` | `#a89b93` | Secondary text.                                      |
| `--home-border`        | `#e7ddd2` | `#372e2b` | Hairlines and quiet seams.                           |
| `--home-border-strong` | `#cfc0b1` | `#4e423d` | Borders around examples and between sections.        |
| `--home-accent`        | `#b7410e` | `#e5794e` | Rust. A decision only the operator can make.         |
| `--home-accent-strong` | `#8f300a` | `#f2946e` | Hover and pressed state of the accent.               |
| `--home-stitch`        | `#9ebc9f` | `#6f8a70` | Sage thread in diagrams and the return stitch.       |
| `--home-plum`          | `#66225c` | `#c993b8` | Quotations and informational callouts.               |
| `--home-night`         | `#321728` | `#321728` | The tangled conversation and setup prompt.           |
| `--home-linen`         | `#fbf1d9` | `#fbf1d9` | Light lettering on dark fabric.                      |
| `--home-thread`        | `#f6ad80` | `#f6ad80` | Stitching and emphasis on the dark panel.            |

The accent carries one meaning.
Rust marks the operator’s part in the work.
On the home page it marks the work you do with your agent, the decision about a proposed principle, and the invitation to try seams on a plan.

Dark mode is a re-lit version of the same palette, not an inversion.
The paper stays warm, the accent and plum lighten so they keep their contrast, and sage deepens.
Where a light color would turn muddy on dark paper, as with the mermaid diagrams, the dark set raises the tint and the stroke strength separately.

Callouts take their colors from the palette too: info is plum, tip and success are sage, and warning and danger are rust.
No page uses a callout yet, so those rules wait for the first one.

## Type

Three families, each with one job, loaded from Google Fonts at the top of `home.css`.

- **Fraunces** (500 and 600, with italic 500) sets every heading and the wordmark.
  It is a soft serif with a hand-cut feel, and it is the only voice that is allowed to have personality.
  Reading pages use weight 600 and a slight negative letter spacing of `-0.01em` for headings.
  The home page opens with a large question.
  The wordmark sits on a label sewn onto the project folder.
- **Inter** (400, 500, 600) sets the body, the buttons, and the interface.
- **JetBrains Mono** (400, 500) sets code, including the command inside the setup prompt.

Small labels use sentence case.
The site does not use eyebrows or section kickers above its headings.

## The stitch

A dashed line in the accent or the sage marks a seam.
The illustrations show how the thread runs between patches.
It appears in a small set of places, and each one means "a join":

- **Under the question.** An inline SVG draws a seam under “remember?” on the home page.
- **On the main actions.** An inset seam follows the edge of the button.
- **Between sections.** Two rows of stitching frame the dark panel about the planning conversation.
- **In the work diagram.** A curved seam separates the work you do with your agent from the work agents can carry out from the plan.
  A return stitch runs from review back to design because what you learn on one change can guide the next.
- **In the favicon and the titlebar mark.** The lowercase Fraunces `s`, tilted a few degrees counter clockwise, on a dark square hemmed in a gradient stitch that runs from light to deep rust.
  The stitching stops short of the bottom right corner, like a seam left open to be finished.
  The titlebar copy of the mark reverses its palette in each theme, and `home-layout.js` inlines it.

If a new surface needs a divider, a frame, or a connector, use the stitch.
If it needs emphasis, use the accent, and only when a person has to act.

## The homepage illustrations

The transparent WebP files in `docs/assets/patchwork/` are the finished illustrations. docmd copies them to `assets/patchwork/` on the site.
The build needs no graphics tools.

- `project.webp` brings the conversation, code, and checks together in a folder.
  The README and the sharing image use the same folder. `Rscript scripts/og-image/render.R` renders `scripts/og-image/og-image.html` at 1200 by 630 pixels.
- `conversation.webp` joins “Okay, go!” to a question mark with a tangled thread.
- `changes.webp`, `checks.webp`, `docs.webp`, and `principle.webp` identify the project records.
  The star appears again on `carry.webp` when a reason can guide another change.
- `ribbon.webp` and `ribbon-small.webp` carry the work diagram.
  The narrower version keeps the weave and stitches in proportion on phones.
  The labels are HTML so they can wrap and remain readable without the image.

## Other surfaces

- **The work diagram** shows how responsibility shifts from design through review.
  Rust marks your part and plum marks the work agents take on.
  The curve illustrates the change in emphasis, not a measured cost or time allocation.
  All four stages are visible together.
  A native disclosure below the diagram holds the longer example.
- **Mermaid diagrams** are recolored by CSS overrides on the rendered SVG, because the renderer paints its own rainbow by node.
  Nodes sit in a soft sage wash with sage strokes, and the edges run in a sage stitch color.
  The overrides use `!important` because the renderer's own scoped rules would otherwise win.
- **Skill group labels** name the group a guide step’s skills come from, at the end of the heading.
  The label is a dashed hairline in quiet ink and takes no accent, which stays reserved for decisions the reader has to make.
  Its text is generated from a data attribute, so the table of contents and the search index keep the plain heading.

## Motion

Motion is slow and mechanical, like a sewing machine, and it is never required to understand a page.

- The stitch under the opening question appears in eighteen steps over 1.2 seconds.
  It runs once.
- Every animation sits inside `@media (prefers-reduced-motion: no-preference)`, so a reader who asks for reduced motion gets a still page with the same layout.
- A three pixel accent outline marks keyboard focus on links, buttons, and the example disclosure.

Do not add pulsing, glowing, bouncing, or looping decoration.

## Layout

`home-layout.js` sets `body.no-sidebar` on load and on docmd’s client navigation.
On the home page, CSS hides the sidebar, page header, table of contents, and breadcrumbs.
The backgrounds fill the window, but `.home-measure` limits the width of the content.
At 48rem the two column sections stack, the four patches form two rows, and the stages follow a vertical thread.
The menubar sits on `--home-surface`, one step above the paper, in both themes.
At 768px and below, the five navigation links move to a second row so the search and theme controls stay in reach.

## Cautions

- **The accent is scarce on purpose.** Adding rust to make something look lively spends the signal that tells the reader where they are needed.
- **The tokens are the only place a color is chosen.** A hard-coded hex in a rule is a bug, because it will not follow the dark set or a future palette.
  Use the token, or `color-mix` of tokens.
- **Layout lives on the home page, theme lives everywhere.** The token blocks and heading rules apply to every page, while home layout rules must stay scoped under `.home`, its components, or `body.no-sidebar` or they will break the guide.
- **Do not borrow docmd's blues, greens, and reds.** Callouts, links, selection, and diagrams all read from the palette above.
- **Fraunces italic is loaded on purpose.** Removing it from the font request makes emphasis in headings fall back to a synthesized slant.
- **The favicon and the titlebar mark are one drawing in two files.** Change one and check the other.
- **Copy rules still apply.** Plain words, sentence case, and no dashes in the site's text come from `AGENTS.md`, not from this document.

## Verifying a change

Run `make docs-dev` and look at the home page and one reading page in both themes and at a narrow width.
Check that the accent appears only where a person has to act, that the stitch rests after the first load, and that a reduced motion setting stops every animation.
Then run `make check`.
