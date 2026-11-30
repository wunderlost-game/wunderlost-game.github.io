<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { api } from '#lib/api/client';
	import type { EndScreen, Puzzle, Stats } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { MESSAGES } from '#lib/game/play';
	import { formatDate } from '#lib/game/time';
	import Countdown from '#lib/ui/Countdown.svelte';
	import EndScreenView from '#lib/ui/end/EndScreen.svelte';

	type Home =
		| { kind: 'loading' }
		| { kind: 'failed' }
		| { kind: 'empty' }
		| { kind: 'ready'; puzzle: Puzzle; stats: Stats | null; end: EndScreen | null };

	let home = $state<Home>({ kind: 'loading' });

	async function load() {
		home = { kind: 'loading' };
		try {
			const puzzle = await api.getPuzzle();
			if (!puzzle) {
				home = { kind: 'empty' };
				return;
			}
			if (!puzzle.questions.every((q) => q.reveal)) {
				home = { kind: 'ready', puzzle, stats: null, end: null };
				return;
			}
			// Without get_end_screen (an error, or a database without the migration), the end screen shows without F2, G1 and H1.
			const [stats, end] = await Promise.all([
				api.getMyStats(),
				api.getEndScreen().catch((error: unknown) => {
					console.error(error);
					return null;
				})
			]);
			home = { kind: 'ready', puzzle, stats, end };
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
	{#if home.stats}
		<!-- Each load replaces `home`, so the key mounts a new end screen (and countdown) after a reload. -->
		{#key home}<EndScreenView {puzzle} stats={home.stats} end={home.end} onzero={load} />{/key}
	{:else}
		{@const answered = puzzle.questions.filter((q) => q.reveal).length}
		<section class="intro">
			<h1>Wunderlost #{puzzle.number}</h1>
			<p class="muted">{formatDate(puzzle.date)}</p>
		</section>
		<ol class="today">
			{#each puzzle.questions as q (q.question)}
				<li>
					<span class="chip">{category(q.category).label}</span>
					{#if q.reveal}<span class="muted">done</span>{/if}
				</li>
			{/each}
		</ol>
		<p><a class="button primary" href={resolve('/play')}>{answered ? 'Continue' : 'Play'}</a></p>
		<p><a class="button" href={resolve('/how-to-play')}>How to play</a></p>
	{/if}
{/if}

<style>
	.intro p {
		margin: 0.3rem 0;
	}

	.today {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding-left: 1.5rem;
		font-size: 1.3rem;
	}
</style>
