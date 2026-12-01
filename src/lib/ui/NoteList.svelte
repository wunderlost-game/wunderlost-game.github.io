<script lang="ts">
	import { noteParts } from '#lib/game/note';

	/**
	 * The "Did you know?" note as a list (owner pick N2, 2026-11-30): the first sentence, then one fact on each line. The
	 * "Source: …" sentences go to a line under the list, above the source link. The names and the words have no colour.
	 */
	let { note }: { note: string } = $props();
	const parts = $derived(noteParts(note));
</script>

<div class="note">
	{#if parts.lead}<p><b>Did you know?</b> {parts.lead}</p>{/if}
	{#if parts.lines.length}
		<ul>
			{#each parts.lines as line, i (i)}<li>{line}</li>{/each}
		</ul>
	{/if}
	{#if parts.sources.length}<p class="src">{parts.sources.join(' ')}</p>{/if}
</div>

<style>
	.note {
		display: grid;
		gap: 0.4rem;
	}

	p,
	ul {
		margin: 0;
	}

	ul {
		display: grid;
		gap: 0.3rem;
		padding-left: 1.1rem;
	}

	li::marker {
		color: var(--sepia);
	}

	.src {
		color: var(--sepia);
	}
</style>
