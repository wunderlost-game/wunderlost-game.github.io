<script lang="ts" module>
	/** The localStorage key that keeps the map symbols shown or hidden in this browser. */
	const KEY = 'wunderlost-symbols';

	/** True when the map symbols show. They show until the player hides them. */
	export function symbolsShown(): boolean {
		try {
			return localStorage.getItem(KEY) !== 'off';
		} catch {
			return true;
		}
	}
</script>

<script lang="ts">
	/** The button shows or hides the map symbols (owner request, 2026-11-29). The map hides them when `on` is false. */
	let { on = $bindable() }: { on: boolean } = $props();

	function toggle() {
		on = !on;
		try {
			localStorage.setItem(KEY, on ? 'on' : 'off');
		} catch {
			// The choice stays for this visit only.
		}
	}
</script>

<button class="button" onclick={toggle} aria-pressed={on} aria-label="Map symbols">
	<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
		<!-- Two peaks: filled when the symbols show, an outline with a slash when they do not. -->
		<path class:peak={on} d="M2 19L9 6l4.2 7.5L16 10l6 9z" />
		{#if !on}
			<path d="M3 3l18 18" />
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

	.peak {
		fill: currentColor;
	}
</style>
