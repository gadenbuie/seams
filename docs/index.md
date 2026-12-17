---
title: seams
description: Keep the decisions you make with coding agents in the project, where the next person or agent can use them.
---

<div class="home">
<header class="home-hero">
<h1 id="seams" class="home-wordmark">seams<svg class="home-stitch" viewBox="0 0 220 12" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M-213 6 H 217" fill="none" stroke-linecap="round" stroke-width="3" stroke-dasharray="7 5"/></svg></h1>
<div>
<p class="home-lede">When the chat ends, what does <em>your project</em> remember?</p>
<p>seams is a set of Markdown conventions and skills for coding agents. Your agents keep the decisions you make together in the project, where the next person or agent can use them.</p>
<div class="home-actions"><a class="home-button-primary" href="guide.md">Try it on a plan</a><a href="guide/setup.md">Set up seams</a></div>
</div>
</header>
<section class="home-problem">
<h2 id="didnt-we-just-decide-that">“Didn’t we <em>just</em> decide that?”</h2>
<div><p>You spend an hour planning a change with your agent. You say “okay, go!” The first question back is one you thought you’d settled. Later, in the diff, you find a decision you wish the agent had asked you about.</p>
<p>A plan can record every choice you made and still leave you as the only person who knows how to make the next one.</p></div>
</section>
<fieldset class="home-flow">
<legend>Follow one decision through an example based on the seams updater</legend>
<div class="home-division">
<span>You and your agent</span><span>Agents working from the plan</span>
<svg viewBox="0 0 1000 80" preserveAspectRatio="none" aria-hidden="true" focusable="false">
<path class="home-intent" d="M0 0H1000V12C690 12 620 12 500 40S310 68 0 68Z"/>
<path class="home-work" d="M0 80H1000V12C690 12 620 12 500 40S310 68 0 68Z"/>
<path class="home-handoff" d="M0 68C310 68 380 68 500 40S690 12 1000 12" vector-effect="non-scaling-stroke"/>
</svg>
</div>
<input type="radio" name="stage" id="stage-design" aria-controls="design-example"><label for="stage-design">Design</label>
<input type="radio" name="stage" id="stage-plan" aria-controls="plan-example" checked><label for="stage-plan">Plan</label>
<input type="radio" name="stage" id="stage-implement" aria-controls="implement-example"><label for="stage-implement">Implement</label>
<input type="radio" name="stage" id="stage-review" aria-controls="review-example"><label for="stage-review">Review</label>
<div class="home-example" id="design-example">
<div><h2>What would I be agreeing to?</h2><p>Decide what to build before getting into how to build it.</p></div>
<div class="home-record"><strong>Example proposal</strong><p>“Let people update the files we installed without losing their edits. We’ll leave merging their changes for later.”</p></div>
</div>
<div class="home-example" id="plan-example">
<div><h2>What does “update” mean?</h2><p>Check the agent’s <a href="guide/work.md">read-back</a> before it writes the tasks.</p></div>
<div class="home-record"><strong>Example read-back</strong><p>“I’ll update the files we installed. If you’ve edited one, I’ll leave it alone and tell you what I skipped.”</p></div>
</div>
<div class="home-example" id="implement-example">
<div><h2>What can I delegate?</h2><p>Once you’ve decided the behavior, a faster, cheaper model can write the test.</p></div>
<div class="home-record"><strong>Example work item</strong><p>“Install two files. Edit one. Run the update. Check that only the untouched file changed and the report names the other one.”</p></div>
</div>
<div class="home-example" id="review-example">
<div><h2>What did we learn?</h2><p>A reviewer checks the work against the proposal. You try it and notice a case you missed.</p></div>
<div class="home-record"><strong>Example question for you</strong><p>“We can’t tell who wrote some older files. Should we skip those too, even if that leaves more work for you?”</p></div>
</div>
<div class="home-return">
<svg viewBox="0 0 800 45" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M798 2 V14 Q798 36 776 36 H24 Q2 36 2 14 V2" vector-effect="non-scaling-stroke"/></svg>
<span>A principle the agent might suggest</span>
</div>
</fieldset>
<div class="home-principle">
<p>“When in doubt, preserve the user’s work.”</p>
<p>If you accept that principle, the next person writing an <em>uninstaller</em> has a reason to keep files you edited. You never had to discuss an uninstaller.</p>
</div>
<section class="home-why">
<h2 id="your-project-already-remembers">Your project already remembers.</h2>
<div>
<p>Git remembers what changed. Tests record what you expect. Your docs explain how things work. A teammate taking over tomorrow needs to know which decisions still stand, too.</p>
<p>With coding agents, that handover happens every time you start a fresh session.</p>
<p>A <strong>seam</strong> is a boundary where you decide what carries over. “Leave this file alone” belongs on one issue. A principle that should guide every change belongs with the project’s design.</p>
<details><summary>How do agents keep that up to date?</summary>
<p>The skills tell agents to check the rules before asking you, record your answer on the work item, and update the docs with the code. They can suggest a new rule, but only you can accept it.</p>
<p><a href="guide/decisions.md">See where each decision lives</a></p></details>
<p><a href="guide/handover.md">See what a new maintainer inherits</a></p>
</div>
</section>
<section class="home-start" id="try-it">
<div>
<h2 id="keep-your-workflow">Keep your workflow</h2>
<p>Use seams to plan work for your existing process, bring your own ready tasks, or use both halves.</p>
<p><a href="guide/setup.md">Choose a setup</a> · <a href="guide/skills.md">Browse the skills</a></p>
</div>
<div id="start-a-project">
<div class="home-copy"><code>npx @grrrck/seams init</code><button type="button" hidden>Copy command</button></div>
<p>Run this in your project and give the output to your agent. It proposes <a href="guide/decisions.md#where-the-records-live">where to keep decisions</a> before changing files.</p>
</div>
</section>
</div>
