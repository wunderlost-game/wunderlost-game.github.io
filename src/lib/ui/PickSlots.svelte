<script lang="ts">
	import { countries } from '#lib/game/countries';
	import { slotCount } from '#lib/game/picks';

	let { picks, onremove }: { picks: string[]; onremove: (code: string) => void } = $props();

	const names = new Map(countries.map((c) => [c.code, c.name]));
	const slots = $derived(Array.from({ length: slotCount(picks) }, (_, i) => picks[i] ?? null));
</script>

<ol class="slots" aria-label="Your picks">
	{#each slots as code, i (i)}
		<li>
			{#if code}
				<button class="slot filled" class:fourth={i === 3} onclick={() => onremove(code)}>
					<span class="n">{i + 1}</span>
					<span class="name">{names.get(code)}</span>
					<span aria-hidden="true">×</span>
					<span class="sr-only">Remove</span>
				</button>
			{:else}
				<span class="slot empty" class:fourth={i === 3}>
					<span class="n">{i + 1}</span>
					<span class="name">{i === 3 ? 'Risk a 4th, ×3' : 'Empty'}</span>
				</span>
			{/if}
		</li>
	{/each}
</ol>

<style>
	/* Fixed columns: the 4th slot does not change the height, so the map does not move. */
	.slots {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.slot {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-height: 44px;
		padding: 0.2rem 0.7rem;
		border-radius: var(--rough);
		font: inherit;
		text-align: left;
		white-space: nowrap;
	}

	.name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	@media (min-width: 40rem) {
		.slots {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	.filled {
		border: 2px solid var(--ink);
		background: var(--paper);
		color: var(--ink);
		cursor: pointer;
	}

	.empty {
		border: 2px dashed var(--line);
		color: var(--ink-muted);
	}

	.fourth {
		border-color: var(--accent);
		color: var(--accent);
	}

	.n {
		font-family: var(--font-hand);
		font-size: 1.4rem;
	}
</style>
