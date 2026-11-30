<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { EndScreen, Month, Puzzle, Stats } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { RANKS, firstView, logEntries, rankOf } from '#lib/game/end';
	import { formatScore } from '#lib/game/score';
	import { shareText, totalScore } from '#lib/game/share';
	import { formatDate } from '#lib/game/time';
	import Countdown from '#lib/ui/Countdown.svelte';
	import Calendar from './Calendar.svelte';
	import DaysChart from './DaysChart.svelte';
	import Logbook from './Logbook.svelte';
	import OthersChart from './OthersChart.svelte';
	import ShareMenu from './ShareMenu.svelte';
	import VoyageGlobe from './VoyageGlobe.svelte';
	import { playStamps } from './stamp';

	/**
	 * Today's score screen gets stats, end, onzero and getMonth (the calendar). A past day (plan 2026-11-30-past-days) gets
	 * `past`: then it shows the score, the rank, the globe and the logbook only.
	 */
	let {
		puzzle,
		stats = null,
		end = null,
		onzero = () => {},
		getMonth = null,
		past = false
	}: {
		puzzle: Puzzle;
		stats?: Stats | null;
		end?: EndScreen | null;
		onzero?: () => void;
		getMonth?: ((month: string) => Promise<Month>) | null;
		past?: boolean;
	} = $props();

	const total = $derived(totalScore(puzzle));
	const rank = $derived(rankOf(total));
	/** The points that show now. Null: the total. */
	let shown = $state<number | null>(null);
	let root = $state<HTMLElement>();
	/**
	 * Two columns from 46rem and three from 75rem: the end screen uses the full width (owner, 2026-11-30). Read before the
	 * first render, so the stamps see the final layout.
	 */
	const queries = typeof matchMedia === 'undefined' ? [] : [matchMedia('(min-width: 46rem)'), matchMedia('(min-width: 75rem)')];
	const count = () => 1 + queries.filter((q) => q.matches).length;
	let cols = $state(count());

	onMount(() => {
		const update = () => (cols = count());
		for (const q of queries) q.addEventListener('change', update);
		return () => queries.forEach((q) => q.removeEventListener('change', update));
	});

	// E1: the end screen stamps in once a day, and not with reduced motion. The stamp key holds one date, so a past day does
	// not stamp: else today's screen stamps in again after it.
	onMount(() => {
		if (past || !root || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		if (!firstView(puzzle.date, () => localStorage)) return;
		return playStamps(root, total, (n) => (shown = n));
	});
</script>

{#snippet head()}
	<header class="head">
		<h1>Puzzle #{puzzle.number}</h1>
		<p class="muted">{formatDate(puzzle.date)}</p>
	</header>
{/snippet}

{#snippet score()}
	<p class="total display">{formatScore(shown ?? total)} <span class="muted">points</span></p>
	<!-- B1 (owner pick, 2026-11-30): the rank of the day. -->
	<div class="rank" data-stamp>
		<h2 class="sr-only">Your rank</h2>
		<p class="rank-name">
			<svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true">
				<circle cx="13" cy="13" r="11" class="seal" />
				<circle cx="13" cy="13" r="8" class="ring" />
				<path d="M13 6l2 5h5l-4 3 1.6 5L13 16l-4.6 3L10 14 6 11h5z" class="star" />
			</svg>
			{rank.name}
		</p>
		<p class="ladder muted">
			{#each RANKS as name, i (name)}{#if i > 0}{'\u00a0· '}{/if}{#if i === rank.index}<b>{name}</b>{:else}{name}{/if}{/each}
		</p>
		{#if rank.next}<p class="muted">{rank.next.need} more points to {rank.next.name}.</p>{/if}
	</div>
{/snippet}

{#snippet others()}
	{#if end}<h2 class="sr-only">All players today</h2><OthersChart {end} />{/if}
{/snippet}

{#snippet voyage()}
	<VoyageGlobe {puzzle} />
{/snippet}

{#snippet log()}
	<h2 class="sr-only">Logbook</h2>
	<Logbook entries={logEntries(puzzle)} />
{/snippet}

{#snippet share()}
	{#if !past}
		<h2 class="sr-only">Share</h2>
		<ShareMenu text={shareText(puzzle)} />
	{/if}
{/snippet}

{#snippet days()}
	{#if end && stats}
		<h2 class="sr-only">Your last {end.days.length} days</h2>
		<DaysChart days={end.days} streak={stats.currentStreak} best={stats.bestStreak} />
	{:else if stats}
		<h2 class="sr-only">Your streak</h2>
		<p>Streak: {stats.currentStreak} · Best streak: {stats.bestStreak}</p>
	{/if}
	{#if getMonth}<Calendar today={puzzle.date} {getMonth} />{/if}
{/snippet}

{#snippet next()}
	{#if past}
		<p class="muted">Days played late go in your Last 14 days. They do not change your streak.</p>
		<p><a class="button primary" href={resolve('/')}>Back to today</a></p>
	{:else}
		{@render tomorrow()}
	{/if}
{/snippet}

{#snippet tomorrow()}
	<!-- H1 (owner pick, 2026-11-30): tomorrow's five categories above the countdown. -->
	{#if end?.tomorrow.length}
		<div class="tomorrow" data-stamp>
			<h2 class="muted">Tomorrow</h2>
			<ul class="cats">
				{#each end.tomorrow as id, i (i)}<li class="chip">{category(id).label}</li>{/each}
			</ul>
		</div>
	{/if}
	<p>The next puzzle starts in <Countdown {onzero} /></p>
{/snippet}

<div class="end voyage-end" class:two={cols === 2} class:three={cols === 3} bind:this={root}>
	{#if cols === 3}
		<!-- Owner, 2026-11-30: the streak, the calendar and tomorrow on the left, the globe alone in the middle. -->
		<div class="col">{@render head()}{@render score()}{@render others()}{@render share()}{@render days()}{@render next()}</div>
		<div class="col">{@render voyage()}</div>
		<div class="col">{@render log()}</div>
	{:else if cols === 2}
		<div class="col">
			{@render head()}{@render score()}{@render others()}{@render share()}{@render days()}{@render next()}
		</div>
		<div class="col">{@render voyage()}{@render log()}</div>
	{:else}
		{@render head()}{@render score()}{@render others()}{@render voyage()}{@render log()}{@render share()}{@render days()}{@render next()}
	{/if}
</div>

<style>
	.end,
	.col {
		display: grid;
		gap: 1.1rem;
		align-content: start;
		min-width: 0;
	}

	.end.two {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1.5rem;
	}

	.end.three {
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 2rem;
	}

	/* A dashboard (owner, 2026-11-30: "no scrollbars for the whole page and only scroll bars for the components"). */
	.two > .col,
	.three > .col {
		overflow-y: auto;
		/* The stamp-in grows a part for a moment: no sideways scroll for that. */
		overflow-x: hidden;
		/* The text for screen readers (sr-only) is absolutely placed: it must scroll and clip with its column, not stick out of main. */
		position: relative;
		/* Room for the focus outline. */
		padding: 0.3rem;
		scrollbar-width: thin;
		scrollbar-color: var(--sepia) transparent;
	}

	.end p,
	h1 {
		margin: 0;
	}

	.head p {
		margin-top: 0.2rem;
	}

	.total {
		font-size: 3rem;
		line-height: 1;
		font-variant-numeric: lining-nums tabular-nums;
	}

	.rank {
		display: grid;
		gap: 0.2rem;
	}

	.rank-name {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-family: var(--font-display);
		font-size: 1.5rem;
		color: var(--pick-text);
	}

	.seal {
		fill: var(--pick-seal);
	}

	.ring {
		fill: none;
		stroke: var(--on-wax);
		stroke-width: 1;
	}

	.star {
		fill: var(--on-wax);
	}

	.ladder b {
		color: var(--ink);
	}

	.tomorrow {
		display: grid;
		gap: 0.2rem;
	}

	.tomorrow h2 {
		font: inherit;
		margin: 0;
	}

	.cats {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.9rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
