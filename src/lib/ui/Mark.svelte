<script lang="ts" module>
	// Font fix 3 (owner OK, 2026-11-30): no loaded font has ✓ or ✗, so they are pen strokes on a 16 × 16 box. The globe seals use them too.
	export const CHECK = ['M2.6 8.9c1.3.9 2.5 2 3.5 3.5C7.9 8.9 10.2 5.9 13.5 3.3'];
	export const CROSS = ['M3.6 3.4c3 2.8 5.9 5.8 8.9 9.2', 'M12.7 3.6C9.6 6.4 6.6 9.4 3.4 12.7'];
</script>

<script lang="ts">
	let { ok }: { ok: boolean } = $props();
</script>

<svg class="mark" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
	{#each ok ? CHECK : CROSS as d (d)}<path {d} />{/each}
</svg>

<style>
	.mark {
		width: 0.8em;
		height: 0.8em;
		vertical-align: -0.05em;
		/* The old ✓ and ✗ had side bearings. Marks in a row need the same small space. */
		margin: 0 0.05em;
		overflow: visible;
	}
</style>
