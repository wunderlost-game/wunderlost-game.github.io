<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { api } from '#lib/api/client';
	import type { EndScreen, Puzzle, Stats } from '#lib/api/types';
	import { MESSAGES } from '#lib/game/play';
	import { answeredLine, streakLine } from '#lib/game/start';
	import { formatDate } from '#lib/game/time';
	import Countdown from '#lib/ui/Countdown.svelte';
	import EndScreenView from '#lib/ui/end/EndScreen.svelte';
	import StartGlobe from '#lib/ui/StartGlobe.svelte';

	type Home =
		| { kind: 'loading' }
		| { kind: 'failed' }
		| { kind: 'empty' }
		| { kind: 'ready'; puzzle: Puzzle; stats: Stats | null; end: EndScreen | null };

	let home = $state<Home>({ kind: 'loading' });

	/** At idle time after the first paint, the MapLibre library and the map files load, so question 1 shows its map at once. */
	function warmMap() {
		const run = () => void import('#lib/ui/WorldMap.svelte').then((m) => m.preloadMap()).catch(() => {});
		if ('requestIdleCallback' in window) requestIdleCallback(run);
		else setTimeout(run, 200);
	}

	async function load() {
		home = { kind: 'loading' };
		// The stats load with the puzzle, so the start screen waits for one round trip only.
		const stats = api.getMyStats();
		// A failed puzzle call must not leave an unhandled error from the stats.
		stats.catch(() => {});
		try {
			const puzzle = await api.getPuzzle();
			if (!puzzle) {
				home = { kind: 'empty' };
				return;
			}
			if (!puzzle.questions.every((q) => q.reveal)) {
				// A stats error only hides the streak line.
				home = { kind: 'ready', puzzle, stats: await stats.catch(() => null), end: null };
				warmMap();
				return;
			}
			// Without get_end_screen (an error, or a database without the migration), the end screen shows without F2, G1 and H1.
			const [mine, end] = await Promise.all([
				stats,
				api.getEndScreen().catch((error: unknown) => {
					console.error(error);
					return null;
				})
			]);
			home = { kind: 'ready', puzzle, stats: mine, end };
		} catch (error) {
			console.error(error);
			home = { kind: 'failed' };
		}
	}

	onMount(load);
</script>

<svelte:head><title>Wunderlost</title></svelte:head>

{#if home.kind === 'loading'}
	<p class="muted">Wait for today's puzzle.</p>
{:else if home.kind === 'failed'}
	<p class="message" role="alert">{MESSAGES.offline}</p>
	<p><button class="button" onclick={load}>Retry</button></p>
{:else if home.kind === 'empty'}
	<p class="message">{MESSAGES.empty}</p>
	<!-- Each load replaces `home`, so the key mounts a new countdown after a reload. -->
	<p>The next puzzle starts in {#key home}<Countdown onzero={load} />{/key}</p>
{:else}
	{@const puzzle = home.puzzle}
	{#if puzzle.questions.every((q) => q.reveal) && home.stats}
		<!-- Each load replaces `home`, so the key mounts a new end screen (and countdown) after a reload. -->
		{#key home}<EndScreenView {puzzle} stats={home.stats} end={home.end} onzero={load} getMonth={api.getMyMonth} boardsApi={api} />{/key}
	{:else}
		{@const answered = puzzle.questions.filter((q) => q.reveal).length}
		{@const streak = streakLine(home.stats)}
		{@const progress = answeredLine(answered, puzzle.questions.length)}
		<section class="start">
			<StartGlobe />
			<h1>Puzzle #{puzzle.number}</h1>
			<p class="muted">{formatDate(puzzle.date)} · {puzzle.questions.length} questions</p>
			{#if streak}<p class="muted">{streak}</p>{/if}
			<div class="go">
				{#if progress}<p>{progress}</p>{/if}
				<a class="button primary" href={resolve('/play')}>{answered ? 'Continue' : 'Play'}</a>
			</div>
			<p><a href={resolve('/how-to-play')}>How to play</a></p>
		</section>
	{/if}
{/if}

<style>
	.start {
		display: grid;
		justify-items: center;
		gap: 0.4rem;
		text-align: center;
	}

	.start p,
	h1 {
		margin: 0;
	}

	.go {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		width: 100%;
		margin-top: 0.8rem;
	}

	.go .button {
		width: 100%;
		box-sizing: border-box;
	}
</style>
