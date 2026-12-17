---
title: seams
description: Keep the decisions you make with coding agents in the project, where the next person or agent can use them.
---

<div class="home">
<header class="home-hero home-measure">
<div>
<h1 id="seams">When the chat ends, what does <em>your project</em> <span>remember?<svg class="home-stitch" viewBox="0 0 220 12" preserveAspectRatio="none" aria-hidden="true"><path d="M3 6 H217" fill="none" stroke-linecap="round" stroke-width="2.4" stroke-dasharray="6 6"/></svg></span></h1>
<p><strong>seams</strong> is a set of Markdown conventions and skills for coding agents. Keep the decisions you make together where the next contributor (you, your agents, or your colleagues) can use them.</p>
<div class="home-actions"><a class="home-button-primary" href="guide.md">Try it on a plan <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h14m-6-6 6 6-6 6"/></svg></a><a href="guide/setup.md">Set up seams</a></div>
</div>
<img class="home-folder" src="assets/patchwork/project.webp" alt="A patchwork project folder holds a conversation, code, and checks together." width="1360" height="1304" fetchpriority="high">
</header>
<section class="home-problem">
<div class="home-measure">
<img src="assets/patchwork/conversation.webp" alt="An ‘Okay, go!’ and a question mark joined by a tangle of thread." width="1024" height="819" loading="lazy">
<div>
<h2 id="didnt-we-just-decide-that">“Didn’t we <em>just</em> decide that?”</h2>
<p>You spend an hour planning a change with your agent. You say “okay, go!” The first question back is one you thought you’d settled. Later, in the diff, you find a decision you wish the agent had asked you about.</p>
<p>A plan can record every choice you made and still leave you as the only person who knows how to make the next one.</p>
<p><strong>seams</strong> help agents know which problems can be solved from decisions you’ve already made and which problems still need you.</p>
</div>
</div>
</section>
<section class="home-memory home-measure">
<h2 id="your-project-already-remembers">Your project <em>already</em> remembers.</h2>
<p>A teammate taking over tomorrow would look in a few familiar places. With coding agents, that handover happens every time you start a fresh session.</p>
<dl class="home-sampler">
<div><dt><img src="assets/patchwork/changes.webp" width="288" height="288" loading="lazy" alt="">Git history</dt><dd>What changed?</dd></div>
<div><dt><img src="assets/patchwork/checks.webp" width="288" height="288" loading="lazy" alt="">Tests</dt><dd>What should still work?</dd></div>
<div><dt><img src="assets/patchwork/docs.webp" width="288" height="288" loading="lazy" alt="">Documentation</dt><dd>How does it fit together?</dd></div>
<div><dt><img src="assets/patchwork/principle.webp" width="288" height="288" loading="lazy" alt="">Design principles</dt><dd>Why do it this way?</dd></div>
</dl>
<p>seams builds on the records you already keep. Its skills help agents see your vision, know what’s important, and keep documentation up-to-date.</p>
<a href="guide/decisions.md">See where each decision lives</a>
</section>
<section class="home-lesson">
<div class="home-measure">
<h2 id="what-carries-over">What carries over <em>to the next change?</em></h2>
<div class="home-choices">
<div><h3>Advice you give on one work item</h3><blockquote>“Don’t retry that call. A local file read fails the same way every time.”</blockquote></div>
<div><h3>The project’s principle</h3><blockquote>“Retry a failure from an external system. When the failure is ours, fail fast and say what broke.”</blockquote></div>
</div>
<img src="assets/patchwork/carry.webp" alt="" width="1100" height="293" loading="lazy">
<p>That’s a <strong>seam</strong>: a decision for one task becomes a principle that might guide many. Agents notice when a principle is new, changing, or out of date, and they draft it. You decide whether it stays.</p>
<p>If you keep it, whoever writes an <em>uploader</em> knows to retry a dropped connection and to stop on a file it can’t read. You never discussed an uploader.</p>
<p>Principles live in the project’s files, so git shows how they arrived and changed. Anyone can see how the project’s principles evolved.</p>
<a href="guide/handover.md">Take over a real part of seams</a>
</div>
</section>
<section class="home-process home-measure">
<h2 id="from-design-to-review">Spend your time on the decisions <em>that need you.</em></h2>
<p>Agree on what to build before you get into how to build it. The clearer the project’s vision and the principles that matter, the more precisely an agent can plan the work. You find out when a feature contradicts the vision before you agree to it.</p>
<div class="home-ribbon"><span>You and your agent</span><span>Agents working from the plan</span></div>
<ol class="home-stages">
<li><h3>Design</h3><p>Review a proposal that says what you’d be agreeing to and what can wait.</p></li>
<li><h3>Plan</h3><p>The agent tells you what it understood. You check it before the agent writes the tasks.</p></li>
<li><h3>Implement</h3><p>Agents follow the project’s rules and ask when those rules leave a big decision open.</p></li>
<li><h3>Review</h3><p>An independent reviewer checks the change. You try it and decide what’s right.</p></li>
</ol>
<p class="home-return"><span>Some contradictions only show up once work starts. Agents raise them, you decide, and the project learns.</span></p>
<details class="home-example">
<summary>See an example retry plan</summary>
<dl>
<div><dt>Vision</dt><dd>Every command finishes in a few seconds, so our users can run it in a loop.</dd></div>
<div><dt>Proposal</dt><dd>Retry a download when the connection drops. We’ll leave resuming a partial file for later.</dd></div>
<div><dt>Read-back</dt><dd>“I’ll try a dropped download again. If the server says the file is gone, I’ll stop and tell you what it said.”</dd></div>
<div><dt>Question in the work</dt><dd>“Three tries with a growing wait can take a minute. Our vision says commands finish in seconds. Should a retry wait, or give up straight away?”</dd></div>
</dl>
<a href="guide/work.md">Follow a full walkthrough</a>
</details>
</section>
<section class="home-start" id="try-it">
<div class="home-measure">
<div>
<h2 id="keep-your-workflow">Keep your workflow.</h2>
<p>Use seams for planning, implementation, or both. Keep your coding agent and tracker.</p>
<div class="home-actions"><a class="home-button-primary" href="guide.md">Try it without installing</a><a href="guide/setup.md">Choose a setup</a></div>
</div>
<div id="start-a-project">
<div class="home-copy" role="group" aria-labelledby="prompt-label">
<span id="prompt-label" class="home-prompt-label"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10a5 5 0 0 1 5 5v5a5 5 0 0 1-5 5h-7l-5 4v-4.4A5 5 0 0 1 2 13V8a5 5 0 0 1 5-5Z"/><path d="M8 10.5h.1m3.9 0h.1m3.9 0h.1" stroke-width="2.4"/></svg>Ask your agent</span>
<p>Run <code>npx @grrrck/seams init</code> to set up seams in this project. Work with me as you go, and check in with me before you move or rewrite anything.</p>
<button type="button" hidden>Copy prompt</button>
</div>
<p>Your agent proposes <a href="guide/decisions.md#where-the-records-live">where to keep decisions</a> before changing files.</p>
</div>
</div>
</section>
</div>
