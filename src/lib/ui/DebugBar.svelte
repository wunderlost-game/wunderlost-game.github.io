<script lang="ts">
	import { resolve } from '$app/paths';
	import { newPlayer } from '#lib/api/client';

	let { tester }: { tester: boolean } = $props();
	let busy = $state(false);

	// The sign-out forgets the player before any server call, so the page always loads again.
	async function reset() {
		busy = true;
		try {
			await newPlayer();
		} catch (error) {
			console.error(error);
		}
		location.reload();
	}
</script>

<div class="bar">
	<span class="chip">Debug</span>
	{#if tester}<a class="button" href={resolve('/practice')}>Practice day</a>{/if}
	<button class="button" type="button" disabled={busy} onclick={reset}>New player</button>
</div>

<style>
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 0.75rem;
	}
</style>
