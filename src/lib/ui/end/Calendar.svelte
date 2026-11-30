<script lang="ts">
	import { untrack } from 'svelte';
	import { resolve } from '$app/paths';
	import type { Month } from '#lib/api/types';
	import { monthCells, monthOf, monthTitle, shiftMonth, type Cell } from '#lib/game/calendar';
	import { RANKS } from '#lib/game/end';
	import { formatScore } from '#lib/game/score';
	import { formatDate } from '#lib/game/time';

	let { today, getMonth }: { today: string; getMonth: (month: string) => Promise<Month> } = $props();

	const WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

	/** The month to load, and the month that shows with its data. The shown month stays until the next one loads. */
	// The calendar starts at the month of today. A new day mounts a new end screen (the key of the home page).
	let month = $state(untrack(() => monthOf(today)));
	let shown = $state<{ month: string; data: Month } | null>(null);
	/** Each tap of an arrow loads again, also the same month after a failed call. */
	let tries = $state(0);
	let failed = $state(false);

	$effect(() => {
		void tries;
		const wanted = month;
		let live = true;
		// When the call fails, the calendar keeps its month, or does not show at all.
		getMonth(wanted).then(
			(data) => {
				// get_my_month always gives an object. A null (an old fake server) counts as no data.
				if (!live || !data) return;
				shown = { month: wanted, data };
				failed = false;
			},
			(error: unknown) => {
				console.error(error);
				if (live) failed = true;
			}
		);
		return () => (live = false);
	});

	function go(from: string, n: number) {
		month = shiftMonth(from, n);
		tries++;
	}

	const weeks = $derived.by(() => {
		if (!shown) return [];
		const cells = monthCells(shown.month, today, shown.data.days);
		return Array.from({ length: Math.ceil(cells.length / 7) }, (_, i) => cells.slice(i * 7, i * 7 + 7));
	});

	const label = (c: Cell) =>
		c.kind === 'missed'
			? `${formatDate(c.date)}, puzzle #${c.number}: not played. Play it.`
			: `${formatDate(c.date)}, puzzle #${c.number}: ${formatScore(c.score ?? 0)} points, ${RANKS[c.rank ?? 0]}. See the logbook.`;
</script>

<!-- C (owner pick, 2026-11-30): a calendar of the month. The outline of a finished day has the colour of its rank. -->
{#if shown}
	{@const first = shown.data.first}
	{@const from = shown.month}
	<!-- aria-disabled, not disabled: a disabled button loses the keyboard focus when it is the last month. -->
	{@const atFirst = !first || from <= monthOf(first)}
	{@const atToday = from >= monthOf(today)}
	<div class="calendar" data-stamp>
		<div class="pager">
			<button class="button arrow" aria-label="Month before" aria-disabled={atFirst} onclick={() => atFirst || go(from, -1)}>‹</button>
			<h2 aria-live="polite">{monthTitle(from)}</h2>
			<button class="button arrow" aria-label="Month after" aria-disabled={atToday} onclick={() => atToday || go(from, 1)}>›</button>
		</div>
		<table>
			<thead>
				<tr>{#each WEEK as name (name)}<th scope="col" abbr={name}>{name.slice(0, 3)}</th>{/each}</tr>
			</thead>
			<tbody>
				{#each weeks as week, w (w)}
					<tr>
						{#each week as c, i (c?.date ?? `lead-${i}`)}
							<td>
								{#if c?.kind === 'played' || c?.kind === 'missed'}
									<a class={["d", c.kind, c.rank !== null && `r${c.rank}`]} href="{resolve('/play')}?date={c.date}" aria-label={label(c)}>
										<b>{c.day}</b><i>{c.kind === 'missed' ? 'Play' : formatScore(c.score ?? 0)}</i>
									</a>
								{:else if c?.kind === 'today'}
									<span class={["d today", c.rank !== null && `r${c.rank}`]} aria-current="date">
										<b>{c.day}</b><i>{c.score === null ? '' : formatScore(c.score)}</i>
										<span class="sr-only">Today{c.rank === null ? '' : `: ${RANKS[c.rank]}`}</span>
									</span>
								{:else if c}
									<span class="d {c.kind}"><b>{c.day}</b></span>
								{/if}
							</td>
						{/each}
					</tr>
				{/each}
			</tbody>
		</table>
		{#if failed}<p class="muted" role="status">The month did not load. Try the arrow again.</p>{/if}
		<ul class="key" aria-label="The outline colour of each rank">
			{#each RANKS as name, i (name)}<li class="r{i}">{name}</li>{/each}
		</ul>
		<p class="muted">Tap a day to play it or to see your logbook.</p>
	</div>
{/if}

<style>
	.calendar {
		display: grid;
		gap: 0.4rem;
		max-width: 24rem;
	}

	.pager {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	h2 {
		margin: 0;
		font-size: 1.3rem;
	}

	.arrow {
		min-height: 40px;
		padding: 0 0.7rem;
		font-size: 1.4rem;
		line-height: 1;
	}

	/* As .button:disabled. No pointer events, so the hover look does not show. */
	.arrow[aria-disabled='true'] {
		opacity: 0.45;
		pointer-events: none;
	}

	table {
		width: 100%;
		border-collapse: separate;
		border-spacing: 4px;
		margin: 0 -4px;
		table-layout: fixed;
		text-align: center;
	}

	th {
		font: 0.8rem var(--font-body);
		color: var(--sepia);
	}

	td {
		padding: 0;
	}

	.d {
		display: grid;
		place-content: center;
		gap: 1px;
		aspect-ratio: 1 / 1.15;
		box-sizing: border-box;
		border: 2px solid transparent;
		border-radius: 4px;
		color: var(--ink);
		text-decoration: none;
		font-variant-numeric: lining-nums tabular-nums;
		line-height: 1.1;
	}

	.d b {
		font-weight: 400;
		font-size: 1rem;
	}

	.d i {
		min-height: 1.1em;
		font-style: normal;
		font-size: 0.72rem;
		color: var(--sepia);
	}

	/* Ring colours meet 3:1 on --paper. On the ochre --pick-land, green and gilt have under 3:1. */
	.r0 {
		--ring: var(--sepia);
	}

	.r1 {
		--ring: var(--right-seal);
	}

	.r2 {
		--ring: var(--blue);
	}

	.r3 {
		--ring: var(--wax);
	}

	.r4 {
		--ring: var(--gilt);
	}

	.played,
	.today {
		border-color: var(--ring, transparent);
		background: var(--paper);
	}

	.today b {
		font-weight: 700;
		text-decoration: underline 2px var(--ink);
		text-underline-offset: 0.2em;
	}

	.missed {
		border: 2px dashed var(--faded);
	}

	.missed i {
		color: var(--wax);
	}

	.none,
	.future {
		color: var(--sepia);
	}

	a.d:hover {
		background: var(--card);
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.8rem;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 0.9rem;
	}

	.key li {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}

	.key li::before {
		content: '';
		width: 0.8em;
		height: 0.9em;
		box-sizing: border-box;
		border: 2px solid var(--ring);
		border-radius: 3px;
		background: var(--paper);
	}
</style>
