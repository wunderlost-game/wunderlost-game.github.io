<script lang="ts">
	import { onMount } from 'svelte';
	import { formatCountdown, msToNextPuzzle } from '#lib/game/time';

	/** Called once when the next puzzle starts. */
	let { onzero }: { onzero?: () => void } = $props();

	let left = $state(msToNextPuzzle(new Date()));

	onMount(() => {
		const end = Date.now() + msToNextPuzzle(new Date());
		const timer = setInterval(() => {
			left = Math.max(0, end - Date.now());
			if (left === 0) {
				clearInterval(timer);
				onzero?.();
			}
		}, 1000);
		return () => clearInterval(timer);
	});
</script>

<span class="countdown">{formatCountdown(left)}</span>

<style>
	.countdown {
		font-variant-numeric: lining-nums tabular-nums;
	}
</style>
