<script lang="ts">
	/** B1 (owner pick, 2026-11-30): the name of a rank with its seal. The score screen and the page of a result link show it. */
	let { name }: { name: string } = $props();
</script>

<p class="rank-name">
	<svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true">
		<circle cx="13" cy="13" r="11" class="seal" />
		<circle cx="13" cy="13" r="8" class="ring" />
		<path d="M13 6l2 5h5l-4 3 1.6 5L13 16l-4.6 3L10 14 6 11h5z" class="star" />
	</svg>
	{name}
</p>

<style>
	.rank-name {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		margin: 0;
		font-family: var(--font-display);
		font-size: 1.5rem;
		color: var(--pick-text);
	}

	.seal {
		fill: var(--pick-seal);
	}

	.ring {
		fill: none;
		stroke: var(--on-wax);
		stroke-width: 1;
	}

	.star {
		fill: var(--on-wax);
	}
</style>
