---
title: seams
description: Design software with your best model. Give faster, cheaper models specific tasks and check the result against what you agreed to build.
---

<div class="home">
<header class="home-hero">
<h1 id="seams" class="home-wordmark">seams<svg class="home-stitch" viewBox="0 0 220 12" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M-213 6 H 217" fill="none" stroke-linecap="round" stroke-width="3" stroke-dasharray="7 5"/></svg></h1>
<div>
<p class="home-lede">You want your best model’s help designing an API. Do you need it to update every call site?</p>
<p>With seams, you spend your time on design. Markdown conventions and agent skills turn your decisions into tasks a faster, cheaper model can handle and a reviewer can check.</p>
<div class="home-actions"><a class="home-button-primary" href="guide.md">Try it on one feature</a><a href="guide/setup.md">Set up seams</a></div>
</div>
</header>
<fieldset class="home-flow">
<legend>Follow one feature from design to review</legend>
<div class="home-division">
<span>You and a strong model</span><span>Agents chosen for the job</span>
<svg viewBox="0 0 1000 80" preserveAspectRatio="none" aria-hidden="true" focusable="false">
<path class="home-intent" d="M0 0H1000V12C690 12 620 12 500 40S310 68 0 68Z"/>
<path class="home-work" d="M0 80H1000V12C690 12 620 12 500 40S310 68 0 68Z"/>
<path class="home-handoff" d="M0 68C310 68 380 68 500 40S690 12 1000 12" vector-effect="non-scaling-stroke"/>
</svg>
</div>
<input type="radio" name="stage" id="stage-design"><label for="stage-design">Design</label>
<input type="radio" name="stage" id="stage-plan" checked><label for="stage-plan">Plan</label>
<input type="radio" name="stage" id="stage-implement"><label for="stage-implement">Implement</label>
<input type="radio" name="stage" id="stage-review"><label for="stage-review">Review</label>
<div class="home-example" id="design-example">
<h2>What should an extension see?</h2>
<div><p>You’re designing a chat export API. Should an extension have access to the whole conversation?</p><p><strong>Your proposal:</strong> Give one built-in extension just the final reply. Keep the API private while you try it.</p></div>
</div>
<div class="home-example" id="plan-example">
<h2>When I say <em>“okay, go!”</em> what have I agreed to?</h2>
<div><p>Before creating tasks, the planning agent checks with you:</p><blockquote>“I’ll build one extension that saves the final reply in a chat as plain text. If it needs earlier messages, I’ll stop and ask.”</blockquote></div>
</div>
<div class="home-example" id="implement-example">
<h2>Which model can do this job?</h2>
<div><p>A cheaper model can take this task from your tracker:</p><blockquote>“Save the final reply. Test with two replies and a tool call. Only the last reply should appear in the file.”</blockquote><p>If review keeps finding problems, the routing agent can move work to a stronger model.</p></div>
</div>
<div class="home-example" id="review-example">
<h2>Does the file make sense on its own?</h2>
<div><p>An independent review finds the code matches the proposal. The tests pass. You open the saved reply and can’t tell what question it answers.</p><p>Good thing you tried it before publishing the API.</p></div>
</div>
</fieldset>
<section class="home-why">
<h2 id="why-seams">Why <em>seams?</em></h2>
<div>
<p>Another agent starts a second extension. Was “only the final reply” a shortcut for the first one, or a privacy rule for <em>every</em> extension?</p>
<p>That’s a seam between one feature and the whole project. Keep the shortcut in the proposal. Put a privacy rule in the project’s invariants. Now each agent knows what you decided without having to ask again.</p>
<p><a href="guide/work.md">Follow the example</a> · <a href="guide/decisions.md">See what a fresh agent reads</a></p>
</div>
</section>
<section class="home-start" id="try-it">
<div>
<h2 id="keep-your-workflow">Keep your workflow</h2>
<p>Use seams to plan work for your existing process, or give agents ready tasks from your own tracker.</p>
<p><a href="guide/setup.md">Choose a setup</a> · <a href="guide/skills.md">Browse the skills</a></p>
</div>
<div id="start-a-project">
<div class="home-copy"><code>npx @grrrck/seams init</code><button type="button" hidden>Copy command</button></div>
<p>Give the output to your coding agent. It asks before changing project files.</p>
</div>
</section>
</div>
