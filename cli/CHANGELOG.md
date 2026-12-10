# Changelog

<!--
This changelog covers all of seams: the conventions, the skills, and the CLI.
Each release opens with migration notes, if there are any.

Include a migration note only when a person or their agent has to update the
project—or explain a change—to keep following seams. That usually happens when
a release touches something the project owns: references to renamed or retired
skills, installed copies whose meaning changed, manifest fields, or the
project's own docs. Skip changes users will notice on their own, even large
internal ones, unless they affect day-to-day work.

The Changes list that follows has no such filter: it just records what shipped.
-->

## Unreleased

## 0.4.1

### Changes

- Changed: `seams-review` now looks for Markdown that agents or tools left outside the documentation homes, e.g., in the repository root or a coding tool's own folder, and checks that it is accounted for in the design index.

## 0.4.0

### Migration notes

If you are an agent upgrading a project, explain every note but the last to the operator in plain terms before you change anything.
The last note lists what to check in the project's own files.

- **`seams-review` replaces `seams-reconcile`**.
  The new skill looks for drift from two sides.
  The intent side asks whether what got built is what was wanted.
  The record side asks whether the documents describe what got built, which is the work `seams-reconcile` did.
  As a foundation skill, `seams-review` comes with every installation.
  Run `/seams-review` with no argument to review the records since the last recorded revision, and `seams reconcile record <revision>` marks how far a review reached.
- **Two skills are now retired, and their guidance moved**.
  - `seams-document` is now `seams-quickstart/references/documentation.md`.
    Quickstart tells an agent to follow it when its work changes behavior that documentation describes.
  - `seams-shape` is now a set of `shaping-*.md` references copied into both `seams-plan` and `seams-route`, so each skill works without the other.
    A check keeps the two copies identical.
- **`seams-track` is now a workflow skill**.
  The hand-off group no longer exists, and a documentation-only installation no longer includes `seams-track`.
  The `seams-plan` skill reads the tracker's reference only when `seams-track` is installed, and otherwise follows the project's `AGENTS.md` for its tracker.
- **Check the project's own files**.
  - Replace any mention of `seams-reconcile`, `seams-document`, or `seams-shape` in `AGENTS.md`, the guide, or other documents with the skill that replaced it.
  - Leave `.agents/seams-skills.json` to `seams skills update`, which deletes it.
  - If `skills-lock.json` lists only seams skills, you may remove it too, because the skills commands judge installed copies from the disk.
    It does record which agent installed each skill, so keeping it is also fine.

### Changes

- New: `seams upgrade` prints the upgrade hand-off for an agent and the changelog sections that apply, and changes no files.
  The `--json` option prints the state an agent acts on: the recorded and running versions, each skill copy's state, the tracking files that remain, the changelog sections, and the hand-off text.
- New: `seams upgrade record` moves `seamsVersion` in `.agents/seams.json` to the running release.
  It refuses a manifest that records a newer release.
  The command `seams skills update` never moves `seamsVersion`, so an interrupted upgrade starts again from the right release.
- New: `seams reconcile record <revision>` records how far a review reached, as `reconcile.lastReconciledRevision`.
  It refuses a revision that is not on the default branch, or that does not come after the revision already recorded.
  Without `--since`, `seams reconcile` starts from the recorded revision.
- New: the manifest settings `reconcile.defaultBranch` and `reconcile.remote` name the branch a recorded revision must be on.
  Without `defaultBranch`, seams uses the local branch the remote's default branch names, and `remote` defaults to `origin`.
- Changed: `seams skills check` judges each copy from the disk and reports it as `ok`, `outdated`, `modified`, `retired`, or `unmanaged`.
  The new state `retired` names the skill that took over.
  The state `unmanaged` now means a copy seams cannot account for: it has no hash line and matches no release, such as one installed from GitHub between releases, or seams ships no skill of that name.
  The states `missing`, `adoptable`, and `divergent` are gone.
  The command `seams doctor` reports the same states.
- Changed: `seams skills update` refreshes outdated copies, including copies from earlier releases, in every folder that holds seams skills.
  It adds the foundation skills a folder lacks, except `seams-adopt`, and it restores no other skill.
  It names each skill missing from a folder where the rest of that skill's group is installed, with the command that installs it, for example "seams-overview is not installed in .agents/skills/; add it with `seams skills install --skill overview`".
  It also deletes an old `.agents/seams-skills.json` when it finds one and says so, because seams wrote that file and it holds none of the person's work.
- Changed: `seams skills update` handles a retired copy per folder.
  At a terminal it asks, naming the folder and the agents that read it.
  From an agent or a script it only reports the copy.
  It keeps a modified retired copy, with a note.
- Changed: `seams skills update` leaves modified and unmanaged copies alone.
- Changed: drift now means any gap nobody accepted, and `seams-review` looks for it from both the intent side and the record side.
- Changed: a skill's description now says only when to load the skill.
  What the skill does is in its body.
  Quickstart keeps strong wording so an agent always loads it in a project that uses seams.
- Changed: seams works with every agent the `skills` library supports.
  Its own list of agents is gone.
  It looks for skills in every folder the library knows, in the project and in the user's home, and it reports the agents that read each folder.
  A folder several agents share is one location, and removing it removes it for all of them.
- Changed: every `seams skills` command that takes a skill name accepts `adopt` as well as `seams-adopt`.
  Output always shows the full name.
- New: the principles *Prefer safe to run over self-cleaning*, *Keep the core in the documentation skills*, and *Add a skill only for a moment no skill covers*.
  The principle *Give each reader only what its task needs* now allows a copy of a reference that a check keeps identical.
  The principle *Prefer safe to run over self-cleaning* is why `seams upgrade` writes nothing and an agent asks before it deletes or replaces a skill copy.

## 0.3.1

- Design overviews may own the detailed current contract for a subsystem, in normative wording, without gaining canon authority.
- `seams-adopt` sorts contract statements by authority and asks the operator which ones bind.
  The `seams-reconcile` skill flags claims of independent authority, not only the word "must".
- `seams-document` separates exhaustive interface details, which belong in code, from contracts between components, which belong in overviews.

## 0.3.0

- `seams init` no longer installs skills by default.
  It hands adoption to the agent and points it to the `seams-adopt` skill in the package, and it installs skills only with `--install-skills`.
- A project-scope install can read the adoption skill later with `seams skills get seams-adopt`.
- `seams skills install` reports which skills it installed and where.

## 0.2.0

- Skills have groups, and `seams install` and `seams init` take `--docs` and `--workflow` to choose between a documentation-only, a workflow-only, or the complete installation.
  The command `seams skills list` shows each skill's group.
- `seams skills update` keeps an installation's groups and adds the shared skills the installation needs.
- New: `seams quickstart` prints the quickstart with the project's document homes, and the `seams-quickstart` and `seams-document` skills.
- A manifest path can be `null` to disable a documentation home.
- `seams check` and `seams doctor` print plainer output.

## 0.1.0

- First release: the CLI finds, reads, and checks a project's seams documents (`list`, `find`, `read`, `impact`, `new`, `check`, `doctor`, `reconcile`, `schema`), and `seams init`, `seams install`, and `seams skills` install the ten bundled skills.
