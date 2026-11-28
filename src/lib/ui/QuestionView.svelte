<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { PuzzleQuestion } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { addPick, canLockIn, removePick, togglePick } from '#lib/game/picks';
	import { scoreHint } from '#lib/game/score';
	import CountrySearch from './CountrySearch.svelte';
	import PickSlots from './PickSlots.svelte';
	import WorldMap from './WorldMap.svelte';

	let {
		question,
		picks,
		busy,
		message,
		canRetry,
		onchange,
		onlockin,
		onretry
	}: {
		question: PuzzleQuestion;
		picks: string[];
		busy: boolean;
		message: string | null;
		canRetry: boolean;
		onchange: (picks: string[]) => void;
		onlockin: () => void;
		onretry: () => void;
	} = $props();

	let heading: HTMLHeadingElement;
	// A new screen moves focus here, so a screen reader reads the new question.
	onMount(() => heading.focus());
</script>

<WorldMap picked={picks} onpick={(code) => onchange(togglePick(picks, code))}>
	{#snippet top()}
		<header>
			<a class="home hand" href={resolve('/')}>Wunderlost</a>
			<span class="chip">{category(question.category).label}</span>
			<span class="muted">Question {question.question} of 3</span>
		</header>
		<h1 tabindex="-1" bind:this={heading}>{question.prompt}</h1>
	{/snippet}
	{#snippet bottom()}
		<div class="row">
			<CountrySearch {picks} onpick={(code) => onchange(addPick(picks, code))} />
			<button class="button primary" onclick={onlockin} disabled={busy || !canLockIn(picks)}>
				{busy ? 'Locking in…' : 'Lock in'}
			</button>
		</div>
		<PickSlots {picks} onremove={(code) => onchange(removePick(picks, code))} />
		<p class="muted hint">{scoreHint(picks.length)}</p>
		{#if message}
			<div class="message" role="alert">
				<p>{message}</p>
				{#if canRetry}
					<button class="button" onclick={onretry} disabled={busy}>Retry</button>
				{/if}
			</div>
		{/if}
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
		text-decoration: none;
	}

	h1 {
		font-size: 1.8rem;
	}

	.row {
		display: flex;
		align-items: end;
		gap: 0.5rem;
	}

	.hint {
		margin: 0;
		font-size: 1rem;
	}

	/* On a narrow screen a hint can take 2 lines. The space stays the same, so the map does not move. */
	@media (max-width: 40rem) {
		.hint {
			min-height: 2lh;
		}
	}

	.message p {
		margin: 0 0 0.4rem;
	}
</style>
