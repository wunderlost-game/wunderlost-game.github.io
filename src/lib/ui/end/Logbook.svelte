<script lang="ts">
	import type { LogEntry } from '#lib/game/end';
	import { bonusLine, formatScore } from '#lib/game/score';

	let { entries }: { entries: LogEntry[] } = $props();
</script>

<!-- C1 (owner pick, 2026-11-30): the score table as lines that open. The first line is open. -->
<div class="log">
	{#each entries as e, i (e.numeral)}
		{@const right = e.picks.filter((p) => p.correct).length}
		<details class="entry" open={i === 0} data-stamp data-gilt={e.multiplier === '×3' ? '' : undefined}>
			<summary>
				<span class="n" aria-hidden="true">{e.numeral}</span>
				<span class="cat">{e.label}</span>
				<span class="marks">
					<span class="sr-only">{right} right, {e.picks.length - right} wrong.</span>
					<span aria-hidden="true">{#each e.picks as p (p.code)}<span class={p.correct ? 'ok' : 'bad'}>{p.correct ? '✓' : '✗'}</span>{/each}</span>
				</span>
				<span class="mult">{e.multiplier}</span>
				<span class="num">{formatScore(e.score)}</span>
			</summary>
			<div class="body">
				<p class="prompt">{e.prompt}</p>
				<ul class="picks" aria-label="Your picks">
					{#each e.picks as p (p.code)}
						<li class={p.correct ? 'ok' : 'bad'}>{p.correct ? '✓' : '✗'} {p.name}</li>
					{/each}
				</ul>
				{#if e.missed.length}
					<p class="muted">You missed:</p>
					<ul class="picks" aria-label="Answers you missed">
						{#each e.missed as m (m.code)}<li class="miss">{m.name}</li>{/each}
					</ul>
				{/if}
				{#if e.lost}<p class="muted">{bonusLine(0)}</p>{/if}
				{#if e.note}<p class="note"><b>Did you know?</b> {e.note}</p>{/if}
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
		grid-template-columns: 2.2rem minmax(0, 1fr) auto 2.2rem 3rem;
		align-items: baseline;
		gap: 0.5rem;
		cursor: pointer;
		font-size: 1.15rem;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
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
		font-variant-numeric: tabular-nums;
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

	.picks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.9rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.miss {
		padding: 0 0.3em;
		background: repeating-linear-gradient(135deg, var(--right-seal) 0 1px, transparent 1px 5px);
	}
</style>
