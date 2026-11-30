<svelte:head><title>Privacy · Wunderlost</title></svelte:head>

<article>
	<h1>Privacy</h1>
	<p>Wunderlost does not ask for your real name or your email address. A name for the boards is optional.</p>

	<h2>What the game stores</h2>
	<ul>
		<li>An anonymous player ID. Your browser gets it on your first visit.</li>
		<li>Your picks and your score for each question, and the time of each play.</li>
		<li>
			If you save a name: the name, a friend code and the list of your friends. Players who finish the puzzle of the day see
			your name and your points of that day on the world board. You can stay off the world board. Your friends see your
			name, your points of the day and your friend code.
		</li>
		<li>
			A player who has your friend code can see your name and can add you as a friend. The game does not ask you first.
			You can remove a friend, and you can get a new code.
		</li>
		<li>The IP address and the browser name of each sign-in. Supabase keeps them with your player ID.</li>
	</ul>

	<h2>Service providers</h2>
	<ul>
		<li>Supabase keeps the questions, the player IDs and the plays.</li>
		<li>GitHub serves the website (GitHub Pages).</li>
		<li>Both keep standard server logs. These logs include IP addresses.</li>
	</ul>

	<h2>Your browser</h2>
	<ul>
		<li>The site keeps the Supabase session in local storage. The session holds your player ID.</li>
		<li>A tester link also keeps a tester code in local storage. Other players have no tester code.</li>
		<li>A friend link keeps the friend code in local storage until you add the friend or say no.</li>
		<li>If you clear the site data, you get a new player ID. Your streak starts again.</li>
		<li>The site has no analytics. It loads no fonts, scripts or trackers from other companies.</li>
	</ul>

	<p class="muted">Map data: Natural Earth (public domain).</p>
</article>
