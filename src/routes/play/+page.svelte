<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { api } from '#lib/api/client';
	import { load, loading, lockIn, next, type Play } from '#lib/game/play';
	import Countdown from '#lib/ui/Countdown.svelte';
	import MapHost from '#lib/ui/MapHost.svelte';
	import QuestionView from '#lib/ui/QuestionView.svelte';
	import RevealView from '#lib/ui/RevealView.svelte';

	let play = $state<Play>(loading);
	let busy = $state(false);

	async function run(step: () => Promise<Play>) {
		if (busy) return;
		busy = true;
		try {
			play = await step();
		} finally {
			busy = false;
		}
	}

	const start = () => run(() => load(api));
	const submit = () => run(() => lockIn(api, $state.snapshot(play)));
	const retry = () => (play.retry === 'lockIn' ? submit() : start());

	// After the last question, the results are on the home page.
	$effect(() => {
		if (play.phase.kind === 'done') void goto(resolve('/'), { replaceState: true });
	});

	onMount(start);
</script>

<svelte:head><title>Play · Wunderlost</title></svelte:head>

<!-- One map for the whole day: the questions and the reveals show on it. -->
<MapHost>
	{#if play.phase.kind === 'loading' || play.phase.kind === 'done'}
		<p class="muted">Wait for today's puzzle.</p>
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
				/>
			{/key}
		{/if}
	{/if}
</MapHost>
