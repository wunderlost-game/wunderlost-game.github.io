<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { category } from '#lib/game/categories';
	import { NUMERALS, rankOf } from '#lib/game/end';
	import { formatScore } from '#lib/game/score';
	import { SITE, readResult, type SharedResult } from '#lib/game/share';
	import { formatDate } from '#lib/game/time';
	import Mark from '#lib/ui/Mark.svelte';
	import RankName from '#lib/ui/end/RankName.svelte';

	/**
	 * B (owner pick, 2026-11-30): the page of a result link. The link holds the result (share.ts), and the page shows it with no
	 * country names, so it does not give the answers away. Undefined before the page reads the link: the site is prerendered,
	 * so it reads the link in the browser only.
	 */
	let result = $state<SharedResult | null>();
	/** The day of the result, seen from today (UTC). */
	let when = $state<'past' | 'today' | 'future'>('today');

	onMount(() => {
		result = readResult(location.search);
		const today = new Date().toISOString().slice(0, 10);
		if (result) when = result.date === today ? 'today' : result.date < today ? 'past' : 'future';
	});
</script>

<svelte:head>
	<title>A result · Wunderlost</title>
	<!-- The preview of the link in a chat app. The page is static, so the preview is the same for each result. -->
	<meta property="og:title" content="A Wunderlost result" />
	<meta property="og:description" content="Wunderlost has 5 questions each day. You pick the countries on a globe. Can you do better?" />
	<meta property="og:type" content="website" />
	<meta property="og:image" content="https://{SITE}/og.png" />
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

{#if result}
	<article class="result">
		<header>
			<h1>Puzzle #{result.number}</h1>
			<p class="muted">{formatDate(result.date)}</p>
		</header>
		<p class="total display">{formatScore(result.score)} <span class="muted">points</span></p>
		<RankName name={rankOf(result.score).name} />
		<ol class="lines">
			{#each result.lines as line, i (i)}
				{@const right = line.marks.filter(Boolean).length}
				<li>
					<span class="n" aria-hidden="true">{NUMERALS[i]}</span>
					<span>{category(line.category).short}</span>
					<span>
						<span class="sr-only">{right} right, {line.marks.length - right} wrong.</span>
						<span aria-hidden="true">{#each line.marks as ok, j (j)}<span class={ok ? 'ok' : 'bad'}><Mark {ok} /></span>{/each}</span>
					</span>
					<span class="mult">
						{#if line.multiplier !== 1}<span class="sr-only">times {line.multiplier}.</span><span aria-hidden="true">×{line.multiplier}</span>{/if}
					</span>
				</li>
			{/each}
		</ol>
		<p>Can you do better?</p>
		<p class="go">
			{#if when !== 'future'}
				<a class="button primary" href={when === 'today' ? resolve('/play') : `${resolve('/play')}?date=${result.date}`}>Play puzzle #{result.number}</a>
			{/if}
			{#if when !== 'today'}<a class="button" class:primary={when === 'future'} href={resolve('/')}>Play today</a>{/if}
		</p>
	</article>
{:else if result === null}
	<p class="message">This link has no result.</p>
	<p><a class="button primary" href={resolve('/')}>Play today</a></p>
{/if}

<style>
	.result {
		display: grid;
		gap: 0.9rem;
		justify-items: start;
	}

	.result p,
	h1 {
		margin: 0;
	}

	header p {
		margin-top: 0.2rem;
	}

	.total {
		font-size: 3rem;
		line-height: 1;
		font-variant-numeric: lining-nums tabular-nums;
	}

	.lines {
		display: grid;
		gap: 0.4rem;
		width: min(100%, 24rem);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* As a closed line of the logbook on the score screen. */
	.lines li {
		display: grid;
		grid-template-columns: 2.2rem minmax(0, 1fr) auto 2.2rem;
		align-items: baseline;
		gap: 0.5rem;
		padding: 0.5rem 0.8rem;
		background: var(--card);
		box-shadow: var(--rule);
	}

	.n {
		font-family: var(--font-display);
		color: var(--sepia);
	}

	.ok {
		color: var(--right-text);
	}

	.bad {
		color: var(--wrong-text);
	}

	.mult {
		font-weight: 700;
	}

	.go {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
	}
</style>
