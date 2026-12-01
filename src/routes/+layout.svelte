<script lang="ts">
	import '@fontsource/im-fell-english-sc/400.css';
	import '@fontsource/im-fell-english/400.css';
	import '@fontsource/im-fell-english/400-italic.css';
	import '@fontsource/alegreya/400.css';
	import '@fontsource/alegreya/400-italic.css';
	import '@fontsource/alegreya/700.css';
	import '../app.css';
	// Font fix 4: the first fonts of each page start to load at once. These are the same files as in the Fontsource CSS.
	import fellScUrl from '@fontsource/im-fell-english-sc/files/im-fell-english-sc-latin-400-normal.woff2?url';
	import alegreyaUrl from '@fontsource/alegreya/files/alegreya-latin-400-normal.woff2?url';
	import favicon from '#lib/assets/favicon.svg';
	import { asset, resolve } from '$app/paths';
	import { goto } from '$app/navigation';
	import { onMount, tick } from 'svelte';
	import { FRIEND_KEY, readFriend } from '#lib/game/boards';
	import { DEBUG_KEY, TESTER_KEY, readDebug, readTester } from '#lib/game/debug';
	import { versionLabel } from '#lib/game/version';
	import DebugBar from '#lib/ui/DebugBar.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	let debug = $state(false);
	let tester = $state<string | null>(null);

	// Debug mode stays on for the browser tab. If storage fails, only the address counts.
	onMount(() => {
		try {
			debug = readDebug(location.search, sessionStorage.getItem(DEBUG_KEY) === 'on');
			sessionStorage.setItem(DEBUG_KEY, debug ? 'on' : 'off');
		} catch {
			debug = readDebug(location.search, false);
		}
		try {
			tester = readTester(location.search, localStorage.getItem(TESTER_KEY));
			if (tester === null) localStorage.removeItem(TESTER_KEY);
			else localStorage.setItem(TESTER_KEY, tester);
		} catch {
			tester = readTester(location.search, null);
		}
		// A friend link: the score screen of today offers to add the friend (plan 2026-11-30-names-and-friends).
		try {
			const friend = readFriend(location.search);
			if (friend) localStorage.setItem(FRIEND_KEY, friend);
		} catch {
			// No storage: the link does nothing.
		}
		hideParams();
	});

	// The tester code and a friend code must not stay in the address bar.
	async function hideParams() {
		const url = new URL(location.href);
		if (!url.searchParams.has('tester') && !url.searchParams.has('friend')) return;
		url.searchParams.delete('tester');
		url.searchParams.delete('friend');
		await tick(); // The router must be ready.
		try {
			await goto(url, { shallow: true, replace: true });
		} catch (error) {
			console.error(error);
		}
	}
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<link rel="preload" as="font" type="font/woff2" href={fellScUrl} crossorigin="anonymous" />
	<link rel="preload" as="font" type="font/woff2" href={alegreyaUrl} crossorigin="anonymous" />
	<!-- The icon on the iPad and iPhone home screen. -->
	<link rel="apple-touch-icon" href={asset('apple-touch-icon.png')} />
</svelte:head>

<div class="page">
	<header><a class="logo display" href={resolve('/')}>Wunderlost</a></header>
	<main>{@render children()}</main>
	<footer class="muted">
		<a href={resolve('/how-to-play')}>How to play</a> · <a href={resolve('/privacy')}>Privacy</a><span class="version"> · <span>v{versionLabel(__APP_VERSION__)}</span></span>
	</footer>
	{#if debug}<div class="debug"><DebugBar tester={tester !== null} /></div>{/if}
</div>

<style>
	/* The window never scrolls. Only a long page scrolls inside main. */
	.page {
		display: grid;
		grid-template-rows: auto minmax(0, 1fr) auto;
		gap: 1rem;
		height: 100dvh;
		max-width: 46rem;
		margin: 0 auto;
		padding: 0.75rem 1rem 1.5rem;
	}

	.logo {
		display: inline-block;
		padding: 0.3rem 0;
		color: var(--ink);
		font-size: 2rem;
		text-decoration: none;
	}

	main {
		display: grid;
		align-content: start;
		gap: 1rem;
		min-width: 0;
		overflow-y: auto;
		/* The text for screen readers is absolutely placed. Without this, it can stick out of main and scroll the window. */
		position: relative;
		/* Room for the focus outline. */
		padding: 0.3rem;
	}

	/* The end screen uses the full width of the window (owner, 2026-11-30). It is a dashboard: the links go to the right of the
	   logo, so no band is under the columns (owner, 2026-11-30: "remove the footer background from the score screen"). */
	.page:has(:global(.voyage-end)) {
		max-width: none;
		grid-template: auto minmax(0, 1fr) / minmax(0, 1fr) auto;
		padding-bottom: 0.75rem;
	}

	.page:has(:global(.voyage-end)) > :is(main, .debug) {
		grid-column: 1 / -1;
	}

	.page:has(:global(.voyage-end)) > footer {
		grid-area: 1 / 2;
		align-self: center;
	}

	/* A small phone: the logo and the links get smaller, so they fit on one line. */
	@media (max-width: 24rem) {
		.page:has(:global(.voyage-end)) .logo {
			font-size: 1.6rem;
		}

		.page:has(:global(.voyage-end)) > footer {
			font-size: 0.85rem;
		}

		.page:has(:global(.voyage-end)) footer a {
			padding-inline: 0.2rem;
		}
	}

	/* Two or three columns: the page does not scroll. Each column scrolls by itself (EndScreen.svelte). */
	.page:has(:global(.voyage-end:is(.two, .three))) main {
		grid-template-rows: minmax(0, 1fr);
	}

	/* The start screen (item J) fills main, so its two groups spread over the height. From 60rem it uses the full width. */
	.page:has(:global(.start-b)) main {
		grid-template-rows: minmax(0, 1fr);
	}

	@media (min-width: 60rem) {
		.page:has(:global(.start-b)) {
			max-width: none;
		}
	}

	/* A map screen fills the window, so the frame around it hides. */
	.page:has(:global(.stage)) > :not(main) {
		display: none;
	}

	footer {
		font-size: 1rem;
		text-align: center;
	}

	/* Tap targets of at least 44 px (spec section 9.3, item 4). */
	footer a {
		display: inline-block;
		padding: 0.7rem 0.4rem;
	}

	/* The version: the same space at the sides as the links. */
	footer .version span {
		padding: 0 0.4rem;
	}

	/* On a phone, the header line of the score screen has no room for the version next to the logo and the links: the logo was
	   over the links. The version does not show there. The other pages show it in the footer. */
	@media (max-width: 34rem) {
		.page:has(:global(.voyage-end)) > footer .version {
			display: none;
		}
	}
</style>
