<script lang="ts">
	import type { EndScreen } from '#lib/api/types';
	import { BAND_COUNT, BAND_FROM, BAND_SIZE, bandOf, betterThan } from '#lib/game/end';
	import { formatScore } from '#lib/game/score';

	let { end }: { end: EndScreen } = $props();

	/** The bars show only from this number of players. With fewer, the line alone says enough. */
	const CHART_FROM = 5;
	const W = 320;
	const BASE = 70;
	const TALL = 60;
	const bw = W / BAND_COUNT;

	const top = $derived(Math.max(1, ...end.bands));
	const mine = $derived(bandOf(end.score));
	const share = $derived(betterThan(end));
	const height = (n: number) => (n / top) * TALL;
</script>

<!-- F2 (owner pick, 2026-11-30): the scores of all players today, with the player's bar marked. -->
<div class="others" data-stamp>
	{#if end.players >= CHART_FROM}
		<svg viewBox="0 0 {W} 90" role="img" aria-label="The scores of all {end.players} players today. Your score is in the marked bar.">
			{#each end.bands as n, i (i)}
				<rect x={i * bw + 1} y={BASE - height(n)} width={bw - 2} height={height(n)} class:mine={i === mine} />
			{/each}
			<line x1="0" x2={W} y1={BASE + 0.5} y2={BASE + 0.5} />
			{#each [0, 100, 200, 300, 400, 500] as v (v)}
				<text x={((v - BAND_FROM) / BAND_SIZE) * bw} y="84">{v}</text>
			{/each}
			<text class="you" x={mine * bw + bw / 2} y={BASE - height(end.bands[mine]) - 5}>You</text>
		</svg>
	{/if}
	<p>
		{#if share === null}
			You are the first explorer to finish today.
		{:else}
			Better than <b>{share}%</b> of the other {formatScore(end.players - 1)} explorers today. Average {formatScore(end.average)} ·
			Best {formatScore(end.best)}.
		{/if}
	</p>
</div>

<style>
	.others {
		display: grid;
		gap: 0.3rem;
	}

	svg {
		display: block;
		width: 100%;
		max-width: 26rem;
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
		font: 8px var(--font-body);
		text-anchor: middle;
	}

	text.you {
		fill: var(--ink);
		font-size: 9px;
		font-weight: 700;
	}

	p {
		margin: 0;
	}
</style>
