<script lang="ts">
	import { splitTerms, type Term } from '#lib/game/terms';

	let {
		text,
		terms = [],
		heading = $bindable()
	}: { text: string; terms?: Term[]; heading?: HTMLHeadingElement } = $props();

	const parts = $derived(splitTerms(text, terms));
	const id = $props.id();
	let root: HTMLDivElement;
	/** A click or a tap pins a term open. The mouse shows a term while it is on it. */
	let pinned = $state<string | null>(null);
	let hovered = $state<string | null>(null);
	// The state keeps the term text, not a place: on the next question, a term that is not there closes.
	const open = $derived(parts.find((p) => p.definition && p.text === (hovered ?? pinned)));

	const mouse = (e: PointerEvent) => e.pointerType === 'mouse';
	const outside = (target: EventTarget | null) => !root.contains(target as Node | null);
</script>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape') pinned = hovered = null;
	}}
	onpointerdown={(e) => {
		if (outside(e.target)) pinned = null;
	}}
/>

<div
	class="prompt"
	bind:this={root}
	onfocusout={(e) => {
		if (outside(e.relatedTarget)) pinned = null;
	}}
>
	<!-- No white space between the parts: the prompt text holds its own spaces. -->
	<h1 tabindex="-1" bind:this={heading}
		>{#each parts as part, i (i)}{#if part.definition}<button
					type="button"
					class="term"
					aria-expanded={open === part}
					aria-controls={id}
					onclick={() => (pinned = pinned === part.text ? null : part.text)}
					onpointerenter={(e) => mouse(e) && (hovered = part.text)}
					onpointerleave={(e) => mouse(e) && (hovered = null)}>{part.text}</button
				>{:else}{part.text}{/if}{/each}</h1
	>
	<!-- Outside the heading, so the heading text stays the prompt. A screen reader reads a new definition. -->
	<div class="tip" {id} role="status">
		{#if open}<p class="bubble plate">{open.definition}</p>{/if}
	</div>
</div>

<style>
	.prompt {
		position: relative;
	}

	h1 {
		font-family: var(--font-prompt);
		font-size: 1.6rem;
		line-height: 1.12;
	}

	/* Stacked on a narrow screen: a smaller prompt leaves more room for the map. */
	:global(.stacked) h1 {
		font-size: 1.25rem;
	}

	.term {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-decoration: underline dotted var(--wax);
		text-decoration-thickness: 0.08em;
		text-underline-offset: 0.2em;
		cursor: help;
	}

	.term[aria-expanded='true'] {
		text-decoration-style: solid;
	}

	/* The definition shows under the whole prompt, so it never goes off the screen. */
	.bubble {
		position: absolute;
		top: calc(100% + 0.4rem);
		left: 0;
		right: 0;
		z-index: 2;
		margin: 0;
		padding: 0.55rem 0.75rem 0.6rem;
		color: var(--ink);
		font-size: 1rem;
		line-height: 1.35;
	}
</style>
