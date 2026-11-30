<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { practice } from '#lib/api/client';
	import type { PracticeApi } from '#lib/api/game';
	import type { PracticeStats } from '#lib/api/types';
	import { TESTER_KEY, readTester } from '#lib/game/debug';
	import { load, loading, lockIn, next, type Play } from '#lib/game/play';
	import { formatScore } from '#lib/game/score';
	import { resultLines, totalScore } from '#lib/game/share';
	import MapHost from '#lib/ui/MapHost.svelte';
	import Mark from '#lib/ui/Mark.svelte';
	import QuestionView from '#lib/ui/QuestionView.svelte';
	import RevealView from '#lib/ui/RevealView.svelte';

	let play = $state<Play>(loading);
	let busy = $state(false);
	let code = $state<string | null>(null);
	let missing = $state(false);
	let stats = $state<PracticeStats | null>(null);
	let day: PracticeApi | undefined;

	async function run(step: () => Promise<Play>) {
		if (busy) return;
		busy = true;
		try {
			play = await step();
		} finally {
			busy = false;
		}
	}

	// The day ends after "See results", which does not go through run(). So the stats load here.
	$effect(() => {
		if (play.phase.kind !== 'done' || !day) return;
		day.getMyPracticeStats().then(
			(value) => (stats = value),
			(error: unknown) => console.error(error) // The results show with no stats line.
		);
	});

	const start = () => run(() => load(day!));
	const submit = () => run(() => lockIn(day!, $state.snapshot(play)));
	const retry = () => (play.retry === 'lockIn' ? submit() : start());

	function again() {
		if (code === null) return;
		day = practice(code);
		stats = null;
		play = loading;
		void start();
	}

	const show = (value: number | null) => (value === null ? '–' : value);

	onMount(() => {
		try {
			// The page mounts before the layout stores a code from the address, so it reads the address too.
			code = readTester(location.search, localStorage.getItem(TESTER_KEY));
		} catch {
			code = readTester(location.search, null);
		}
		if (code === null) {
			missing = true;
			return;
		}
		day = practice(code);
		void start();
	});
</script>

<svelte:head><title>Practice · Wunderlost</title></svelte:head>

<!-- On a question or a reveal, the map covers the page. One map for the whole day: the questions and the reveals show on it. -->
<MapHost>
	{#if play.phase.kind !== 'question' && play.phase.kind !== 'reveal'}
		<h1>Practice day</h1>
		<p class="muted">Practice scores do not change your streak or your statistics.</p>
	{/if}

	{#if missing}
		<p class="message">You need a tester link to practice.</p>
		<p><a class="button" href={resolve('/')}>Home</a></p>
	{:else if play.phase.kind === 'loading'}
		<p class="muted">Wait for your practice day.</p>
	{:else if play.phase.kind === 'failed'}
		<p class="message" role="alert">{play.message}</p>
		{#if play.retry}<p><button class="button" onclick={retry} disabled={busy}>Retry</button></p>{/if}
		<p><a class="button" href={resolve('/')}>Home</a></p>
	{:else if play.phase.kind === 'empty'}
		<p class="message">The game has too few questions for a practice day.</p>
		<p><a class="button" href={resolve('/')}>Home</a></p>
	{:else if play.puzzle && play.phase.kind === 'question'}
		{#key play.phase.index}
			<QuestionView
				question={play.puzzle.questions[play.phase.index]}
				total={play.puzzle.questions.length}
				picks={play.picks}
				{busy}
				message={play.message}
				canRetry={play.retry === 'lockIn'}
				onchange={(picks) => (play.picks = picks)}
				onlockin={submit}
				onretry={retry}
			/>
		{/key}
	{:else if play.puzzle && play.phase.kind === 'reveal'}
		{@const question = play.puzzle.questions[play.phase.index]}
		{#if question.reveal}
			{#key play.phase.index}
				<RevealView
					{question}
					total={play.puzzle.questions.length}
					reveal={question.reveal}
					nextLabel={play.puzzle.questions.some((q) => !q.reveal) ? 'Next question' : 'See results'}
					onnext={() => (play = next($state.snapshot(play)))}
				/>
			{/key}
		{/if}
	{:else if play.puzzle && play.phase.kind === 'done'}
		<section class="results">
			<p class="total display">{formatScore(totalScore(play.puzzle))} <span class="muted">points</span></p>
			<table>
				<tbody>
					{#each resultLines(play.puzzle) as line, i (i)}
						<tr>
							<th scope="row">{line.label}</th>
							<td>
								{#each [...line.marks] as mark, j (j)}<span class={mark === '✓' ? 'ok' : 'bad'}><Mark ok={mark === '✓'} /></span>{/each}
								<span class="sr-only">{[...line.marks].map((m) => (m === '✓' ? 'correct' : 'wrong')).join(', ')}</span>
							</td>
							<td>{line.multiplier}</td>
							<td class="num">{formatScore(line.score)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if stats}
				<p>
					Practice days: {stats.finished} · Average: {show(stats.average)} · Best: {show(stats.best)}
				</p>
			{/if}
			<p>
				<button class="button primary" onclick={again} disabled={busy}>Practice again</button>
				<a class="button" href={resolve('/')}>Home</a>
			</p>
		</section>
	{/if}
</MapHost>

<style>
	.results p {
		margin: 0.3rem 0;
	}

	.total {
		font-size: 3rem;
	}

	table {
		border-collapse: collapse;
		font-size: 1.2rem;
	}

	th,
	td {
		padding: 0.2rem 0.8rem 0.2rem 0;
		text-align: left;
	}

	.num {
		text-align: right;
		font-variant-numeric: lining-nums tabular-nums;
	}
</style>
