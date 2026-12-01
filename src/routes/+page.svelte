<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { api } from '#lib/api/client';
	import type { EndScreen, Puzzle, Stats } from '#lib/api/types';
	import { NUMERALS, firstView } from '#lib/game/end';
	import { MESSAGES } from '#lib/game/play';
	import { START_STAMP_KEY, newPlayer, premise, startLon, streakLine } from '#lib/game/start';
	import { formatDate } from '#lib/game/time';
	import Countdown from '#lib/ui/Countdown.svelte';
	import EndScreenView from '#lib/ui/end/EndScreen.svelte';
	import { playStamps } from '#lib/ui/end/stamp';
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

	/** Layout B (item J): two columns from 60rem. Read before the first render, so the stamps see the final layout. */
	const wideQuery = typeof matchMedia === 'undefined' ? null : matchMedia('(min-width: 60rem)');
	let wide = $state(wideQuery?.matches ?? false);
	onMount(() => {
		const update = () => (wide = wideQuery?.matches ?? false);
		wideQuery?.addEventListener('change', update);
		return () => wideQuery?.removeEventListener('change', update);
	});

	/** The end screen: all questions answered, with the stats. */
	const done = $derived(home.kind === 'ready' && home.puzzle.questions.every((q) => q.reveal) && !!home.stats);
	let root = $state<HTMLElement>();
	let stamped = false;
	// M1 (item J): the start screen stamps in once a day (its own key), and not with reduced motion. As on the end screen.
	$effect(() => {
		if (home.kind !== 'ready' || done || !root || stamped) return;
		stamped = true;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		if (!firstView(home.puzzle.date, () => localStorage, START_STAMP_KEY)) return;
		return playStamps(root, 0, () => {});
	});

	/** The rhumb lines round the globe on a wide screen: 32 lines from the centre. Every 4th line is solid. */
	const RHUMBS = Array.from({ length: 32 }, (_, i) => [1200 * Math.sin((i * Math.PI) / 16), -1200 * Math.cos((i * Math.PI) / 16)]);
	let cellWidth = $state(0);
</script>

<svelte:head><title>Wunderlost</title></svelte:head>

{#if home.kind === 'ready' && done}
	<!-- Each load replaces `home`, so the key mounts a new end screen (and countdown) after a reload. -->
	{#key home}<EndScreenView puzzle={home.puzzle} stats={home.stats} end={home.end} onzero={load} getMonth={api.getMyMonth} boardsApi={api} />{/key}
{:else}
	<!-- Item J (owner picks B, M1-M4, M6 and H1, 2026-12-01): the globe and the title above, the seals and Play below on a phone;
	     the globe on rhumb lines and a cartouche from 60rem. The loading, failed and empty states use the same frame, so the
	     globe does not move. The cartouche comes first in the page: the first heading and the first Tab stop are the puzzle. -->
	<section class="start start-b" class:wide bind:this={root}>
		<div class="cart plate">
			{#if home.kind === 'ready'}
				{@const puzzle = home.puzzle}
				{@const answered = puzzle.questions.filter((q) => q.reveal).length}
				{@const streak = streakLine(home.stats)}
				{#if wide}<p class="eyebrow" data-stamp>Today's voyage</p>{/if}
				<div class="tb">
					<h1 data-stamp>Puzzle #{puzzle.number}</h1>
					<p class="muted" data-stamp>{formatDate(puzzle.date)} · {puzzle.questions.length} question{puzzle.questions.length === 1 ? '' : 's'}</p>
					{#if streak}
						<p class="streak" data-stamp>
							<svg viewBox="0 0 26 26" aria-hidden="true">
								<circle cx="13" cy="13" r="11" class="seal" />
								<circle cx="13" cy="13" r="8" class="ring" />
								<path d="M13 6l2 5h5l-4 3 1.6 5L13 16l-4.6 3L10 14 6 11h5z" class="star" />
							</svg>
							{streak}
						</p>
					{/if}
				</div>
				{#if wide}<span class="rule"></span>{/if}
				<div class="lower">
					<!-- M3: a seal for each question, filled when it is answered. -->
					<div class="seals" role="img" aria-label="{answered} of {puzzle.questions.length} questions answered">
						{#each puzzle.questions as q (q.question)}
							<span class="seal" class:full={!!q.reveal} aria-hidden="true" data-stamp data-gilt={q.reveal ? '' : undefined}
								>{NUMERALS[q.question - 1] ?? q.question}</span
							>
						{/each}
					</div>
					<a class="button primary play" href={resolve('/play')} data-stamp>{answered ? 'Continue' : 'Play'}</a>
					<!-- H1: only a new player sees the premise and the link. The footer has "How to play" for all. -->
					{#if newPlayer(home.stats, answered)}
						<p class="premise" data-stamp>{premise(puzzle.questions.length)} <a href={resolve('/how-to-play')}>How to play</a></p>
					{/if}
				</div>
			{:else if home.kind === 'loading'}
				<div class="tb"><p class="muted" role="status">Charting today's puzzle…</p></div>
				<div class="lower"></div>
			{:else if home.kind === 'failed'}
				<div class="tb"><p class="message" role="alert">{MESSAGES.offline}</p></div>
				<div class="lower"><button class="button" onclick={load}>Retry</button></div>
			{:else}
				<div class="tb"><p class="message">{MESSAGES.empty}</p></div>
				<!-- Each load replaces `home`, so the key mounts a new countdown after a reload. -->
				<div class="lower"><p>The next puzzle starts in {#key home}<Countdown onzero={load} />{/key}</p></div>
			{/if}
		</div>
		<div class="globe-cell" bind:clientWidth={cellWidth}>
			{#if wide}
				<svg class="rhumb" viewBox="-1200 -1200 2400 2400" aria-hidden="true">
					{#each RHUMBS as [x, y], i (i)}<line x1="0" y1="0" x2={x} y2={y} class:dash={i % 4 !== 0} />{/each}
					<circle r={0.62 * cellWidth} />
				</svg>
			{/if}
			<StartGlobe startLon={home.kind === 'ready' ? startLon(home.puzzle.number) : home.kind === 'loading' ? null : 10} />
		</div>
	</section>
{/if}

<style>
	/* Under 60rem: the globe and the title above, the seals and Play below, with equal free space round the two groups. The
	   title and the lower group keep their height in each state, so the globe does not move when the puzzle comes. */
	.start {
		/* At least 9rem: in a low window (a phone on its side) main scrolls, and the globe keeps a usable size. */
		--globe-size: max(9rem, min(100%, 50dvh, calc(100dvh - 30rem)));
		display: grid;
		grid-template:
			'.' minmax(0, 1fr)
			'globe' auto
			'tb' auto
			'.' minmax(0, 1fr)
			'lower' auto
			'.' minmax(0, 1fr)
			/ minmax(0, 1fr);
		justify-items: center;
		min-height: 100%;
		text-align: center;
	}

	.start p,
	h1 {
		margin: 0;
	}

	/* On a phone the cartouche is not a box: its parts go in the grid of the screen. */
	.cart {
		display: contents;
	}

	.tb {
		grid-area: tb;
		display: grid;
		align-content: start;
		justify-items: center;
		gap: 0.3rem;
		min-height: 7.5rem;
		padding-top: 0.6rem;
	}

	h1 {
		font-size: 2.5rem;
	}

	/* The box keeps room for the premise line of a new player. Its parts go to the bottom: Play is near the thumb. */
	.lower {
		grid-area: lower;
		display: grid;
		align-content: end;
		justify-items: center;
		gap: 0.75rem;
		width: 100%;
		max-width: 20rem;
		min-height: 10.5rem;
	}

	.globe-cell {
		grid-area: globe;
		position: relative;
		width: 100%;
	}

	/* The streak is the best news of a returning player: in ink, with a small seal. */
	.streak {
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}

	.streak svg {
		width: 1.25rem;
		height: 1.25rem;
	}

	.streak .seal {
		fill: var(--pick-seal);
	}

	.streak .ring {
		fill: none;
		stroke: var(--on-wax);
		stroke-width: 1;
	}

	.streak .star {
		fill: var(--on-wax);
	}

	/* M3: the question seals. An empty seal is a dashed ring; an answered seal is red wax. */
	.seals {
		display: flex;
		justify-content: center;
		gap: 0.6rem;
	}

	.seals .seal {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 50%;
		font: 400 0.9rem/1 var(--font-display);
		border: 1.5px dashed var(--faded);
		color: var(--faded);
	}

	.seals .seal.full {
		border: 0;
		background: radial-gradient(circle at 35% 30%, #a8322b, var(--wax) 55%, var(--wax-deep));
		box-shadow:
			0 0 0 2px rgb(140 29 24 / 0.25),
			0 2px 4px rgb(43 31 22 / 0.4);
		color: var(--on-wax);
	}

	.play {
		width: 100%;
		box-sizing: border-box;
		transition:
			transform 120ms ease-out,
			box-shadow 120ms ease-out,
			background 120ms;
	}

	/* M6: Play rises a little under the mouse and goes down when pressed. */
	.play:hover {
		transform: translateY(-2px);
		box-shadow:
			inset 0 1px 0 rgb(255 236 210 / 0.25),
			0 8px 16px -5px rgb(43 31 22 / 0.55);
	}

	.play:active {
		transform: translateY(1px);
		background: var(--wax-deep);
		box-shadow: inset 0 2px 4px rgb(0 0 0 / 0.35);
		transition-duration: 40ms;
	}

	@media (prefers-reduced-motion: reduce) {
		.play:hover,
		.play:active {
			transform: none;
		}
	}

	.premise {
		max-width: 30ch;
		color: var(--sepia);
	}

	/* From 60rem: a large globe on rhumb lines at the left and the cartouche at the right, as a pair in the middle. */
	@media (min-width: 60rem) {
		.start {
			--globe-size: 100%;
			grid-template: 'globe cart' auto / min(40rem, 70dvh, 100% - 28.5rem) 24rem;
			align-content: center;
			align-items: center;
			justify-content: center;
			column-gap: 4.5rem;
			/* The rhumb lines go to the edges of the page and do not make it scroll. */
			overflow: clip;
		}

		.cart {
			grid-area: cart;
			/* The full 24rem column in every state, not the width of the text (main session, item J). */
			justify-self: stretch;
			display: grid;
			justify-items: center;
			gap: 0.9rem;
			padding: 2.1rem 1.9rem 1.9rem;
			/* Over the rhumb lines. */
			position: relative;
			z-index: 1;
		}

		/* In the cartouche the parts are one under the other, with no area of the phone grid. */
		.tb,
		.lower {
			grid-area: auto;
			min-height: 0;
			padding: 0;
		}

		.lower {
			align-content: start;
			max-width: none;
		}

		h1 {
			font-size: 2.75rem;
		}

		.eyebrow {
			font: 400 0.95rem/1 var(--font-display);
			letter-spacing: 0.16em;
			color: var(--sepia);
		}

		.rule {
			width: 60%;
			border-top: 3px double rgb(106 76 51 / 0.6);
		}
	}

	.rhumb {
		position: absolute;
		left: 50%;
		top: 50%;
		width: 2400px;
		height: 2400px;
		transform: translate(-50%, -50%);
		pointer-events: none;
		overflow: visible;
	}

	.rhumb line {
		stroke: var(--sepia);
		stroke-width: 1;
		opacity: 0.13;
	}

	.rhumb line.dash {
		stroke-dasharray: 6 7;
	}

	.rhumb circle {
		fill: none;
		stroke: var(--sepia);
		stroke-width: 1;
		stroke-dasharray: 2 6;
		opacity: 0.18;
	}
</style>
