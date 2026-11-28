<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>How to play · Wunderlost</title></svelte:head>

<article>
	<h1>How to play</h1>
	<p>
		Each day has 3 questions from 3 categories. Question 1 is the easiest. Question 3 is the
		hardest. A new puzzle starts every day at 00:00 UTC. You can play each puzzle once.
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
		<li>Each correct pick gives +100. Each wrong pick gives −50.</li>
		<li>3 picks, all correct: the game multiplies the score by 2 (600).</li>
		<li>4 picks, all correct: the game multiplies the score by 3 (1,200).</li>
		<li>4 picks, one or more wrong: you lose all the +100 points and keep the −50 points.</li>
	</ul>

	<h2>Example</h2>
	<p>The question is "Pick countries that won the FIFA Men's World Cup".</p>
	<div class="table">
		<table>
			<thead>
				<tr><th scope="col">Your picks</th><th scope="col">Result</th><th scope="col">Score</th></tr>
			</thead>
			<tbody>
				<tr><td>Brazil, Germany, Mexico</td><td>✓ ✓ ✗</td><td>100 + 100 − 50 = 150</td></tr>
				<tr><td>Brazil, Germany, Italy</td><td>✓ ✓ ✓</td><td>300 × 2 = 600</td></tr>
				<tr><td>Brazil, Germany, Italy, France</td><td>✓ ✓ ✓ ✓</td><td>400 × 3 = 1,200</td></tr>
				<tr><td>Brazil, Germany, Italy, Mexico</td><td>✓ ✓ ✓ ✗</td><td>You lost the gamble: −50</td></tr>
			</tbody>
		</table>
	</div>
	<p>The best score for a day is 3,600.</p>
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
