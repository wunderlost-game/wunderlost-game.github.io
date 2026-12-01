<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { Tween, prefersReducedMotion } from 'svelte/motion';
	import type { PuzzleQuestion, Reveal } from '#lib/api/types';
	import { countries } from '#lib/game/countries';
	import { bonusLine, formatScore, pickPoints, signed } from '#lib/game/score';
	import { SCORE_MS, play, revealAt, revealCues } from '#lib/game/sound';
	import { formatDate } from '#lib/game/time';
	import QuestionHead from './QuestionHead.svelte';
	import MapPanel from './MapPanel.svelte';
	import Mark from './Mark.svelte';
	import NoteList from './NoteList.svelte';

	let {
		question,
		total,
		reveal,
		nextLabel,
		onnext,
		late = null
	}: {
		question: PuzzleQuestion;
		total: number;
		reveal: Reveal;
		nextLabel: string;
		onnext: () => void;
		/** The "Late voyage" line of a past day (plan 2026-11-30-past-days), or null. */
		late?: string | null;
	} = $props();

	let heading = $state<HTMLHeadingElement>();
	// A new screen moves focus here, so a screen reader reads the new reveal. The map of the day shows the heading after the view starts.
	$effect(() => heading?.focus());
	onMount(() => {
		// Each cue plays when its pin changes on the map.
		const timers = revealCues(reveal).map(({ cue, at, step }) => setTimeout(() => play(cue, step), at));
		return () => timers.forEach(clearTimeout);
	});

	const names = new Map(countries.map((c) => [c.code, c.name]));
	const nameOf = (code: string) => names.get(code) ?? code;

	const points = $derived(pickPoints(reveal));
	const bonus = $derived(bonusLine(reveal.multiplier));
	const picked = $derived(reveal.picks.map((p) => p.code));
	const answers = $derived(
		[...reveal.answers].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'en'))
	);
	const source = $derived(/^https:\/\//.test(reveal.source) ? new URL(reveal.source) : null);

	/** The question score counts up after the picks (spec section 9.4, item 3). */
	const still = prefersReducedMotion.current;
	const after = untrack(() => revealAt(reveal.picks.length));
	const shown = new Tween(still ? untrack(() => reveal.score) : 0, { duration: still ? 0 : SCORE_MS, delay: still ? 0 : after });
	$effect(() => {
		shown.target = reveal.score;
	});
</script>

<MapPanel {picked} answers={reveal.answers}>
	{#snippet head()}
		<QuestionHead {question} {total} {late} bind:heading />
	{/snippet}
	{#snippet body()}
		<ul class="picks">
			{#each reveal.picks as pick, i (pick.code)}
				<li class={pick.correct ? 'ok' : 'bad'} style:--at="{revealAt(i)}ms">
					<span aria-hidden="true"><Mark ok={pick.correct} /></span>
					<span class="sr-only">{pick.correct ? 'Correct:' : 'Wrong:'}</span>
					{nameOf(pick.code)}
					<span class="points">{signed(points[i])}</span>
				</li>
			{/each}
		</ul>
		<!-- Two groups, so a phone can put each on one row (the compact footer). -->
		<div class="result">
			<p class="score display">
				<span aria-hidden="true">{formatScore(Math.round(shown.current))}</span>
				<span class="sr-only">{formatScore(reveal.score)}</span>
				<span class="muted">points</span>
			</p>
			{#if bonus}<p class="bonus" style:--at="{after + SCORE_MS}ms">{bonus}</p>{/if}
		</div>
		<div class="actions">
			<button class="button primary" onclick={onnext}>{nextLabel}</button>
			<!-- The answers, the note and the source can be long. They open below the column, so the map does not move. -->
			<details>
				<summary>All {answers.length} answers</summary>
				<div class="more plate">
					<p>
						{#each answers as code, i (code)}<span class:found={picked.includes(code)}
								>{nameOf(code)}</span
							>{i < answers.length - 1 ? ', ' : ''}{/each}
					</p>
					{#if reveal.note}<NoteList note={reveal.note} />{/if}
					<p class="muted">
						{#if source}<a href={source.href} target="_blank" rel="noopener noreferrer"
								>Source: {source.hostname}</a
							>{/if}
						{#if reveal.asOf}· Checked on {formatDate(reveal.asOf)}{/if}
					</p>
				</div>
			</details>
		</div>
	{/snippet}
</MapPanel>

<style>
	.picks {
		display: grid;
		gap: 0.1rem;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 1.2rem;
	}

	/* Each pick shows when its seal stamps on the map. A ledger line: the mark and the points in colour, the name in ink. */
	.picks li {
		display: flex;
		gap: 0.4rem;
		color: var(--ink);
		animation: rise 0.35s cubic-bezier(0.16, 1, 0.3, 1) var(--at) both;
	}

	.picks .ok > :is(:first-child, .points) {
		color: var(--right-text);
	}

	.picks .bad > :is(:first-child, .points) {
		color: var(--wrong-text);
	}

	.bonus {
		animation: rise 0.45s cubic-bezier(0.16, 1, 0.3, 1) var(--at) both;
	}

	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(6px);
		}
	}

	/* A dotted leader between the name and the points, as in an old account book. */
	.points {
		display: flex;
		flex: 1;
		gap: 0.5rem;
		font-variant-numeric: tabular-nums lining-nums;
	}

	.points::before {
		content: '';
		flex: 1;
		margin-bottom: 0.4em;
		border-bottom: 2px dotted var(--faded);
	}

	.bonus,
	.score {
		margin: 0;
	}

	/* The same space as between the parts of the card. */
	.result,
	.actions {
		display: grid;
		gap: 0.5rem;
	}

	.score {
		font-size: 2.2rem;
	}

	.score .muted {
		font-family: var(--font-prompt);
		font-size: 1.3rem;
	}

	/* About 44 px high: a tap target (spec section 9.3, item 4). */
	summary {
		padding: 0.6rem 0;
		cursor: pointer;
	}

	/* Below the column, down to the zoom buttons (--below comes from WorldMap). */
	.more {
		position: absolute;
		top: 100%;
		right: 0;
		left: 0;
		max-height: max(8rem, var(--below, 50dvh));
		overflow-y: auto;
		margin-top: 0.5rem;
		padding: 0.5rem 0.8rem;
	}

	/* When the column scrolls, the list opens inside it, under its button. */
	:global(.tight) .more {
		position: relative;
		inset: auto;
		max-height: none;
	}

	/* Stacked on a narrow screen, the column is at the bottom. The list opens up, over the map. */
	:global(.stacked) .more {
		top: auto;
		bottom: 100%;
		max-height: max(8rem, calc(var(--between) - 0.5rem));
		margin: 0 0 0.5rem;
	}

	/* The note (NoteList) keeps the space of a paragraph above the source line. */
	.more p,
	.more :global(.note) {
		margin: 0 0 0.4rem;
	}

	/* On a phone (stacked), the footer after an answer is compact, so the globe stays large (owner, 2026-11-30: "Make the footer
	   more compact after answering a question"): the picks in two columns with no dotted line, the points and the gamble line
	   on one row, and the answers next to the button. */
	:global(.stacked) .picks {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.1rem 1.2rem;
		font-size: 1.15rem;
	}

	:global(.stacked) .points {
		flex: none;
		margin-left: auto;
	}

	:global(.stacked) .points::before {
		display: none;
	}

	:global(.stacked) :is(.result, .actions) {
		display: flex;
		align-items: center;
		gap: 0.8rem;
	}

	:global(.stacked) .score {
		font-size: 1.7rem;
		white-space: nowrap;
	}

	:global(.stacked) .score .muted {
		font-size: 1.15rem;
	}

	:global(.stacked) .bonus {
		font-size: 1rem;
		line-height: 1.25;
	}

	:global(.stacked) .actions .button {
		flex: 1;
	}

	:global(.stacked) summary {
		padding: 0.6rem 0.2rem;
		white-space: nowrap;
	}

	.found {
		color: var(--right-text);
		font-weight: bold;
	}
</style>
