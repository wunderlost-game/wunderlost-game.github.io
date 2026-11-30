<script lang="ts">
	import { resolve } from '$app/paths';
	import Mark from '#lib/ui/Mark.svelte';
</script>

<svelte:head><title>How to play · Wunderlost</title></svelte:head>

<article>
	<h1>How to play</h1>
	<p>
		Each day has 5 questions from 5 different categories. Questions 1 and 2 are the easiest. Question
		5 is the hardest. A new puzzle starts every day at 00:00 UTC. You can play each puzzle once.
	</p>

	<h2>Pick countries</h2>
	<ul>
		<li>Tap a country on the map, or type 2 or more letters in the search box.</li>
		<li>Pick 1, 2 or 3 different countries. Tap a pick again to remove it.</li>
		<li>After 3 picks, you can risk a 4th pick.</li>
		<li>A territory counts as its country. For example, Greenland counts as Denmark.</li>
		<li>Select "Lock in" when you are ready. There is no time limit.</li>
	</ul>

	<h2>Score</h2>
	<ul>
		<li>Each correct pick gives +10. Each wrong pick gives −5.</li>
		<li>3 picks, all correct: the game multiplies the score by 2 (60).</li>
		<li>4 picks, all correct: the game multiplies the score by 3 (120).</li>
		<li>4 picks, one or more wrong: you lose all the +10 points and keep the −5 points.</li>
	</ul>

	<h2>Example</h2>
	<p>The question is "Pick countries that won the FIFA Men's World Cup".</p>
	<div class="table">
		<table>
			<thead>
				<tr><th scope="col">Your picks</th><th scope="col">Result</th><th scope="col">Score</th></tr>
			</thead>
			<tbody>
				<tr><td>Brazil, Germany, Mexico</td><td><Mark ok /> <Mark ok /> <Mark ok={false} /><span class="sr-only">correct, correct, wrong</span></td><td>10 + 10 − 5 = 15</td></tr>
				<tr><td>Brazil, Germany, Italy</td><td><Mark ok /> <Mark ok /> <Mark ok /><span class="sr-only">correct, correct, correct</span></td><td>30 × 2 = 60</td></tr>
				<tr><td>Brazil, Germany, Italy, France</td><td><Mark ok /> <Mark ok /> <Mark ok /> <Mark ok /><span class="sr-only">correct, correct, correct, correct</span></td><td>40 × 3 = 120</td></tr>
				<tr><td>Brazil, Germany, Italy, Mexico</td><td><Mark ok /> <Mark ok /> <Mark ok /> <Mark ok={false} /><span class="sr-only">correct, correct, correct, wrong</span></td><td>You lost the gamble: −5</td></tr>
			</tbody>
		</table>
	</div>
	<p>The best score for a day is 600.</p>
	<p><a class="button primary" href={resolve('/')}>Go to today's puzzle</a></p>
</article>

<style>
	.table {
		overflow-x: auto;
	}

	table {
		border-collapse: collapse;
	}

	th,
	td {
		padding: 0.3rem 0.6rem;
		border-bottom: 1px solid var(--sepia);
		text-align: left;
	}
</style>
