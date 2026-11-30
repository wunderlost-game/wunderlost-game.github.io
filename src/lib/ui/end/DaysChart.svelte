<script lang="ts">
	import type { EndScreen } from '#lib/api/types';

	let { days, streak, best }: { days: EndScreen['days']; streak: number; best: number } = $props();

	const W = 320;
	const BASE = 68;
	const TALL = 54;
	const bw = $derived(W / days.length);
	const top = $derived(Math.max(1, ...days.map((d) => d.score ?? 0)));
	const finished = $derived(days.filter((d) => d.score !== null).length);
	/** A day with 0 points or less still shows a thin bar: the player played that day. */
	const height = (score: number) => Math.max(2, (Math.max(0, score) / top) * TALL);
	const short = (date: string) =>
		new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
</script>

<!-- G1 (owner pick, 2026-11-30): a bar for each of the last 14 days. A day not finished is a gap. -->
<div class="days" data-stamp>
	<p><b>Streak {streak}</b> · Best {best} · Last {days.length} days</p>
	<svg viewBox="0 0 {W} 82" role="img" aria-label="Your scores in the last {days.length} days. You finished {finished} of them.">
		{#each days as d, i (d.date)}
			{#if d.score === null}
				<circle cx={i * bw + bw / 2} cy={BASE - 2} r="1.6" />
			{:else}
				<rect x={i * bw + 2} y={BASE - height(d.score)} width={bw - 4} height={height(d.score)} class:today={i === days.length - 1} />
			{/if}
		{/each}
		<line x1="0" x2={W} y1={BASE + 0.5} y2={BASE + 0.5} />
		{#if days.length}
			<text x="0" y="80">{short(days[0].date)}</text>
			<text x={W} y="80" class="end">Today</text>
		{/if}
	</svg>
	<ul class="sr-only">
		{#each days as d (d.date)}<li>{short(d.date)}: {d.score ?? 'not finished'}</li>{/each}
	</ul>
</div>

<style>
	.days {
		display: grid;
		gap: 0.3rem;
	}

	p {
		margin: 0;
	}

	svg {
		display: block;
		width: 100%;
		max-width: 24rem;
	}

	rect {
		fill: var(--sepia);
		opacity: 0.7;
	}

	rect.today {
		fill: var(--pick-seal);
		opacity: 1;
	}

	circle {
		fill: var(--sepia);
		opacity: 0.6;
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
	}

	text.end {
		text-anchor: end;
	}
</style>
