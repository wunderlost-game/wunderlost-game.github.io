<script lang="ts">
	import { tick } from 'svelte';

	let { text }: { text: string } = $props();

	let details = $state<HTMLDetailsElement>();
	let pre = $state<HTMLPreElement>();
	let status = $state('');

	/**
	 * D1: on a phone, the phone's share menu. On a computer, or when the menu fails, the game copies the text.
	 * If the browser blocks the copy, the text opens and is selected.
	 */
	async function share() {
		// Clear the status first, so a second copy sets a new text and the screen reader reads it again.
		status = '';
		if (navigator.share && matchMedia('(pointer: coarse)').matches) {
			try {
				await navigator.share({ text });
				return;
			} catch (error) {
				// The player closed the menu.
				if (error instanceof DOMException && error.name === 'AbortError') return;
			}
		}
		try {
			await navigator.clipboard.writeText(text);
			await tick();
			status = 'The game copied the text. Paste it anywhere.';
		} catch {
			if (details) details.open = true;
			if (pre) getSelection()?.selectAllChildren(pre);
			await tick();
			status = 'Copy the selected text.';
		}
	}
</script>

<div class="share" data-stamp>
	<button class="button primary" onclick={share}>Share</button>
	<details bind:this={details}>
		<summary class="muted">Show the text</summary>
		<pre bind:this={pre}>{text}</pre>
	</details>
	<p class="muted" role="status">{status}</p>
</div>

<style>
	.share {
		display: grid;
		justify-items: start;
		gap: 0.5rem;
	}

	summary {
		cursor: pointer;
	}

	pre {
		margin: 0.4rem 0 0;
		padding: 0.5rem 0.7rem;
		border: 1.5px dashed var(--sepia);
		background: var(--paper);
		color: var(--ink);
		font: 0.95rem/1.4 ui-monospace, 'Cascadia Mono', Menlo, monospace;
		white-space: pre-wrap;
	}

	p {
		margin: 0;
		min-height: 1.4em;
	}
</style>
