<script lang="ts">
	import { tick } from 'svelte';

	/** B (owner pick, 2026-11-30): the game shares a link to the result page (share.ts), not a text. `title`: the line with it. */
	let { title, url }: { title: string; url: string } = $props();

	let link = $state<HTMLAnchorElement>();
	let status = $state('');
	/** A phone has its own share menu. On a computer, or when the menu fails, the game copies the title and the link. */
	const menu = typeof matchMedia !== 'undefined' && !!navigator.share && matchMedia('(pointer: coarse)').matches;

	async function share() {
		if (menu) {
			status = '';
			try {
				await navigator.share({ text: title, url });
				return;
			} catch (error) {
				// The player closed the menu.
				if (error instanceof DOMException && error.name === 'AbortError') return;
			}
		}
		await copy(`${title}\n${url}`, 'the result and its link');
	}

	/** If the browser blocks the copy, the link is selected. */
	async function copy(text: string, what: string) {
		// Clear the status first, so a second copy sets a new text and the screen reader reads it again.
		status = '';
		try {
			await navigator.clipboard.writeText(text);
			await tick();
			status = `The game copied ${what}. Paste it anywhere.`;
		} catch {
			if (link) getSelection()?.selectAllChildren(link);
			await tick();
			status = 'Copy the selected link.';
		}
	}
</script>

<div class="share" data-stamp>
	<div class="buttons">
		<button class="button primary" onclick={share}>Share</button>
		<button class="button" onclick={() => copy(url, 'the link')}>Copy link</button>
	</div>
	<a class="link" bind:this={link} href={url}>{url.replace('https://', '')}</a>
	<p class="muted" role="status">{status}</p>
</div>

<style>
	.share {
		display: grid;
		justify-items: start;
		gap: 0.5rem;
		min-width: 0;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}

	/* The link is long: one line, cut with dots. A copy takes all of it. */
	.link {
		max-width: 100%;
		overflow: hidden;
		font-size: 1rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	p {
		margin: 0;
		min-height: 1.4em;
	}
</style>
