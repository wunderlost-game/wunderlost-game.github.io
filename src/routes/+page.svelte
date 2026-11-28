<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { api } from '#lib/api/client';
	import type { Puzzle, Stats } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { MESSAGES } from '#lib/game/play';
	import { formatScore } from '#lib/game/score';
	import { resultLines, shareText, totalScore } from '#lib/game/share';
	import { formatDate } from '#lib/game/time';
	import Countdown from '#lib/ui/Countdown.svelte';
	import ShareBox from '#lib/ui/ShareBox.svelte';

	type Home =
		| { kind: 'loading' }
		| { kind: 'failed' }
		| { kind: 'empty' }
		| { kind: 'ready'; puzzle: Puzzle; stats: Stats | null };

	let home = $state<Home>({ kind: 'loading' });

	async function load() {
		home = { kind: 'loading' };
		try {
			const puzzle = await api.getPuzzle();
			if (!puzzle) {
				home = { kind: 'empty' };
				return;
			}
			const finished = puzzle.questions.every((q) => q.reveal);
			home = { kind: 'ready', puzzle, stats: finished ? await api.getMyStats() : null };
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
	<section class="intro">
		<h1>Wunderlost #{puzzle.number}</h1>
		<p class="muted">{formatDate(puzzle.date)}</p>
	</section>

	{#if home.stats}
		<section class="results">
			<p class="total display">{formatScore(totalScore(puzzle))} <span class="muted">points</span></p>
			<table>
				<tbody>
					{#each resultLines(puzzle) as line, i (i)}
						<tr>
							<th scope="row">{line.label}</th>
							<td>
								{#each [...line.marks] as mark, j (j)}<span class={mark === '✓' ? 'ok' : 'bad'}
										>{mark}</span
									>{/each}
							</td>
							<td>{line.multiplier}</td>
							<td class="num">{formatScore(line.score)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			<ShareBox text={shareText(puzzle)} />
			<p>Streak: {home.stats.currentStreak} · Best streak: {home.stats.bestStreak}</p>
			<p>The next puzzle starts in {#key home}<Countdown onzero={load} />{/key}</p>
		</section>
	{:else}
		{@const answered = puzzle.questions.filter((q) => q.reveal).length}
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
	.intro p,
	.results p {
		margin: 0.3rem 0;
	}

	.total {
		font-size: 3rem;
	}

	table {
		border-collapse: collapse;
		font-size: 1.2rem;
	}

	th,
	td {
		padding: 0.2rem 0.8rem 0.2rem 0;
		text-align: left;
	}

	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.today {
		display: grid;
		gap: 0.5rem;
		margin: 0;
		padding-left: 1.5rem;
		font-size: 1.3rem;
	}
</style>
