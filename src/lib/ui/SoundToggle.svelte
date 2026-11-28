<script lang="ts">
	import { play, setSoundOn, soundOn } from '#lib/game/sound';

	// The map shows this button only in the browser, after the map file loads, so the stored choice is there.
	let on = $state(soundOn());

	function toggle() {
		on = !on;
		setSoundOn(on);
		play('place'); // The player hears that the sound is on.
	}
</script>

<button class="button" onclick={toggle} aria-pressed={on} aria-label="Sound">
	<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
		<path class="horn" d="M3 9h4l5-4v14l-5-4H3z" />
		{#if on}
			<path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
		{:else}
			<path d="M16 9l6 6M22 9l-6 6" />
		{/if}
	</svg>
</button>

<style>
	button {
		padding: 0.35rem 0.6rem;
	}

	path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.horn {
		fill: currentColor;
	}
</style>
