<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { PuzzleQuestion } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { addPick, canLockIn, removePick, togglePick } from '#lib/game/picks';
	import { scoreHint } from '#lib/game/score';
	import { PIN_HIT, pickCue, play } from '#lib/game/sound';
	import CountrySearch from './CountrySearch.svelte';
	import PickSlots from './PickSlots.svelte';
	import Prompt from './Prompt.svelte';
	import WorldMap from './WorldMap.svelte';

	let {
		question,
		total,
		picks,
		busy,
		message,
		canRetry,
		onchange,
		onlockin,
		onretry
	}: {
		question: PuzzleQuestion;
		total: number;
		picks: string[];
		busy: boolean;
		message: string | null;
		canRetry: boolean;
		onchange: (picks: string[]) => void;
		onlockin: () => void;
		onretry: () => void;
	} = $props();

	let heading = $state<HTMLHeadingElement>();
	// A new screen moves focus here, so a screen reader reads the new question.
	onMount(() => heading?.focus());

	function change(next: string[]) {
		const cue = pickCue(picks, next);
		// A new pin knocks when it hits the map. A removed pin sounds at once.
		if (cue) play(cue, 0, cue === 'place' ? PIN_HIT : 0);
		onchange(next);
	}

	function lockIn() {
		play('lock');
		onlockin();
	}
</script>

<WorldMap picked={picks} onpick={(code) => change(togglePick(picks, code))}>
	{#snippet head()}
		<header>
			<a class="home display" href={resolve('/')}>Wunderlost</a>
			<span class="chip">{category(question.category).label}</span>
			<span class="muted">Question {question.question} of {total}</span>
		</header>
		<Prompt text={question.prompt} terms={question.terms} bind:heading />
	{/snippet}
	{#snippet body()}
		<CountrySearch {picks} onpick={(code) => change(addPick(picks, code))} />
		<PickSlots {picks} onremove={(code) => change(removePick(picks, code))} />
		<p class="muted hint">{scoreHint(picks.length)}</p>
		{#if message}
			<div class="message" role="alert">
				<p>{message}</p>
				{#if canRetry}
					<button class="button" onclick={onretry} disabled={busy}>Retry</button>
				{/if}
			</div>
		{/if}
		<button class="button primary" onclick={lockIn} disabled={busy || !canLockIn(picks)} aria-busy={busy}>
			{busy ? 'Lock in…' : 'Lock in'}
		</button>
	{/snippet}
</WorldMap>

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

	/* Stacked on a narrow screen: a smaller title leaves more room for the map. */
	:global(.stacked) .home {
		padding: 0.2rem 0;
		font-size: 1.1rem;
	}

	/* A hint can take 2 lines. The space stays the same, so the map does not move. */
	.hint {
		min-height: 2lh;
		margin: 0;
		font-size: 1rem;
	}

	.message p {
		margin: 0 0 0.4rem;
	}
</style>
