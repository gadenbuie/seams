# Draw canon out of the operator

Use this guide when adoption writes `vision.md`, `principles.md`, or `invariants.md`, or sorts an existing project's statements into them.
It says how to find out what the operator already holds and how to sort the answers.
It does not write canon for the operator, and the operator accepts every change to canon.

The operator can skip any question.
The guide sets no session length, and it asks for no scores, weights, or rankings of numbers.
Ask a few questions for each canon file, and stop when the operator has nothing more to say.

The agent's limit is the reason for the order below.
An agent writes quickly, so it is tempted to draft canon and ask for approval, and the first wording the operator sees tends to become the operator's answer.
The operator's limit is that much of their judgment is used without being stated, and some of it forms only when they are asked.
So the agent asks first, from real cases, and drafts only from the operator's own words.

## Prepare before asking

Read what the project already records before you ask anything: commit history, merged and rejected pull requests, closed issues, decision records, changelogs, and existing documents.
Build each question around a specific case you found there, so the question is easy to answer.
The record shows what happened.
The operator supplies the reasons, which the record usually lacks.

Do not read every issue and pull request.
Find decision points with a targeted search, and ask the operator how to find them.
Offer these routes:

- The operator names a few pull requests or issues where important decisions were discussed.
- With the operator's permission, you use the project's forge tools, e.g., `gh`, to search for words that tend to mark a decision, such as "instead of", "rather than", "decided", "won't", "trade-off", and "revert", and for changes closed without merging.
- You search the Git history in the same targeted way, e.g., for reverts and for commit messages that use those words.

A broad, open question is the fallback for when the record has nothing to point at, e.g., a new project with no history.
Then build the question from the operator's request instead of asking "what is your vision?".

Each question below is a template.
Fill the angle brackets with the case you found before you ask.
The method named after each question is where it comes from, and the arrow says what the answer tends to produce.

## Questions for the vision

Ask about purpose, the users, the people the project affects without using it directly, the outcomes that matter, and what the project chooses not to do.
A non-goal is something a reasonable user might expect, which separates it from a goal stated in the negative.

1. "The first commit and the README say this project started to \<purpose found>.
   What was happening when you decided to build it?" Method: the [switch interview](https://jobstobedone.org/switch-interview/) of Bob Moesta, which walks backward through one real event.
   Produces: purpose.
1. "\<Issue or discussion> shows someone using \<feature> to \<task>.
   What were they doing before this existed?" Method: the advice in Rob Fitzpatrick's [The Mom Test](https://www.momtestbook.com/) to ask about specifics in the past instead of opinions about the future, and the switch interview.
   Produces: users and outcomes.
1. "\<Issue> asked for \<thing a reasonable user might expect>, and nothing in the project does it.
   Is that a decision?" Method: non-goals in Malte Ubl's [Design Docs at Google](https://www.industrialempathy.com/posts/design-docs-at-google/) and the [no-gos](https://basecamp.com/shapeup/1.5-chapter-06) of Shape Up.
   Produces: non-goals.
1. "\<Issue or pull request> asked for \<change>, and it was closed without merging.
   What made you say no?" Method: mining decisions from the project's record, with the specific past case of The Mom Test.
   Produces: non-goals and principle candidates.

Also ask who is affected without using the project directly, e.g., people who receive its output or maintain what depends on it.
Build that question from a case in the record, as above.

## Walk through a real decision

Ask the operator to walk through one or two real past decisions, such as a pull request that went through several rounds before it merged.
Choose them from the record, and let the operator choose instead when they prefer.
The walkthrough follows the order of the [Critical Decision Method](https://doi.org/10.1109/21.31053), in a light version for one operator and a few minutes: the story, a read-back, probes, and a "what if".

1. "\<Pull request> went through several rounds before it merged.
   Walk me through how it reached its final shape." Listen with few interruptions.
   Then read the story back, in the operator's words, with the decision points marked, and ask what you got wrong.
   Method: Critical Decision Method, first two passes.
   Produces: principle candidates.
1. "At that point, what options did you have, and what did you notice that pushed you toward this one?" Method: Critical Decision Method, probes for cues and options.
   Produces: principle candidates.
1. "What would have had to be different for you to choose the other option?" Method: Critical Decision Method, the "what if" pass.
   Produces: the limits of a principle, or an invariant candidate when the answer is "nothing".
1. "Why did that matter?" asked at most twice, and "What did you give up, and why was that the right loss?" Stop asking when the answer names an outcome the vision already holds.
   Method: laddering, from Reynolds and Gutman, with the single decision's cost from the Y-statement in Zdun, Capilla, Tran, and Zimmermann's [Sustainable Architectural Design Decisions](https://doi.org/10.1109/MS.2013.97).
   Produces: a link from a principle to the vision, and the cost that shows the real preference.

Then use these to find more candidates, one at a time, each built around a case in the record:

1. "In \<review>, you asked a contributor to change \<thing>.
   What would a new contributor or an agent get wrong here that you'd catch right away?" Method: the knowledge audit in Militello and Hutton's [Applied Cognitive Task Analysis](https://doi.org/10.1080/001401398186108), which asks why a task is hard for someone inexperienced.
   Produces: invariant or principle candidates.
1. "\<Commit> reverted \<change>.
   What did it break?" Method: Critical Decision Method, past behavior.
   Produces: invariant candidates.
1. "In \<pull request>, you chose \<A> over \<B>.
   Is that a reason you'd still give, or was it specific to that moment?" Show the record, not a drafted rule.
   Method: mining decisions from the record, with the limits of self-explanation described in Nisbett and Wilson's [Telling more than we can know](https://doi.org/10.1037/0033-295X.84.3.231).
   Produces: a separation of a standing principle from a one-off choice.
1. Optional: "Of \<three pull requests>, which two are alike, and how does the third differ?" Choose the three from the record.
   Method: one comparison from George Kelly's repertory grid, without the full grid or its ratings.
   Produces: a principle phrased as a ranking.

## Sort what comes out

Sort each statement the operator gives you with the same two tests.
Use the wording of the opening text in `docs/design/principles.md` and `docs/design/invariants.md` when the project's canon has it, and otherwise use the tests as written here.

**The acceptable-opposite test.** A principle has an opposite that a reasonable project could prefer, so it says which of two good things wins.
It reads as a ranking, e.g., "clear over clever", not as a single value word.
A statement whose opposite no project would choose, e.g., "write correct code", is a platitude.
Ask what the statement costs, and record the preference the cost shows as a ranking.

**The floor question.** Ask: "Is there any gain that would make you accept breaking this?" If the operator would not trade the rule for any gain, and a reviewer can tell whether a change breaks it, it is an invariant.
If the operator would trade it under some pressure, it is a principle, however firmly the operator holds it.

The test filters platitudes, and it does not by itself separate a principle from an invariant.
Many invariants have an opposite another project could reasonably choose.
A stable public interface is wrong for an early prototype and right for a library many projects depend on.
What makes a rule an invariant is the floor question and that a reviewer can check it.

Anything that fits neither test needs more work.
Ask one more question about a real case, or leave the statement out until a decision supports it.

## How to ask

- Ask for the operator's own words first, and use those words when you write.
- Ask about real cases before hypothetical ones.
  People describe themselves as who they want to be, so an answer about a real decision counts for more than a statement about the future.
- Show no draft before the operator answers.
  A question that names what happened is not a draft, because it leaves the reason to the operator.
- Read back as a choice between alternatives, e.g., "Is it A, or is it B?", instead of asking "does this look right?", because agreeing is easier than disagreeing, especially with an interviewer present.
  Offer the alternatives in the operator's terms and in their natural order, and give a recommendation separately only when the operator asks for one.
- Keep each question short, one at a time, and let the operator skip it.

## How to treat the answers

- A stated reason is a hypothesis.
  People explain their choices with theories that sound right, so check the reason against the cues and options in the actual decision and against other decisions the operator made.
- A principle stated only in general terms is an aspiration until a past decision supports it.
  Record it only with a decision to point to, or leave it out for now.
- A choice specific to one moment stays on the item or proposal it came from, and does not become canon.
- Write canon only from the operator's words, in the form the tests above give, and present it as a proposal for the operator to accept.
  Do not add a value, a ranking, or a rule the operator did not state.
