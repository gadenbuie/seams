---
title: Eliciting canon
description: "Read when changing how seams-adopt draws the vision, principles, and invariants out of the operator, how agents tell a principle from an invariant or a platitude, or how a decision the operator makes becomes a principle."
status: accepted
created: 2026-12-03
source: A conversation with the operator on 2026-12-03 about interviewing methods for drawing out a project's values
---

# Proposal: Eliciting canon

- **Related:** the principles *Account for the strengths and limits of both parties*, *Record how decisions are made, not every decision*, *Learn from avoidable questions* (which this proposal widens), and *Build on established ideas*,
  [invariant 1](../../docs/design/invariants.md#1-each-statement-lives-in-the-home-that-matches-its-type),
  and [Adoption follow-through](0008-adoption-follow-through.md)

## Summary

seams says what belongs in the vision, the principles, and the invariants, but it doesn't say how an agent draws them out of the operator.
This proposal would give `seams-adopt` a question guide built on established interviewing methods.
It would add a test to canon that separates a principle from a platitude, and a clearer line between a principle and an invariant.
It would also widen the principle *Learn from avoidable questions* into *Keep looking for chances to learn*, so agents notice when a decision the operator makes holds a principle and suggest recording it, with the operator accepting every change to canon.

## Motivation

### What exists now

Verified against the skills on 2026-12-03:

- **A new project gets no questions.**
  `seams-adopt` says "With the operator, write `<design-root>/vision.md`: purpose, users, outcomes, and non-goals," and "Add `principles.md` and `invariants.md` only if the operator already holds principles or rules. Do not fill them with guesses."
  It doesn't say what to ask.
  An agent left to itself either asks broad questions such as "what is your vision?", which tire the operator and tend to produce general statements an agent can't act on, or drafts a vision from the README and asks the operator to approve it, which puts the agent's words in front of the operator's.
- **An existing project sorts only what is written down.**
  Adoption sorts the statements in existing documents.
  Decisions the operator made but never wrote down, which are often visible in merged pull requests and closed issues, don't reach canon at adoption, although canon says principles should come from real decisions.
- **The line between a principle and an invariant is loose.**
  The sort table calls a principle "a reusable way of choosing between options" and an invariant "a rule a reviewer would reject a change for breaking."
  Neither description catches a platitude such as "we value correctness", which reads like a principle but can't help an agent choose between two options.
- **Decisions outside a work item pass without a check.**
  *Learn from avoidable questions* runs when a question reaches the operator through a work item, in `seams-work`, `seams-route`, and `seams-reconcile`.
  A decision the operator makes in conversation, while discussing a proposal, or in a workflow-only project without `seams-reconcile` gets no check for whether it holds a principle.
- **Adoption guidance is available only during adoption.**
  `seams init` installs every seams skill except `seams-adopt`, and it passes the adoption skill's full text, including its references, to the agent once.
  Guidance in `seams-adopt` helps the adoption session, but later sessions can't read it.
  The skills every installation keeps are the foundation skills, `seams-orient` and `seams-document`.
  `seams-reconcile` and `seams-propose` belong to the documentation and planning group, which a workflow-only installation leaves out.

### The limits this accounts for

The principle *Account for the strengths and limits of both parties* asks each convention to name the limit it accounts for.

- **The operator** holds the project's intent, but much of it is judgment they use without stating, and it is hard to put into words on demand.
  People also form some of their preferences while they are being asked, so the first wording they see shapes the answer.
- **The agent** writes quickly, so it is tempted to draft first and ask for approval.
  That is the order most likely to replace the operator's judgment with the agent's.

## Established ideas this draws on

Each source below is labeled as research, established practice, or a practitioner report, as in `docs/supporting-ideas.md`.
Sources marked "abstract only" were read through their abstracts or through secondary sources that quote them, and need a direct reading before they enter `docs/supporting-ideas.md`.

### A principle takes a side

- **Tenets with an acceptable opposite** (practitioner report).
  Phil Le-Brun's [Tenets: supercharging decision-making](https://aws.amazon.com/blogs/enterprise-strategy/tenets-supercharging-decision-making/) (AWS, 2023) says "To be effective a tenet needs to have an opposite which could be acceptable to an organisation. It helps prevent blindly obvious statements being turned into tenets."
  It calls "We should not build unsecure software" common sense with "no defensible alternative," and it notes that a decision such as "The team will only use Java" also makes a poor tenet.
  Joe Chung's [Tenets Provide Essential Guidance on Your Cloud Journey](https://aws.amazon.com/blogs/enterprise-strategy/tenets-provide-essential-guidance-on-your-cloud-journey/) (AWS, 2017) says "A tenet takes a stand by declaring that a program cares more about one thing than another."
  seams takes the test and the warning against statements that carry no information.
  Both are practitioner posts, not an Amazon procedure, and Amazon's "unless you know better ones" invites a debate that seams gives to the operator alone.
- **The same test for design principles** (practitioner reports).
  Jeremy Keith's [Design principles](https://adactio.com/journal/11620) (2016) asks "could you imagine the exact opposite of the design principle being perfectly valid in a different organisation or on a different project? If not, then the principle may be too weak."
  Jared Spool's [Creating Great Design Principles](https://articles.centercentre.com/creating-design-principles/) (2011) asks a related question across time instead of across projects: "Is it Something You Might Reverse in a Future Release?"
  The test is often attributed to Spool, but the across-projects wording is Keith's.
- **Good values ranked differently** (practitioner essay).
  Richard Gabriel's [The Rise of Worse is Better](https://www.dreamsongs.com/RiseOfWorseIsBetter.html) (1991) describes two schools that share simplicity, correctness, consistency, and completeness and differ only in their order, e.g., "It is slightly better to be simple than correct."
  Bryan Cantrill's [Platform as a reflection of values](https://www.youtube.com/watch?v=Xhx970_JKX4) (Node Summit, 2017) describes a conflict between "two different value systems," each "admirable and reasonable."
  seams takes from both that a single value word fails the test while a ranking of two values passes it.
- **"Even over" statements** (established practice, origin unknown).
  The Ready's [Prioritizing Your Priorities with Even/Overs](https://www.theready.com/podcast/episodes/bnw44-even-over-statements-how-to-prioritize-competing-priorities) (2020) describes statements that "put one good thing even over another good thing," and warns that one with "something that's completely negative" on the right "is not a real trade-off at all."
  The form's documented ancestor is the [Agile Manifesto](https://agilemanifesto.org/) (2001): "while there is value in the items on the right, we value the items on the left more."
  seams takes the ranking as the shape of a written principle.
- **Decisions that name their cost** (established practice).
  The Y-statement in Zdun, Capilla, Tran, and Zimmermann's [Sustainable Architectural Design Decisions](https://doi.org/10.1109/MS.2013.97) (IEEE Software, 2013) ends "accepting <downside>," so each decision names what it gives up.
  This is the single-decision form of the same test.

No source tested the acceptable-opposite test empirically.
The sources also show its limit: a rule can have an acceptable opposite in another project and still be an invariant in this one, so the test filters platitudes and doesn't place the line between principles and invariants by itself.

### Drawing judgment out of a real decision

- **The Critical Decision Method** (research).
  Klein, Calderwood, and MacGregor's [Critical decision method for eliciting knowledge](https://doi.org/10.1109/21.31053) (1989, abstract only) and Sieck and Klein's [Decision-Making](https://www.globalcognition.org/articles/sieck-AppCog07-decision-making.pdf) (2007) describe four passes over one real incident.
  The person first tells it with few interruptions.
  The interviewer then builds a timeline with the decision points and reads it back for correction.
  Each point is probed for cues, goals, and the options considered.
  The last pass asks "what if": what would have had to be different for another choice.
  Sieck and Klein say that organizing the interview around "a specific event" minimizes memory biases.
  Crandall and Getchell-Reiter's [study with nurses](https://doi.org/10.1097/00012272-199309000-00006) (1993) found that the method drew out cues the nursing literature didn't yet contain.
  seams takes one or two real decisions, a read-back, the probes, and the "what if" pass.
  The method assumes trained interviewers, hours per incident, and many experts, so an agent with one operator and a few minutes uses a light version.
- **Asking what a novice would get wrong** (established practice).
  The knowledge audit in Militello and Hutton's [Applied Cognitive Task Analysis](https://doi.org/10.1080/001401398186108) (1998, abstract only) asks why a task is hard for an inexperienced person.
  seams takes the question as a quick way to find invariant candidates: what a new contributor or an agent would get wrong that the operator would catch at once.

### Asking about the past, without leading

- **Specific past behavior over opinions** (practitioner report, widely used).
  Rob Fitzpatrick's [The Mom Test](https://www.momtestbook.com/) (2013) advises asking "about specifics in the past instead of generics or opinions about the future," because "people describe themselves as who they want to be, not who they actually are."
  Bob Moesta's [switch interview](https://jobstobedone.org/switch-interview/) walks backward through one real event and lets the reasons "emerge from the events if you keep asking what happened."
  seams takes that a principle stated in general terms is an aspiration until a past decision supports it.
- **Choices between alternatives over agreement** (established practice).
  Pew Research Center's [Writing Survey Questions](https://www.pewresearch.org/writing-survey-questions/) says agree and disagree questions produce acquiescence bias, which is "even more pronounced when there's an interviewer present," and recommends "a choice between alternative statements."
  seams takes that a read-back offers alternatives instead of asking "does this look right?"

### Preferences form while they are asked

- **Constructed preferences and anchoring** (research).
  Lichtenstein and Slovic's [The Construction of Preference](https://doi.org/10.1017/CBO9780511618031.002) (2006) says "we do not really know what we prefer; we must construct our preferences as the situation arises."
  Payne, Bettman, and Schkade's [Measuring constructed preferences](https://doi.org/10.1023/A:1007843931054) (1999, abstract only) call measuring preferences "architecture … rather than … archaeology."
  Tversky and Kahneman's [Judgment under Uncertainty](https://doi.org/10.1126/science.185.4157.1124) (1974) found that estimates are "biased toward the initial values," including values suggested by how a problem is framed.
- **Writing with an opinionated assistant** (research).
  Jakesch and colleagues' [Co-Writing with Opinionated Language Models Affects Users' Views](https://doi.org/10.1145/3544548.3581196) (CHI 2023) found, with 1,506 participants, that an opinionated writing assistant shifted what people wrote and their later attitudes, and that participants were often unaware of it.

seams takes from these that an agent's draft, shown first, can become the operator's principle.
The agent asks before it drafts, drafts from the operator's own words, and offers alternatives when it shows a draft.
This is an inference from laboratory and survey studies, not a tested rule for interviews.

A specific question is not a draft.
A question built around a real commit, pull request, or issue shows what happened and asks why, while a draft supplies the why.
So the agent prepares specific questions from the project's record, and leaves the reasons to the operator.

### Reasons are hypotheses

- **Laddering** (research and established practice).
  Reynolds and Gutman's laddering method (1988, abstract only) asks "why is that important to you?" to move from concrete features to the values behind them.
  van Rekom and Wierenga's [Means-end relations: hierarchies or networks?](https://repub.eur.nl/pub/189) (2002) found the links "symmetrical rather than asymmetrical," so a neat ladder is a simplification.
  seams takes one or two "why does that matter?" steps, which stop when the answer names an outcome already in the vision.
- **The limits of explaining one's own choices** (research).
  Nisbett and Wilson's [Telling more than we can know](https://doi.org/10.1037/0033-295X.84.3.231) (1977) found that people's explanations of their choices rest on "a priori, implicit causal theories" rather than introspection.
  seams takes that the operator's stated reason is a hypothesis, which the agent checks against the cues and options in the actual decision and against other decisions.

### Decisions in the project's record

- **Mining decisions from issues and pull requests** (research).
  Bhat and colleagues' [Automatic extraction of design decisions from issue management systems](https://doi.org/10.1007/978-3-319-65831-5_10) (2017, abstract only) found that developers "implicitly capture design decisions" in issue trackers.
  Shahbazian and colleagues' [Recovering Architectural Design Decisions](https://arxiv.org/abs/1704.04798) (2018) found that the rationale is "usually missing or, at best, implicit."
  Viviani and colleagues' [study of pull requests](https://doi.org/10.1109/TSE.2019.2924006) (2021) found useful design information latent in developer discussion.
  Mahadi, Tongay, and Ernst's [Cross-Dataset Design Discussion Mining](https://arxiv.org/abs/2001.01424) (2020) found that design talk is a minority of discussion and that automated detection doesn't carry across projects.
  Tsay, Dabbish, and Herbsleb's [Let's talk about it](https://doi.org/10.1145/2635868.2635882) (2014) found that long pull request discussions often ended in rejection.
  seams takes that the record shows which decisions to ask about, including rejected changes as a source of non-goals, and that the operator supplies the reasons the record lacks.

### Non-goals

- **Goals chosen not to pursue** (practitioner report and established practice).
  Malte Ubl's [Design Docs at Google](https://www.industrialempathy.com/posts/design-docs-at-google/) (2020) defines non-goals as things that "could reasonably be goals, but are explicitly chosen not to be goals."
  Shape Up's [no-gos](https://basecamp.com/shapeup/1.5-chapter-06) (2019) are "anything specifically excluded from the concept."
  seams takes the test that a non-goal is something a reasonable user might expect, which separates it from a negated goal.

### Comparing three past decisions

- **The repertory grid** (research).
  George Kelly's *The Psychology of Personal Constructs* (1955) draws out a person's own distinctions by asking how two of three elements are alike and different from the third.
  Kirk and Blincoe's [study with software practitioners](https://doi.org/10.1145/3463274.3463841) (2021) found that participants struggled to choose the elements and to name the differences.
  seams takes one optional comparison, with the three decisions chosen by the agent from the project's record, and leaves out the full grid and its ratings.

## Draft questions for the guide

These are a starting point for the guide, and the planner refines them.
Each names the method it comes from and what it tends to produce.

Each question is a template.
Before asking, the agent fills the angle brackets with a specific case it found in the commit history, pull requests, issues, or existing documents.
The bare, open form is a fallback for when the record has nothing to point at, e.g., a new project with no history, where the agent builds the question from the operator's request instead.
The follow-up probes in a walkthrough are already specific, because they ask about the story the operator is telling.

1. "The first commit and the README say this project started to \<purpose found>. What was happening when you decided to build it?" (switch interview) → purpose.
1. "\<Issue or discussion> shows someone using \<feature> to \<task>. What were they doing before this existed?" (The Mom Test, switch interview) → users and outcomes.
1. "\<Issue> asked for \<thing a reasonable user might expect>, and nothing in the project does it. Is that a decision?" (design doc non-goals, Shape Up) → non-goals.
1. "\<Issue or pull request> asked for \<change>, and it was closed without merging. What made you say no?" (decision mining, The Mom Test) → non-goals and principle candidates.
1. "\<Pull request> went through several rounds before it merged. Walk me through how it reached its final shape." The agent listens, then reads the story back for correction. (Critical Decision Method, first two passes) → principle candidates.
1. "At that point, what options did you have, and what did you notice that pushed you toward this one?" (Critical Decision Method, probes) → principle candidates.
1. "What would have had to be different for you to choose the other option?" (Critical Decision Method, "what if") → the principle's limits, or an invariant candidate when the answer is "nothing".
1. "Why did that matter?" asked at most twice, and "What did you give up, and why was that the right loss?" (laddering) → links a principle to the vision.
1. "In \<review>, you asked a contributor to change \<thing>. What would a new contributor or an agent get wrong here that you'd catch right away?" (knowledge audit) → invariant or principle candidates.
1. "\<Commit> reverted \<change>. What did it break?" (Critical Decision Method, past behavior) → invariant candidates.
1. "In \<pull request>, you chose \<A> over \<B>. Is that a reason you'd still give, or was it specific to that moment?" The agent shows the record, not a drafted rule. (decision mining, Nisbett and Wilson) → separates a standing principle from a one-off choice.
1. Optional: "Of \<three pull requests>, which two are alike, and how does the third differ?" (repertory grid) → a principle phrased as a ranking.

## Agreed

### A question guide for adoption

- The guide lives as a reference in `seams-adopt`.
  Its name is `eliciting-canon.md` or `interview.md`, whichever makes an agent most likely to read it in the context of the adoption skill.
  `seams-adopt` points to it at each step that writes canon, not only in a list of references.
- The guide covers:
  - questions for the vision: purpose, the users, the people affected without using the project directly, outcomes, and non-goals;
  - a walkthrough of one or two real past decisions, to draw out principles;
  - the acceptable-opposite test and the floor question, to sort what comes out into principles, invariants, and statements that need more work;
  - how the agent asks: the operator's own words first, real cases before hypothetical ones, no draft shown before the operator answers, and a read-back that offers alternatives instead of asking for agreement;
  - how the agent treats the answers: a stated reason is a hypothesis to check against the decision itself, and a principle stated only in general terms is an aspiration until a past decision supports it.
- The guide stays in proportion to "set up only what the project needs now."
  It asks a few questions for each canon file, the operator can skip any of them, and it sets no session length and asks for no scores or weights.
- The agent prepares before it asks, so its questions are specific and easy to answer rather than broad and tiresome.
  It reads the commit history, merged and rejected pull requests, closed issues, decision records, changelogs, and existing documents, and builds each question around a specific case it found there.
  A broad, open question is the fallback for when the record has nothing to point at, e.g., a new project with no history.
- The agent finds decision points with a targeted search, not a wide reading of every issue and pull request.
  It asks the operator how to find them, and offers these routes:
  - the operator names a few pull requests or issues where important decisions were discussed;
  - with the operator's permission, the agent uses the project's forge tools, e.g., `gh`, to search for words most likely to mark a decision, such as "instead of", "rather than", "decided", "won't", "trade-off", or "revert", and for changes closed without merging;
  - the agent searches the Git history in the same targeted way, e.g., for reverts and for commit messages that use those words.
- The record supplies the decision, and the operator supplies the reasons.
  A question that names what happened isn't a draft, because it leaves the why to the operator.

### The acceptable-opposite test in canon

- A principle has an opposite that a reasonable project could prefer, so it says which of two good things wins.
  It reads as a ranking, e.g., "clear over clever", not as a single value word.
- A statement whose opposite no project would choose is a platitude.
  The agent asks what the statement costs, and the cost shows the real preference, which it records as a ranking.
- The test filters platitudes.
  It doesn't draw the line between a principle and an invariant by itself, because many invariants have an opposite another project could reasonably choose.
  A stable public interface is wrong for an early prototype, and right for a library many projects depend on.
  What makes a rule an invariant is that this project won't trade it for any gain elsewhere, and a reviewer can tell whether a change breaks it.
  The guide's floor question asks the first half directly: "Is there any gain that would make you accept breaking this?"
- The test enters seams' canon, in the opening text of `principles.md` and `invariants.md`, and the skills that write canon apply it.

### Looking for decisions to learn from

- The principle *Learn from avoidable questions* widens into *Keep looking for chances to learn*, so the nudges below rest on canon.
  It covers decisions the operator makes as well as questions that reach the operator.
  Agents suggest canon changes proactively, without waiting to be asked, and the operator still accepts every change before it enters canon.
- The way of asking stays in the adoption guide.
  Later sessions don't interview the operator.
  They keep looking for decisions the operator has already made, which can teach the project a principle.
- `seams-orient` adds a short nudge for the moment a decision is made.
  After the operator decides, the agent notices whether the reason applies beyond the case at hand and has an acceptable opposite.
  If it does, the agent offers to record it as a principle through the project's path for canon changes.
  `seams-orient` is a foundation skill that agents load before asking the operator for a decision, so the nudge reaches every installation.
- `seams-reconcile` adds a nudge for after the fact.
  It looks for decisions made since the last reconcile, e.g., in proposals, work items, and merged changes, whose reasons would answer future questions, and it proposes the principles they imply.
  This extends its existing check for repeated decisions and avoidable questions.
- `seams-reconcile` also flags existing principles that have no acceptable opposite, and proposes rewording each one as a ranking or moving it to the invariants.
  This is a drift check of the kind reconcile already runs, and it finds the work a later canon cleanup needs.

### Citing sources

- The proposal, the guide, and `docs/supporting-ideas.md` cite the original methods directly.

## Set aside

- **A scored values interview.**
  Numeric positions, weights, rankings, and interactive placement exercises were set aside.
  seams principles are written preferences, numbers would add false precision, and a long interview at setup conflicts with "set up only what the project needs now."
- **A separate record of values.**
  A glossary file, numbered value and trade-off IDs, a decision card on every change, strictness levels, and an amendment log were set aside.
  Canon, proposals, and Git history already hold these, and a second record would compete with them for authority, against invariant 1.
- **A catalog of example trade-offs shown to the operator.**
  It would steer the operator toward the catalog's vocabulary, and it costs reading for a modest gain.
- **The guide alone, without a canon change.**
  The test would then live only in adoption, and `seams-propose`, `seams-reconcile`, and `seams-orient` would keep the looser wording.
- **A separate interview skill.**
  It would overlap with the adoption guide and add a skill to maintain.
- **The decision check in `seams-document`.**
  `seams-document` maintains user documentation and design overviews, which are memory.
  The check feeds canon, and `seams-orient` is already loaded at the moment the operator decides.
- **Interviewing instructions in `seams-orient`.**
  The questions and the past-decision walkthrough stay in the adoption guide.
  After adoption, `seams-orient` and `seams-reconcile` only nudge agents to notice decisions and offer to record them, so the system keeps looking for chances to learn without turning ordinary sessions into interviews.
- **A canon principle about drawing canon out of the operator.**
  The guide's way of asking could have become a seams principle, e.g., "Draw canon out of the operator": ask before drafting, ask about real past decisions before hypothetical ones, and read back the operator's own words.
  The operator kept it in the adoption guide only, because after adoption agents only nudge and don't interview the operator.
  The principle the nudges need is a different one, about noticing chances to learn, and this proposal adds it by widening *Learn from avoidable questions*.
  The canon cleanup can revisit the way of asking.

## Open questions

None.
The operator deferred one related question to the later canon cleanup proposal: whether `principles.md` should say that a principle names, where the operator knows them, the conditions under which the other side wins and when the principle would stop applying.
The adoption guide still asks "what would have had to be different for you to choose the other option?", so the answers are available when that proposal comes.

## Changes on acceptance

### Canon

These changes take effect at acceptance, because they define what a principle and an invariant are and when agents suggest canon changes, and every skill that writes or applies canon needs them before the selected work lands.

In `docs/design/principles.md`, after "Each principle says what to prefer and how to apply it." in the opening text, add:

> A principle has an opposite that a reasonable project could prefer, so it says which of two good things wins, e.g., "clear over clever".
> A statement whose opposite no project would choose, e.g., "write correct code", isn't a principle yet.
> Ask what it costs, and record the preference that the cost shows.

In `docs/design/invariants.md`, after "An invariant is a rule that must hold." in the opening text, add:

> Another project could reasonably choose the opposite rule.
> A rule is an invariant here because the operator would not trade it for any gain elsewhere, and a reviewer can tell whether a change breaks it.
> A preference the operator would trade under some pressure is a principle, however firmly the operator holds it.

In `docs/design/principles.md`, replace the principle *Learn from avoidable questions*, heading and body, with:

> ## Keep looking for chances to learn
>
> Canon improves through the work, not only in sessions set aside to write it.
> The seams skills watch for moments when canon could have said more, and suggest what they find without waiting to be asked.
> The operator still accepts every change before it enters canon.
>
> Two moments matter most.
> Some questions have to reach the operator, because nobody can predict every problem before work starts.
> For example, a change can break an unrelated test or expose an assumption elsewhere in the code.
> Other questions are avoidable, because canon already held the answer or should have held it.
> And when the operator makes a decision, its reason may apply beyond the case at hand.
>
> After each question or decision, ask whether canon could have answered it or should answer the next one like it.
> If so, propose the principle, non-goal, or invariant that would.
> If not, keep the answer on the work item and don't turn a single case into a rule.

### Work selected

- `seams-adopt` gains the question guide as a reference, and its steps for a new project and for sorting an existing project's statements point to the guide where they write canon.
  The sort table uses the acceptable-opposite test to catch platitudes, and the floor question to separate principles from invariants.
- `seams-orient` gains a short nudge: after the operator makes a decision, notice whether it holds a principle and offer to record it.
- `seams-reconcile` gains a nudge to look back for decisions made since the last reconcile that imply a principle, and it applies the acceptable-opposite test to the principles it proposes.
  It also flags existing principles that have no acceptable opposite, and proposes a rewording or a move to the invariants.
- `seams-propose` applies the test when it turns a decision into a principle.
- `docs/supporting-ideas.md` gains a section on drawing canon out of the operator, with each source, what seams takes from it, and where the comparison stops.

**Not selected:**

- no change to the CLI or to `seams-document`;
- no rewrite of seams' existing principles and invariants.
  The operator expects to revisit seams' canon in light of these sources and the test, in a later proposal.
  That proposal also takes up whether each principle should name its exceptions and when it would stop applying.

Documentation affected: `docs/guide.md`, where it describes principles and invariants and where it describes setting up a project, and in "Questions during the work", which describes the principle this proposal widens; `docs/supporting-ideas.md`, including its section on learning from questions; and the skill table in `docs/design/overviews/index.md` if the descriptions of `seams-adopt` or `seams-orient` change.
No new design overview is expected.
