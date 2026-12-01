<script lang="ts">
	import type { LogEntry } from '#lib/game/end';
	import { bonusLine, formatScore } from '#lib/game/score';
	import Mark from '../Mark.svelte';
	import NoteList from '../NoteList.svelte';

	/** `prompts`: each line shows its question, also when it is closed (the wide score screen). */
	/** `open`: the index of the open line, or null. `onopen`: the player opened a line. */
	let {
		entries,
		prompts = false,
		open = $bindable(0),
		onopen = () => {}
	}: { entries: LogEntry[]; prompts?: boolean; open?: number | null; onopen?: (index: number) => void } = $props();

	/**
	 * One line is open at a time (owner, 2026-11-30): a tap on a line opens it and closes the others, and a second tap closes
	 * it. The game opens and closes the lines itself (not the browser), so two lines are never open in the same frame. The
	 * Enter and Space keys on a line also come here.
	 */
	function toggle(i: number, event: Event) {
		event.preventDefault();
		if (open === i) open = null;
		else {
			open = i;
			onopen(i);
		}
	}
</script>

<!-- C1 (owner pick, 2026-11-30): the score table as lines that open. The first line is open. One line is open at a time. -->
<div class="log">
	{#each entries as e, i (e.numeral)}
		{@const right = e.picks.filter((p) => p.correct).length}
		<details class="entry" open={i === open} data-stamp data-gilt={e.multiplier === '×3' ? '' : undefined}>
			<summary onclick={(event) => toggle(i, event)}>
				<span class="n" aria-hidden="true">{e.numeral}</span>
				<span class="cat">{e.label}</span>
				<span class="marks">
					<span class="sr-only">{right} right, {e.picks.length - right} wrong.</span>
					<span aria-hidden="true">{#each e.picks as p (p.code)}<span class={p.correct ? 'ok' : 'bad'}><Mark ok={p.correct} /></span>{/each}</span>
				</span>
				<span class="mult">
					{#if e.multiplier}<span class="sr-only">{e.multiplier.replace('×', 'times ')}.</span>{/if}
					<span aria-hidden="true">{e.multiplier}</span>
				</span>
				<span class="num">
					<span class="sr-only">{formatScore(e.score)} points</span>
					<span aria-hidden="true">{formatScore(e.score)}</span>
				</span>
				<span class="chev" aria-hidden="true"></span>
				{#if prompts}<span class="prompt">{e.prompt}</span>{/if}
			</summary>
			<div class="body">
				{#if !prompts}<p class="prompt">{e.prompt}</p>{/if}
				<ul class="picks" aria-label="Your picks">
					{#each e.picks as p (p.code)}
						<li class={p.correct ? 'ok' : 'bad'}><Mark ok={p.correct} /><span class="sr-only">{p.correct ? 'Correct:' : 'Wrong:'}</span> {p.name}</li>
					{/each}
				</ul>
				{#if e.missed.length}
					<p class="muted">Also correct:</p>
					<ul class="picks" aria-label="Other correct answers">
						{#each e.missed as m (m.code)}<li class="miss">{m.name}</li>{/each}
					</ul>
				{/if}
				{#if e.lost}<p class="muted">{bonusLine(0)}</p>{/if}
				{#if e.note}<NoteList note={e.note} />{/if}
			</div>
		</details>
	{/each}
</div>

<style>
	.log {
		display: grid;
		gap: 0.4rem;
	}

	.entry {
		background: var(--card);
		box-shadow: var(--rule);
		padding: 0.5rem 0.8rem;
	}

	summary {
		display: grid;
		grid-template-columns: 2.2rem minmax(0, 1fr) auto 2.2rem 3rem 0.8rem;
		align-items: baseline;
		gap: 0.5rem;
		cursor: pointer;
		font-size: 1.15rem;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	/* A chevron shows that the line opens. It turns down when the line is open. */
	.chev {
		justify-self: center;
		width: 0.45rem;
		height: 0.45rem;
		border: solid var(--sepia);
		border-width: 0 2px 2px 0;
		transform: translateY(-0.15rem) rotate(-45deg);
		transition: transform 0.15s;
	}

	.entry[open] .chev {
		transform: translateY(-0.25rem) rotate(45deg);
	}

	@media (prefers-reduced-motion: reduce) {
		.chev {
			transition: none;
		}
	}

	.n {
		font-family: var(--font-display);
		color: var(--sepia);
	}

	.mult {
		justify-self: start;
		font-weight: 700;
	}

	/* E1: a ×3 line has a gold seal. Gilt is an ornament, so the ring is gilt and the text stays ink. */
	.entry[data-gilt] .mult {
		padding: 0 0.35em;
		border-radius: 999px;
		box-shadow: 0 0 0 1.5px var(--gilt);
	}

	.num {
		text-align: right;
		font-variant-numeric: lining-nums tabular-nums;
	}

	.body {
		display: grid;
		gap: 0.4rem;
		padding: 0.5rem 0 0.2rem;
	}

	.body p {
		margin: 0;
	}

	.prompt {
		font-family: var(--font-prompt);
		font-style: italic;
	}

	/* The question in the line: under the category, in the size of the open part. */
	summary .prompt {
		grid-column: 2 / -1;
		font-size: 1rem;
	}

	.picks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.9rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* The hatch of a missed answer sits in a small square before the name, as in the key of the globe. */
	.miss::before {
		content: '';
		display: inline-block;
		width: 0.9em;
		height: 0.9em;
		margin-right: 0.35em;
		vertical-align: -0.1em;
		box-shadow: inset 0 0 0 1px var(--ink);
		background: repeating-linear-gradient(135deg, var(--right-seal) 0 1px, transparent 1px 4px);
	}
</style>
