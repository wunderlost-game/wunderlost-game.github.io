<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PuzzleQuestion } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import Prompt from './Prompt.svelte';

	/**
	 * The head of a question on the map screen, for the question and for its reveal: the line of a late day, the name of the
	 * game, the category, the question number and the question. `heading`: the heading of the question, for the focus.
	 */
	let {
		question,
		total,
		late = null,
		heading = $bindable()
	}: { question: PuzzleQuestion; total: number; late?: string | null; heading?: HTMLHeadingElement } = $props();
</script>

{#if late}<p class="late">{late}</p>{/if}
<header>
	<a class="home display" href={resolve('/')}>Wunderlost</a>
	<span class="chip">{category(question.category).label}</span>
	<span class="muted">Question {question.question} of {total}</span>
</header>
<Prompt text={question.prompt} terms={question.terms} bind:heading />

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 0.8rem;
	}

	.home {
		display: inline-block;
		padding: 0.6rem 0;
		color: var(--ink);
		font-size: 1.6rem;
		letter-spacing: 0.03em;
		text-decoration: none;
	}

	header .muted {
		font-size: 0.9em;
		font-style: italic;
	}

	/* On a phone (stacked), only the question shows, so the map gets the room (owner, 2026-11-30: "Make the header smaller, only
	   show the question"). The late line, the name of the game (the link to the home page), the category and the question
	   number stay for screen readers (as .sr-only in app.css). With the keyboard focus on the link, its line shows again. */
	:global(.stacked) :is(header:not(:focus-within), .late) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	:global(.stacked) .home {
		padding: 0.2rem 0;
		font-size: 1.1rem;
	}
</style>
