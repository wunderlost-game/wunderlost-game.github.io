<script lang="ts">
	import type { PuzzleQuestion } from '#lib/api/types';
	import { addPick, canLockIn, removePick, slotCount, togglePick } from '#lib/game/picks';
	import { scoreHint } from '#lib/game/score';
	import { pickCue, play } from '#lib/game/sound';
	import CountrySearch from './CountrySearch.svelte';
	import PickSlots from './PickSlots.svelte';
	import QuestionHead from './QuestionHead.svelte';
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
		// A new pick sounds like a pencil while its hatch draws, and a removed pick like an eraser: both start at the tap (item N).
		if (cue) play(cue);
		onchange(next);
	}

	function lockIn() {
		play('lock');
		onlockin();
	}
</script>

<MapPanel picked={picks} onpick={(code) => change(togglePick(picks, code))}>
	{#snippet head()}
		<QuestionHead {question} {total} {late} bind:heading />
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
