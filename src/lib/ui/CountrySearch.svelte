<script lang="ts">
	import { countries } from '#lib/game/countries';
	import { MAX_PICKS } from '#lib/game/picks';
	import { searchCountries } from '#lib/game/search';

	let { picks, onpick }: { picks: string[]; onpick: (code: string) => void } = $props();

	const id = $props.id();
	let query = $state('');
	let active = $state(0);
	const results = $derived(searchCountries(query, countries).slice(0, 8));
	const full = $derived(picks.length >= MAX_PICKS);

	function choose(code: string) {
		if (picks.includes(code) || full) return;
		onpick(code);
		query = '';
		active = 0;
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			query = '';
			return;
		}
		if (!results.length) return;
		if (event.key === 'ArrowDown') active = (active + 1) % results.length;
		else if (event.key === 'ArrowUp') active = (active - 1 + results.length) % results.length;
		else if (event.key === 'Enter') choose(results[active].code);
		else return;
		event.preventDefault();
	}
</script>

<div class="search">
	<label class="sr-only" for="{id}-input">Search for a country</label>
	<input
		id="{id}-input"
		type="text"
		role="combobox"
		autocomplete="off"
		placeholder="Search for a country"
		spellcheck="false"
		aria-autocomplete="list"
		aria-expanded={results.length > 0}
		aria-controls="{id}-list"
		aria-activedescendant={results.length ? `${id}-${active}` : undefined}
		bind:value={query}
		oninput={() => (active = 0)}
		{onkeydown}
	/>
	{#if results.length}
		<ul id="{id}-list" role="listbox" aria-label="Countries that match">
			{#each results as country, i (country.code)}
				{@const picked = picks.includes(country.code)}
				<!-- The input handles the keys (combobox pattern), so the option needs no key handler. -->
				<!-- svelte-ignore a11y_click_events_have_key_events -->
				<li
					id="{id}-{i}"
					role="option"
					tabindex="-1"
					aria-selected={i === active}
					aria-disabled={picked || full}
					class:active={i === active}
					onpointerdown={(event) => event.preventDefault()}
					onclick={() => choose(country.code)}
				>
					{country.name}
					{#if picked}<span class="muted">picked</span>{:else if full}<span class="muted">no free slot</span>{/if}
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.search {
		position: relative;
	}

	input {
		width: 100%;
		min-height: 44px;
		padding: 0.3rem 0.8rem;
		border: 1.5px solid var(--bone);
		background: var(--abyss);
		color: var(--text);
		font: inherit;
	}

	/* The placeholder is the visible label, so it needs the 4.5:1 contrast of a text colour. */
	input::placeholder {
		color: var(--quiet);
		opacity: 1;
	}

	ul {
		position: absolute;
		top: 100%;
		right: 0;
		left: 0;
		z-index: 2;
		max-height: 50dvh;
		overflow-y: auto;
		margin: 0.2rem 0 0;
		padding: 0.2rem;
		list-style: none;
		border: 1.5px solid var(--text);
		background: var(--surface);
	}

	/* Stacked on a narrow screen, the search box is at the bottom. The list opens up, over the map. */
	:global(.stacked) ul {
		top: auto;
		bottom: 100%;
		max-height: max(8rem, calc(var(--between) - 0.5rem));
		margin: 0 0 0.2rem;
	}

	li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		min-height: 44px;
		align-items: center;
		padding: 0 0.6rem;
		cursor: pointer;
	}

	li.active {
		background: var(--line);
	}

	li[aria-disabled='true'] {
		cursor: default;
	}
</style>
