<script lang="ts">
	// Item I (owner, 2026-12-01: "a small thematic area in the score screen with the score & points got for each question;
	// something that's easily screenshotable to be shared"). Owner picks T "Passage ticket" and W1 "In place of the score", on the
	// page score-card-chooser.html (ticket() and the CSS block "T: the passage ticket"). The card is the score block of the score
	// screen. It shows no pick or answer name, so a shot of it does not give the answers away. It scales with its own width.
	import type { Puzzle } from '#lib/api/types';
	import { logEntries, rankOf, voyageLegs } from '#lib/game/end';
	import { formatScore } from '#lib/game/score';
	import { SITE, totalScore } from '#lib/game/share';
	import { formatDate, shortDate } from '#lib/game/time';
	import { CHECK, CROSS } from '#lib/ui/Mark.svelte';
	import RankName from './RankName.svelte';

	/** `total`: the points to show now (the count-up of E1 runs in the card). The rank is that of the full total. */
	let { puzzle, total }: { puzzle: Puzzle; total: number } = $props();

	const entries = $derived(logEntries(puzzle));
	const rank = $derived(rankOf(totalScore(puzzle)));
	const date = $derived(shortDate(puzzle.date));
	const points = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
</script>

<div class="score-card">
	<div class="ticket">
		<div class="guil"></div>
		<h1 class="sr-only">Puzzle #{puzzle.number}</h1>
		<p class="sr-only">{formatDate(puzzle.date)}</p>
		<div class="stub" aria-hidden="true">
			<span class="lab">Passage</span>
			<span class="no"><small>N°</small>{puzzle.number}</span>
			<span class="when">{date.day}<br />{date.year}</span>
		</div>
		<div class="main">
			<p class="top"><span class="brand">Wunderlost</span> <span class="kind">{voyageLegs(entries.length)}</span></p>
			<ul class="rows">
				{#each entries as e (e.numeral)}
					{@const right = e.picks.filter((p) => p.correct).length}
					<li class="row">
						<span class="roman" aria-hidden="true">{e.numeral}</span>
						<span class="cat">{e.label}</span>
						<span class="seals" aria-hidden="true">
							{#each e.picks as p, i (i)}
								<svg viewBox="0 0 16 16"
									><circle cx="8" cy="8" r="7.6" class={p.correct ? 'right' : 'wrong'} /><g transform="translate(3.2 3.2) scale(.6)"
										>{#each p.correct ? CHECK : CROSS as d (d)}<path {d} />{/each}</g
									></svg
								>
							{/each}
						</span>
						<span class="num times" class:lost={e.lost} aria-hidden="true">{e.multiplier}</span>
						<span class="num pts" class:plus={e.score > 0} class:minus={e.score < 0} aria-hidden="true">{points(e.score)}</span>
						<span class="sr-only">{right} of {e.picks.length} correct{e.multiplier ? `, times ${e.multiplier.slice(1)}` : ''}, {e.score < 0 ? points(e.score) : e.score} points.</span>
					</li>
				{/each}
			</ul>
			<div class="foot">
				<p class="total display">{formatScore(total)} <small>points</small></p>
				<!-- The rank stamps in (E1), as the rank block did before. -->
				<div data-stamp>
					<h2 class="sr-only">Your rank</h2>
					<RankName name={rank.name} size="1.2em" />
				</div>
			</div>
			<p class="site">{SITE}</p>
		</div>
	</div>
</div>

<style>
	/* The card scales with its own width (container units): the phone, the two columns and the band show the same card. */
	.score-card {
		container-type: inline-size;
		width: 100%;
		max-width: 26rem;
	}

	.ticket {
		position: relative;
		display: grid;
		grid-template-columns: 23% minmax(0, 1fr);
		background: var(--paper);
		box-shadow:
			0 0 0 1px var(--sepia),
			0.3em 0.45em 0.9em -0.4em rgb(43 31 22 / 0.45);
		color: var(--ink);
		font: 400 3.65cqw/1.3 var(--font-body);
	}

	p,
	ul {
		margin: 0;
		padding: 0;
	}

	/* Faint diagonal lines, as on a printed ticket. */
	.guil {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: repeating-linear-gradient(135deg, transparent 0 0.42em, rgb(106 76 51 / 0.05) 0.42em 0.5em);
	}

	/* The stub: the number of the day, with a perforation and a notch at each end of it. */
	.stub {
		position: relative;
		display: grid;
		align-content: space-between;
		justify-items: center;
		gap: 0.4em;
		padding: 0.9em 0.4em;
		text-align: center;
		background: var(--card);
		border-right: 0.16em dotted var(--sepia);
	}

	/* The notches show the ground behind the card: the page, or the band of the wide screen (--notch). */
	.stub::before,
	.stub::after {
		content: '';
		position: absolute;
		right: -0.55em;
		width: 1em;
		height: 1em;
		border-radius: 50%;
		background: var(--notch, var(--vellum));
		box-shadow: inset 0 0 0 1px var(--sepia);
	}

	.stub::before {
		top: -0.5em;
		clip-path: inset(50% 0 0 0);
	}

	.stub::after {
		bottom: -0.5em;
		clip-path: inset(0 0 50% 0);
	}

	.lab {
		font: 400 0.78em/1.1 var(--font-display);
		letter-spacing: 0.12em;
		color: var(--sepia);
	}

	.no {
		font: 400 2.9em/0.9 var(--font-display);
	}

	.no small {
		margin-right: 0.08em;
		font-size: 0.38em;
		vertical-align: 0.9em;
	}

	.when {
		font-size: 0.85em;
		line-height: 1.15;
		color: var(--sepia);
	}

	.main {
		position: relative;
		display: grid;
		gap: 0.35em;
		min-width: 0;
		padding: 0.75em 0.9em 0.6em;
	}

	.top {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: baseline;
		gap: 0 0.5em;
		padding-bottom: 0.25em;
		border-bottom: 3px double var(--sepia);
	}

	.brand {
		font: 400 1.35em/1 var(--font-display);
		letter-spacing: 0.1em;
	}

	.kind {
		font: italic 400 0.9em/1 var(--font-prompt);
		color: var(--sepia);
	}

	/* A row for each question: the numeral, the category, a seal for each pick, the multiplier and the points. */
	.rows {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto auto 2.6em;
		column-gap: 0.55em;
		row-gap: 0.12em;
		margin: 0.1em 0;
		list-style: none;
	}

	.row {
		display: grid;
		grid-column: 1 / -1;
		grid-template-columns: subgrid;
		align-items: center;
	}

	.roman {
		font-family: var(--font-display);
		color: var(--sepia);
	}

	.cat {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.seals {
		display: inline-flex;
		gap: 0.12em;
	}

	.seals svg {
		display: block;
		width: 1em;
		height: 1em;
	}

	.seals .right {
		fill: var(--right-seal);
	}

	.seals .wrong {
		fill: var(--wrong-seal);
	}

	.seals g {
		fill: none;
		stroke: var(--on-wax);
		stroke-width: 2.4;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.num {
		font-family: var(--font-body);
		font-variant-numeric: lining-nums tabular-nums;
	}

	.times {
		color: var(--pick-text);
		font-weight: 700;
	}

	.times.lost {
		color: var(--wrong-text);
	}

	.pts {
		text-align: right;
		color: var(--sepia);
	}

	.pts.plus {
		color: var(--right-text);
	}

	.pts.minus {
		color: var(--wrong-text);
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.2em 0.5em;
		padding-top: 0.35em;
		border-top: 1px solid rgb(106 76 51 / 0.45);
	}

	/* The total in Fell SC with the Fell digits (owner font pick A). */
	.total {
		font-size: 1.9em;
		line-height: 1;
		font-variant-numeric: lining-nums tabular-nums;
	}

	.total small {
		margin-left: 0.1em;
		font-size: 0.5em;
		color: var(--sepia);
	}

	.site {
		justify-self: end;
		font-size: 0.78em;
		letter-spacing: 0.04em;
		color: var(--sepia);
	}
</style>
