<script module lang="ts">
	import { getContext, setContext, untrack, type ComponentProps } from 'svelte';
	import WorldMap from './WorldMap.svelte';

	/** What a view shows on the map: the props of WorldMap. */
	export type Panel = ComponentProps<typeof WorldMap>;
	type Host = { show: (panel: () => Panel) => () => void };
	const KEY = Symbol('map host');

	/**
	 * The function that shows a panel on the map of the nearest MapHost. Get it when the view starts, and call it in an effect:
	 * it gives the function that removes the panel again.
	 */
	export const panelShower = () => getContext<Host>(KEY).show;
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * One map for the whole day (owner, 2026-11-30: "beteween questions, when the map "resets" can we make it smoother?"). The
	 * question and the reveal views come and go, but the map stays: each view gives its panel (MapPanel), and the map shows the
	 * newest one.
	 */
	let { children }: { children: Snippet } = $props();

	/** The panels of the views that show now, oldest first. */
	let panels = $state.raw<(() => Panel)[]>([]);
	setContext<Host>(KEY, {
		show(panel) {
			// The effect of the view must not depend on the panels.
			panels = [...untrack(() => panels), panel];
			// The old view goes before the new view comes: the panel goes a moment later, so the map stays.
			return () => queueMicrotask(() => (panels = panels.filter((p) => p !== panel)));
		}
	});
	const panel = $derived(panels.at(-1)?.());
</script>

{@render children()}
{#if panel}
	<WorldMap picked={panel.picked} answers={panel.answers} onpick={panel.onpick} head={panel.head} body={panel.body} bar={panel.bar} />
{/if}
