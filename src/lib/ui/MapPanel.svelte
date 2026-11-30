<script lang="ts">
	import { panelShower, type Panel } from './MapHost.svelte';

	/** The panel of a view on the map of the day (MapHost). It takes the props of WorldMap. */
	const panel: Panel = $props();
	const show = panelShower();
	// In an effect, after the view is on the page: a change of the panels while Svelte makes the view got lost.
	$effect(() => show(() => panel));
</script>
