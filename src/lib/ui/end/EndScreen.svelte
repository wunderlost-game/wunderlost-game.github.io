<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { BoardsApi } from '#lib/api/game';
	import type { EndScreen, Month, Puzzle, Stats } from '#lib/api/types';
	import { FRIEND_KEY } from '#lib/game/boards';
	import { category } from '#lib/game/categories';
	import { RANKS, firstView, logEntries, rankOf } from '#lib/game/end';
	import { resultLink, shareTitle, totalScore } from '#lib/game/share';
	import Countdown from '#lib/ui/Countdown.svelte';
	import Boards from './Boards.svelte';
	import Calendar from './Calendar.svelte';
	import DaysChart from './DaysChart.svelte';
	import Logbook from './Logbook.svelte';
	import OthersChart from './OthersChart.svelte';
	import ScoreCard from './ScoreCard.svelte';
	import ShareMenu from './ShareMenu.svelte';
	import VoyageGlobe from './VoyageGlobe.svelte';
	import { playStamps } from './stamp';

	/**
	 * Today's score screen gets stats, end, onzero and getMonth (the calendar). A past day (plan 2026-11-30-past-days) gets
	 * `past`: then it shows the score, the rank, the globe and the logbook only.
	 * Today's score screen also gets boardsApi (the boards).
	 */
	let {
		puzzle,
		stats = null,
		end = null,
		onzero = () => {},
		getMonth = null,
		boardsApi = null,
		past = false
	}: {
		puzzle: Puzzle;
		stats?: Stats | null;
		end?: EndScreen | null;
		onzero?: () => void;
		getMonth?: ((month: string) => Promise<Month>) | null;
		boardsApi?: BoardsApi | null;
		past?: boolean;
	} = $props();

	const total = $derived(totalScore(puzzle));
	/** The numbers of the answered questions: the logbook has a line for each, in this order. */
	const answered = $derived(puzzle.questions.filter((q) => q.reveal).map((q) => q.question));
	/** The open line of the logbook (its index), or null. */
	let openAnswer = $state<number | null>(0);
	let globe = $state<ReturnType<typeof VoyageGlobe>>();
	/** The streak, the last days and the calendar: not on the score screen of a past day. */
	const record = $derived(!!stats || !!getMonth);
	/**
	 * The score band: the right panel shows the boards or the record, so the page does not scroll. The boards show first. The
	 * game keeps the choice in this browser.
	 */
	const SIDE_KEY = 'wunderlost-side';
	/** Read before the first render, so the panel does not change after it. A friend link shows the boards: they ask to add the friend. */
	function storedSide(): 'boards' | 'record' {
		try {
			return localStorage.getItem(SIDE_KEY) === 'record' && !localStorage.getItem(FRIEND_KEY) ? 'record' : 'boards';
		} catch {
			// No storage: the boards show first.
			return 'boards';
		}
	}
	let side = $state(storedSide());

	function pick(next: 'boards' | 'record') {
		side = next;
		try {
			localStorage.setItem(SIDE_KEY, next);
		} catch {
			// No storage: the choice is for this visit only.
		}
	}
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

<!-- Item I (owner picks T "Passage ticket" and W1 "In place of the score", 2026-12-01): the score card is the score block. It
     has the puzzle number, the date, the points and the rank (B1). -->
{#snippet card()}
	<ScoreCard {puzzle} total={shown ?? total} />
{/snippet}

<!-- Not on the card: the list of all ranks and the points to the next rank. Under the card, or beside it in the band.
     `band`: in the score band of the wide screen, with no list of all ranks (the key of the calendar has them). -->
{#snippet ranks(band = false)}
	{#if !band || rank.next}
		<div class="rank" data-stamp>
			{#if !band}
				<p class="ladder muted">
					{#each RANKS as name, i (name)}{#if i > 0}{'\u00a0· '}{/if}{#if i === rank.index}<b>{name}</b>{:else}{name}{/if}{/each}
				</p>
			{/if}
			{#if rank.next}<p class="muted">{rank.next.need} more points to {rank.next.name}.</p>{/if}
		</div>
	{/if}
{/snippet}

{#snippet others(band = false)}
	{#if end}<h2 class="sr-only">All players today</h2><OthersChart {end} row={band} />{/if}
{/snippet}

<!-- Owner, 2026-11-30: a tap on an answer in the logbook shows its question on the globe, and a question button of the globe
     opens its answer. -->
{#snippet voyage()}
	<VoyageGlobe {puzzle} bind:this={globe} first={openAnswer ? answered[openAnswer] : null} onpick={(question) => (openAnswer = answered.indexOf(question))} />
{/snippet}

{#snippet log(prompts = false)}
	<h2 class="sr-only">Logbook</h2>
	<Logbook entries={logEntries(puzzle)} {prompts} bind:open={openAnswer} onopen={(i) => globe?.show(answered[i])} />
{/snippet}

{#snippet share()}
	{#if !past}
		<h2 class="sr-only">Share</h2>
		<ShareMenu title={shareTitle(puzzle)} url={resultLink(puzzle)} />
	{/if}
{/snippet}

<!-- `title`: false where the screen shows the name "Boards" itself. -->
{#snippet social(title = true)}
	{#if boardsApi && !past}<Boards api={boardsApi} {title} />{/if}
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
		<!-- Owner pick 2 "Score band" (2026-11-30): the result of the day in a band, then the voyage and the record, then tomorrow. -->
		<div class="band plate">
			<!-- The rank lines go beside the card, so the band gets only as tall as the card (the chooser mock of W1). A past day has
			     no calendar key with the ranks, so its band keeps the list of all ranks. -->
			<div class="card">{@render card()}</div>
			{#if end}<div class="wide">{@render others(true)}{@render ranks(record)}</div>{:else if !record || rank.next}<div>{@render ranks(record)}</div>{/if}
			{#if !past}<div class="sharing">{@render share()}</div>{/if}
		</div>
		<div class="mid" class:alone={!record}>
			<section class="panel plate">
				<h2 class="title">The voyage</h2>
				<div class="pair">
					<div class="globe">{@render voyage()}</div>
					<div class="scroll">{@render log(true)}</div>
				</div>
			</section>
			{#if record}
				<section class="panel plate">
					{#if boardsApi}
						<!-- The boards and the record share this panel. The two names are buttons, as the question buttons of the globe. -->
						<div class="sides" role="group" aria-label="Show the boards or your record">
							<button type="button" class="title" aria-pressed={side === 'boards'} onclick={() => pick('boards')}>Boards</button>
							<button type="button" class="title" aria-pressed={side === 'record'} onclick={() => pick('record')}>Your record</button>
						</div>
						<div class="scroll" hidden={side !== 'boards'}>{@render social(false)}</div>
						<div class="scroll" hidden={side !== 'record'}>{@render days()}</div>
					{:else}
						<h2 class="title">Your record</h2>
						<div class="scroll">{@render days()}</div>
					{/if}
				</section>
			{/if}
		</div>
		<div class="next plate">{@render next()}</div>
	{:else if cols === 2}
		<div class="col">
			{@render card()}{@render ranks()}{@render others()}{@render share()}{@render social()}{@render days()}{@render next()}
		</div>
		<div class="col">{@render voyage()}{@render log()}</div>
	{:else}
		{@render card()}{@render ranks()}{@render others()}{@render voyage()}{@render log()}{@render share()}{@render social()}{@render days()}{@render next()}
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

	/* Owner pick 2 "Score band" (2026-11-30), from 75rem: the result of the day in a band, the voyage and the record in the
	   free height, and tomorrow in a line. */
	.end.three {
		grid-template-rows: auto minmax(0, 1fr) auto;
		gap: 0.9rem;
	}

	/* The parts keep their width. If a part does not fit (a long text at 75rem), it goes to a second line: no part covers another. */
	.band {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 1rem 2rem;
		padding: 0.8rem 1.3rem;
	}

	.band > div {
		display: grid;
		flex: none;
		gap: 0.3rem;
		min-width: 0;
	}

	/* The score card scales with its width (container units), so its cell has a set width. In a low window the card is narrower,
	   and so lower: the voyage below keeps its height. The notches of the stub show the band. */
	.band {
		--notch: var(--card);
	}

	.band .card {
		width: clamp(21rem, 42vh, 24rem);
	}

	/* The least width is that of the bars and the text of OthersChart in a row. */
	.band .wide {
		flex: 1;
		min-width: 26rem;
	}

	/* The line breaks of a flex box use the basis, so the basis is the least width. */
	.band .sharing {
		flex: 1 1 13rem;
		max-width: 17rem;
	}

	.mid {
		display: grid;
		grid-template: minmax(0, 1fr) / minmax(0, 1fr) 23rem;
		gap: 0.9rem;
		min-height: 0;
	}

	.mid.alone {
		grid-template-columns: minmax(0, 1fr);
	}

	.panel {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr);
		gap: 0.6rem;
		min-width: 0;
		min-height: 0;
		padding: 0.8rem 1.1rem 1rem;
	}

	.title {
		margin: 0;
		padding-bottom: 0.2rem;
		border-bottom: 1px solid rgb(106 76 51 / 0.35);
		color: var(--sepia);
		font: 1.05rem var(--font-display);
		letter-spacing: 0.08em;
	}

	/* The two names of the right panel are buttons: the panel shows one part at a time. 44 px high for a finger. */
	.sides {
		display: flex;
		gap: 1.4rem;
		border-bottom: 1px solid rgb(106 76 51 / 0.35);
	}

	.sides .title {
		min-height: 2.75rem;
		padding: 0 0.1rem;
		border: 0;
		border-bottom: 2px solid transparent;
		background: none;
		cursor: pointer;
	}

	.sides .title[aria-pressed='true'] {
		border-bottom-color: var(--ink);
		color: var(--ink);
	}

	/* The globe and the logbook side by side. A size container, so the globe can follow the height of the panel. */
	.pair {
		display: grid;
		grid-template: minmax(0, 1fr) / auto minmax(0, 1fr);
		gap: 1.5rem;
		min-height: 0;
		container-type: size;
	}

	/* The globe is as large as the height of the panel lets it be: 11.8rem are its buttons, its key, its caption (a line with the
	   question number and two lines for the question) and the padding (room for the focus outline and the stamp). Its column is
	   never narrower than 25.2rem (the width of its buttons with the zoom buttons before the lens ring, 2026-11-30). In a very low
	   window, or with a question of three lines, the column scrolls. */
	.globe {
		width: clamp(25.2rem, (100cqh - 11.8rem) / 0.86 + 0.6rem, 56cqw);
		min-height: 0;
		overflow: hidden auto;
		position: relative;
		padding: 0.3rem;
		scrollbar-width: thin;
		scrollbar-color: var(--sepia) transparent;
	}

	/* The box of the globe in VoyageGlobe: the canvas with its ring set. */
	.globe :global(.globe-stage) {
		width: min(100%, max(10rem, (100cqh - 11.8rem) / 0.86));
		margin-inline: auto;
	}

	.next {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.2rem 2rem;
		padding: 0.45rem 1.3rem;
	}

	.next .tomorrow {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.2rem 1rem;
	}

	/* A dashboard (owner, 2026-11-30: "no scrollbars for the whole page and only scroll bars for the components"). */
	.two > .col,
	.scroll {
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

	.end p {
		margin: 0;
	}

	.rank {
		display: grid;
		gap: 0.2rem;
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
