# Changelog

This changelog covers all of seams: the conventions, the skills, and the CLI.
A release's section starts with its migration notes, when it has any.
They say what a project using seams has to check or change, and the list of changes follows them.
The command `seams upgrade` prints the sections a project needs, from the release its manifest records to the release you run.

## Unreleased

### Migration notes

If you are an agent upgrading a project, explain every note but the last to the operator in plain terms before you change anything.
They change what words and skills mean.
The last note lists what to check in the project's own files.

- **Drift now means any gap nobody accepted**.
  Before, drift was a change of direction the operator never accepted, which covered only memory that started to act like canon.
  Now drift is a gap between two things that should agree: canon, memory, reality, and what the operator wants now.
  A gap someone accepted carries a marker, such as a **Planned** invariant or a draft proposal, so drift is a gap with no marker.
  The most serious kind is still memory that guides work as if it were canon.
- **`seams-review` replaces `seams-reconcile`**.
  The new skill looks for drift from two sides.
  The intent side asks whether what got built is what was wanted.
  The record side asks whether the documents describe what got built, which is the work `seams-reconcile` did.
  As a foundation skill, `seams-review` comes with every installation.
  Run `/seams-review` with no argument to review the records since the last recorded revision, and `seams reconcile record <revision>` marks how far a review reached.
- **Two skills are retired, and their guidance moved**.
  - `seams-document` is now `seams-quickstart/references/documentation.md`.
    Quickstart tells an agent to follow it when its work changes behavior that documentation describes.
  - `seams-shape` is now a set of `shaping-*.md` references copied into both `seams-plan` and `seams-route`, so each skill works without the other.
    A check keeps the two copies identical.
- **Skill descriptions say only when to load the skill**.
  What a skill does is in its body, which the agent reads once it loads the skill.
  Quickstart uses strong wording so an agent always loads it in a project that uses seams.
- **`seams-track` is a workflow skill**.
  The hand-off group no longer exists, and a documentation-only installation no longer includes `seams-track`.
  The `seams-plan` skill reads the tracker's reference only when `seams-track` is installed, and otherwise follows the project's `AGENTS.md` for its tracker.
- **A content hash in each skill replaces `.agents/seams-skills.json`**.
  Each bundled skill carries a `metadata.seams-hash` line in its frontmatter.
  A copy is judged by comparing its own content, its hash line, the bundled skill, and a history of earlier releases kept in the package as `skill-hashes.json`.
  The result is ok, outdated, modified, retired, or unmanaged.
  The tracking file is gone, so `.agents/seams.json` is the only JSON file seams writes.
  The command `seams skills update` deletes the old `.agents/seams-skills.json` and says so, because seams wrote it and it holds none of the person's work.
  Nothing needs migrating by hand, because the history recognizes copies installed by earlier releases.
- **seams works with every agent the `skills` library supports**.
  Its own list of agents is gone.
  It looks for skills in every folder the library knows, in the project and in the user's home, and it reports the agents that read each folder.
  A folder several agents share is one location, and removing it removes it for all of them.
- **Skill names work without the `seams-` prefix**.
  Every `seams skills` command that takes a skill name accepts `adopt` as well as `seams-adopt`.
  Output always shows the full name.
- **There are new principles**.
  - *Prefer safe to run over self-cleaning*: a command that gathers several changes under one name, such as `seams skills update`, changes on its own only files seams wrote and can show are unchanged.
    For anything else it shows what it would do and asks first, or only reports when no one is there to answer.
    This is why `seams upgrade` writes nothing and an agent asks before it deletes or replaces a skill copy.
  - *Keep the core in the documentation skills*: workflow skills never hold the only copy of a core rule.
  - *Add a skill only for a moment no skill covers*.
  - *Give each reader only what its task needs* now allows a copy of a reference that a check keeps identical.
- **Check the project's own files**.
  - Replace any mention of `seams-reconcile`, `seams-document`, or `seams-shape` in `AGENTS.md`, the guide, or other documents with the skill that replaced it.
  - Look for text that uses the old, narrower meaning of drift.
  - Leave `.agents/seams-skills.json` to `seams skills update`, which deletes it.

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
- Changed: `seams skills update` handles a retired copy per folder.
  At a terminal it asks, naming the folder and the agents that read it.
  From an agent or a script it only reports the copy.
  It keeps a modified retired copy, with a note.
- Changed: `seams skills update` leaves modified and unmanaged copies alone.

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
