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

	<h2 id="map-data">Map data</h2>
	<p class="muted">
		Map data: Natural Earth (public domain). Rivers: HydroRIVERS (Lehner and Grill, 2013), from the HydroSHEDS version 1 database,
		<a href="https://www.hydrosheds.org">www.hydrosheds.org</a>.
	</p>
	<!-- The credit that the HydroSHEDS v1 License Agreement asks for (Exhibit B), word for word (item K, R1). -->
	<p class="muted">
		This product Wunderlost incorporates data from the HydroSHEDS version 1 database which is © World Wildlife Fund, Inc.
		(2006-2022) and has been used herein under license. WWF has not evaluated the data as altered and incorporated within
		Wunderlost, and therefore gives no warranty regarding its accuracy, completeness, currency or suitability for any particular
		purpose. Portions of the HydroSHEDS v1 database incorporate data which are the intellectual property rights of © USGS
		(2006-2008), NASA (2000-2005), ESRI (1992-1998), CIAT (2004-2006), UNEP-WCMC (1993), WWF (2004), Commonwealth of
		Australia (2007), and Her Royal Majesty and the British Crown and are used under license. The HydroSHEDS v1 database and
		more information are available at https://www.hydrosheds.org.
	</p>
	<ul class="muted">
		<li>
			Lehner, B., Grill, G. (2013): Global river hydrography and network routing: baseline data and new approaches to study the
			world's large river systems. Hydrological Processes, 27(15): 2171–2186.
		</li>
		<li>
			Lehner, B., Verdin, K., Jarvis, A. (2008): New global hydrography derived from spaceborne elevation data. Eos,
			Transactions, AGU, 89(10): 93-94.
		</li>
	</ul>

	<!-- HydroSHEDS v1 License Agreement, clauses 2.1.2 and 2.1.3: the terms for the players. The owner approved them on 2026-12-01. -->
	<h2 id="map-data-terms">Map data terms</h2>
	<p>These terms are for the river data of the map. The river data comes from HydroRIVERS.</p>
	<ul>
		<li>You can use the river data only in Wunderlost, when you play the game.</li>
		<li>Do not copy, extract or save the river data or a part of it.</li>
		<li>Do not give, sell or share the river data with other persons, alone or as a part of a different product.</li>
		<li>Do not decompile, reverse engineer or disassemble the river data or the files that hold it.</li>
		<li>WWF gives no warranty for the river data. See the credit in "Map data".</li>
	</ul>
</article>
