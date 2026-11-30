<script lang="ts">
	import type { EndScreen } from '#lib/api/types';
	import { BAND_COUNT, BAND_FROM, BAND_SIZE, bandOf, betterThan } from '#lib/game/end';
	import { formatScore } from '#lib/game/score';

	/** `row`: the bars and the text side by side (the score band of the wide screen). */
	let { end, row = false }: { end: EndScreen; row?: boolean } = $props();

	/** The bars show only from this number of players. With fewer, the line alone says enough. */
	const CHART_FROM = 5;
	const W = 320;
	const BASE = 70;
	const TALL = 60;
	const bw = W / BAND_COUNT;

	const top = $derived(Math.max(1, ...(end.bands ?? [])));
	const mine = $derived(bandOf(end.score));
	const share = $derived(betterThan(end));
	const height = (n: number) => (n / top) * TALL;
</script>

<!-- F2 (owner pick, 2026-11-30): the scores of all players today, with the player's bar marked. -->
<div class="others" class:row data-stamp>
	{#if end.bands && end.players >= CHART_FROM}
		<svg viewBox="0 -10 {W} 100" role="img" aria-label="The scores of all {end.players} players today. Your score is in the marked bar.">
			{#each end.bands as n, i (i)}
				{#if n > 0}<rect x={i * bw + 1} y={BASE - height(n)} width={bw - 2} height={height(n)} class:mine={i === mine} />{/if}
			{/each}
			<line x1="0" x2={W} y1={BASE + 0.5} y2={BASE + 0.5} />
			{#each [0, 100, 200, 300, 400, 500] as v (v)}
				<text x={((v - BAND_FROM) / BAND_SIZE) * bw} y="84">{v}</text>
			{/each}
			<text class="you" x={Math.min(W - 12, Math.max(12, mine * bw + bw / 2))} y={BASE - height(end.bands[mine]) - 5}>You</text>
		</svg>
	{/if}
	<p>
		{#if share === null}
			You are the first explorer to finish today.
		{:else}
			Better than <b>{share}%</b> of {end.players === 2 ? 'the other explorer' : `the other ${formatScore(end.players - 1)} explorers`} today.{#if end.average !== null && end.best !== null}{' '}Average {formatScore(end.average)} · Best {formatScore(end.best)}.{/if}
		{/if}
	</p>
</div>

<style>
	.others {
		display: grid;
		gap: 0.3rem;
	}

	.others.row {
		grid-template-columns: 14rem minmax(11rem, 1fr);
		align-items: center;
		gap: 1rem;
	}

	/* The bars are 224 px wide in the band (0.7 px for a unit), so 16 units are 11 px. */
	.others.row text {
		font-size: 16px;
	}

	/* With no bars (fewer than 5 players), the text takes the full width. */
	.others.row > p:only-child {
		grid-column: 1 / -1;
	}

	svg {
		display: block;
		width: 100%;
		max-width: 24rem;
	}

	rect {
		fill: var(--sea);
		stroke: var(--ink);
		stroke-width: 0.5;
	}

	rect.mine {
		fill: var(--ink);
	}

	line {
		stroke: var(--ink);
		stroke-width: 0.8;
	}

	text {
		fill: var(--sepia);
		/* The chart is 320 units wide and shows at 333 to 384 px, so 11 units are 11 to 14 px. */
		font: 11px var(--font-body);
		font-variant-numeric: lining-nums tabular-nums;
		text-anchor: middle;
	}

	text.you {
		fill: var(--ink);
		font-size: 11px;
		font-weight: 700;
	}

	p {
		margin: 0;
	}
</style>
