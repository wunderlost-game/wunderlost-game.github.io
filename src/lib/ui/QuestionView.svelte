<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PuzzleQuestion } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { addPick, canLockIn, removePick, slotCount, togglePick } from '#lib/game/picks';
	import { scoreHint } from '#lib/game/score';
	import { PIN_HIT, pickCue, play } from '#lib/game/sound';
	import CountrySearch from './CountrySearch.svelte';
	import PickSlots from './PickSlots.svelte';
	import Prompt from './Prompt.svelte';
	import MapPanel from './MapPanel.svelte';

	let {
		question,
		total,
		picks,
		busy,
		message,
		canRetry,
		onchange,
		onlockin,
		onretry,
		late = null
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
		/** The "Late voyage" line of a past day (plan 2026-11-30-past-days), or null. */
		late?: string | null;
	} = $props();

	let heading = $state<HTMLHeadingElement>();
	// A new screen moves focus here, so a screen reader reads the new question. The map of the day shows the heading after the view starts.
	$effect(() => heading?.focus());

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

<MapPanel picked={picks} onpick={(code) => change(togglePick(picks, code))}>
	{#snippet head()}
		{#if late}<p class="late">{late}</p>{/if}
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
		{@render problem()}
		{@render lockButton()}
	{/snippet}
	{#snippet bar(open: () => void)}
		<!-- The closed picks box: the player picks on the map and can lock in. A tap on the count opens the box. -->
		<div class="bar">
			<button class="count" onclick={open}>
				{picks.length} of {slotCount(picks)} picked<span class="sr-only">. Show the picks.</span>
			</button>
			{@render lockButton()}
		</div>
		{@render problem()}
	{/snippet}
</MapPanel>

{#snippet problem()}
	{#if message}
		<div class="message" role="alert">
			<p>{message}</p>
			{#if canRetry}
				<button class="button" onclick={onretry} disabled={busy}>Retry</button>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet lockButton()}
	<button class="button primary" onclick={lockIn} disabled={busy || !canLockIn(picks)} aria-busy={busy}>
		{busy ? 'Lock in…' : 'Lock in'}
	</button>
{/snippet}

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

	.bar {
		display: flex;
		gap: 0.8rem;
		align-items: center;
	}

	/* The whole count is a tap target that opens the box (at least 44 px high). */
	.count {
		flex: 1;
		min-height: 44px;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: var(--ink);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.count:focus-visible {
		outline: 2px solid var(--blue);
		outline-offset: 2px;
	}

	.bar :global(.button.primary) {
		flex: none;
	}
</style>
