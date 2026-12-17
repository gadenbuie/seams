---
title: seams
description: Decide what your coding agents build without reviewing every detail of how they’ll build it. Try seams on one feature or set it up in your project.
---

<div class="home">
<section class="home-hero">
<div>
<h1 id="seams" class="home-wordmark">seams<svg class="home-stitch" viewBox="0 0 220 12" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path d="M-213 6 H 217" fill="none" stroke-linecap="round" stroke-width="3" stroke-dasharray="7 5"/></svg></h1>
<p class="home-lede">Decide what your coding agents build without reviewing every detail of how they’ll build it.</p>
<p>seams gives you conventions for your project and skills you install in your coding agent. You agree on a proposal, your agent turns it into a plan, and you check what it understood before it starts work.</p>
<p>You keep your tracker and review tools.</p>
<div class="home-actions"><a class="home-button-primary" href="#try-it">Try it on one feature</a><a href="guide/setup.md">Set up seams</a></div>
</div>
<div class="home-story">
<h2 id="if-i-say-looks-good-what-have-i-agreed-to">If I say “looks good,” <em>what have I agreed to?</em></h2>
<p>A colleague sent me a plan they’d worked out with several models. It made a good case for adding extensions. Here are two of its 497 lines.</p>
<fieldset class="home-plan">
<legend>Two ways to review the extension plan</legend>
<input type="radio" name="review" id="original" checked><label for="original">Original plan</label>
<input type="radio" name="review" id="split"><label for="split">With seams</label>
<div class="home-lines">
<p><span>96</span><samp><b>turn.text</b>: the last assistant message's text without known tags<mark>;</mark> test with a tool call</samp></p>
<p><span>424</span><samp>Long-term goal: a simple core, with as much as possible built as extensions.</samp></p>
</div>
<div class="home-lines">
<p><span>96</span><span><strong>Proposal:</strong> Should extensions get the final reply with the tags removed?</span></p>
<p><span>96</span><span><strong>Plan:</strong> Test the text an extension receives when the assistant calls a tool before replying.</span></p>
<p><span>424</span><span><strong>Project principle:</strong> Prefer extensions to adding features to the core. Only adopt this if you want it to guide future work.</span></p>
</div>
</fieldset>
</div>
</section>
<section class="home-join">
<h2 id="theres-a-seam-at-the-semicolon">There’s a seam at the <em>semicolon.</em></h2>
<div>
<p>Everything before it tells extension authors what they can count on. Everything after it tells an implementer how to check it. I want a say in the API. I’m happy to leave the test to the agent.</p>
<p>And line 424? I might want to try one extension without making extensions the default for future work.</p>
<p>That’s where the name comes from. At each <strong>seam</strong>, where a proposal becomes a plan or a plan becomes code, you decide what carries over.</p>
<p>If I want line 424 to guide future work, I can accept it as a project principle. Otherwise the next agent has no reason to treat an old plan as a rule.</p>
</div>
</section>
<section class="home-return">
<div>
<h2 id="what-the-agent-gives-back">What the agent gives back</h2>
<p>Suppose you agree on what <code>turn.text</code> means but leave the bigger question open. Before creating work items, the planning agent gives you a short <strong>read-back</strong>:</p>
<blockquote>You’ll be able to try one extension that saves the final reply to a file. I’ll leave existing features in the core and won’t publish an API. If the extension needs access to earlier messages, I’ll stop and ask.</blockquote>
<p>That’s a good time to say, “Wait, I <em>do</em> want other people to write extensions.”</p>
</div>
<div>
<p>The <code>seams-propose</code> skill helps you weigh the options. Once you accept a direction, <code>seams-plan</code> asks you to check the read-back, then writes the work items in your tracker.</p>
<p>A fresh agent can pick up an item without the chat. It can choose where a helper lives. If it needs a decision you haven’t made about what an extension can see, it records the question and pauses that part of the work.</p>
<p>You try the extension before anyone builds a dozen more.</p>
<p><a href="guide/work.md">Follow the example</a></p>
<p><a href="guide/decisions.md">See what a fresh agent reads</a></p>
</div>
</section>
<section class="home-start" id="try-it">
<div>
<h2 id="try-it-on-one-feature">Try it on one feature</h2>
<p>Give your agent a plan you’re about to review and ask:</p>
<div class="home-copy"><p>Separate the decisions I need to make from the implementation plan. Tell me what I’ll be able to try first, what you’ll leave alone, and when you’ll stop and ask. Don’t start work yet.</p><button type="button" hidden>Copy prompt</button></div>
<p>The <a href="guide.md">guide</a> shows how to use the answer. For a clear bug fix, just ask for the fix.</p>
</div>
<div id="start-a-project">
<h2 id="set-up-seams">Set up seams</h2>
<p>Run this in your project and give the output to your agent:</p>
<div class="home-copy"><code>npx @grrrck/seams init</code><button type="button" hidden>Copy command</button></div>
<p>The command prints setup instructions and offers to install the skills at a terminal. Your agent reads the project and asks before changing its files.</p>
<p>You can keep your own implementation process with <code>--docs</code> or bring ready work to <code>--workflow</code>. The default includes both.</p>
</div>
</section>
<nav aria-label="More about seams"><a href="guide/setup.md">Setup with or without the CLI</a><a href="guide/skills.md">Skills</a><a href="supporting-ideas.md">Supporting ideas</a><a href="https://www.npmjs.com/package/@grrrck/seams">npm</a></nav>
</div>
