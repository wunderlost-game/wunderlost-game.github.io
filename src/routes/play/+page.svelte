<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api } from '#lib/api/client';
	import { load, loading, lockIn, next, type Play } from '#lib/game/play';
	import Countdown from '#lib/ui/Countdown.svelte';
	import EndScreenView from '#lib/ui/end/EndScreen.svelte';
	import MapHost from '#lib/ui/MapHost.svelte';
	import QuestionView from '#lib/ui/QuestionView.svelte';
	import RevealView from '#lib/ui/RevealView.svelte';

	let play = $state<Play>(loading);
	let busy = $state(false);
	/** A past day from the calendar (plan 2026-11-30-past-days), or null for today. */
	let date = $state<string | null>(null);
	const late = $derived(
		date && play.puzzle
			? `Late voyage · ${new Date(`${play.puzzle.date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}`
			: null
	);

	async function run(step: () => Promise<Play>) {
		if (busy) return;
		busy = true;
		try {
			play = await step();
		} finally {
			busy = false;
		}
	}

	const start = () => run(() => load(api, date ?? undefined));
	const submit = () => run(() => lockIn(api, $state.snapshot(play)));
	const retry = () => (play.retry === 'lockIn' ? submit() : start());

	// After the last question of today, the results are on the home page. A past day shows its results here.
	$effect(() => {
		if (play.phase.kind === 'done' && !date) void goto(resolve('/'), { replaceState: true });
	});

	onMount(() => {
		// The site is prerendered, so the date comes from the address in the browser.
		const param = new URLSearchParams(location.search).get('date');
		date = param && /^\d{4}-\d{2}-\d{2}$/.test(param) ? param : null;
		start();
	});
</script>

<svelte:head><title>Play · Wunderlost</title></svelte:head>

<!-- One map for the whole day: the questions and the reveals show on it. -->
<MapHost>
	{#if play.phase.kind === 'loading' || (play.phase.kind === 'done' && !date)}
		<p class="muted">{date ? 'Wait for the puzzle.' : "Wait for today's puzzle."}</p>
	{:else if play.phase.kind === 'done' && play.puzzle}
		<EndScreenView puzzle={play.puzzle} past />
	{:else if play.phase.kind === 'failed'}
		<p class="message" role="alert">{play.message}</p>
		<p><button class="button" onclick={retry} disabled={busy}>Retry</button></p>
	{:else if play.phase.kind === 'empty'}
		<p class="message">{play.message}</p>
		<p>The next puzzle starts in {#key play}<Countdown onzero={start} />{/key}</p>
		<p><a class="button" href={resolve('/')}>Home</a></p>
	{:else if play.puzzle && play.phase.kind === 'question'}
		{#key `${play.puzzle.date}:${play.phase.index}`}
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
				{late}
			/>
		{/key}
	{:else if play.puzzle && play.phase.kind === 'reveal'}
		{@const question = play.puzzle.questions[play.phase.index]}
		{#if question.reveal}
			{#key `${play.puzzle.date}:${play.phase.index}`}
				<RevealView
					{question}
					total={play.puzzle.questions.length}
					reveal={question.reveal}
					nextLabel={play.puzzle.questions.some((q) => !q.reveal) ? 'Next question' : 'See results'}
					onnext={() => (play = next($state.snapshot(play)))}
					{late}
				/>
			{/key}
		{/if}
	{/if}
</MapHost>
