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
					<span class="name">{i === 3 ? 'Risk a 4th for ×3' : 'Empty'}</span>
				</span>
			{/if}
		</li>
	{/each}
</ol>

<style>
	/* One slot for each row. The 4th row is there before the 4th slot, so the map does not move. */
	.slots {
		display: grid;
		grid-template-rows: repeat(4, minmax(44px, auto));
		gap: 0.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* Stacked on a narrow screen: 2 rows of 2 slots leave more room for the map. A long name gets an ellipsis, so the page does not get wider than the screen. */
	:global(.stacked) .slots {
		grid-template-rows: repeat(2, minmax(44px, auto));
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}

	.slot {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: 100%;
		min-height: 44px;
		padding: 0.2rem 0.7rem;
		border-radius: 3px;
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

	/* A filled slot has the colours of a pick (owner pick "Map Washes" O, 2026-11-30): an ochre border and wash.
	   A new pick is wet ink for a moment: the slot slides in a deeper wash, then dries. */
	.filled {
		border: 1.5px solid var(--pick-seal);
		background: color-mix(in srgb, var(--pick-seal) 12%, var(--paper));
		color: var(--ink);
		cursor: pointer;
		animation: ink 0.5s ease-out;
	}

	.filled [aria-hidden='true'] {
		color: var(--sepia);
	}

	.empty {
		border: 1.5px dashed var(--faded);
		color: var(--sepia);
		font-style: italic;
	}

	/* The 4th slot (the risk) has a look of its own, in rose madder. */
	.fourth {
		border-color: var(--wrong-seal);
		color: var(--wrong-text);
	}

	/* The 4th row comes when slots 1 to 3 are full. The row stays while its pick changes, so the fade plays only once. */
	li:nth-child(4) {
		animation: show 0.3s ease-out;
	}

	/* The slide ends at 30%. The deeper wash stays a moment, then dries. */
	@keyframes ink {
		from {
			background: color-mix(in srgb, var(--pick-seal) 24%, var(--paper));
			transform: translateX(-6px);
			animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1);
		}
		30% {
			background: color-mix(in srgb, var(--pick-seal) 24%, var(--paper));
			transform: none;
		}
	}

	@keyframes show {
		from {
			opacity: 0;
		}
	}

	.n {
		font-family: var(--font-prompt);
		font-size: 1.4rem;
		font-style: normal;
		line-height: 1;
	}

	.filled .n {
		color: var(--pick-text);
	}

	.fourth .n {
		color: var(--wrong-text);
	}
</style>
