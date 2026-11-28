<script lang="ts">
	let { text }: { text: string } = $props();

	let box = $state<HTMLTextAreaElement>();
	let status = $state('');

	/** Copies the text. If the browser blocks the copy, selects the text (spec section 3.3). */
	async function share() {
		try {
			await navigator.clipboard.writeText(text);
			status = 'The game copied the text. Paste it anywhere.';
		} catch {
			box?.focus();
			box?.select();
			status = 'Copy the selected text.';
		}
	}
</script>

<div class="share">
	<button class="button primary" onclick={share}>Share</button>
	<textarea
		bind:this={box}
		readonly
		rows={text.split('\n').length}
		aria-label="Share text"
		value={text}
	></textarea>
	<p class="muted" role="status">{status}</p>
</div>

<style>
	.share {
		display: grid;
		justify-items: start;
		gap: 0.5rem;
	}

	textarea {
		width: 100%;
		padding: 0.5rem 0.7rem;
		resize: none;
		border: 1.5px dashed var(--line);
		border-radius: var(--rough-alt);
		color: var(--ink);
		font: 0.95rem/1.4 ui-monospace, 'Cascadia Mono', Menlo, monospace;
	}

	p {
		margin: 0;
		min-height: 1.4em;
	}
</style>
