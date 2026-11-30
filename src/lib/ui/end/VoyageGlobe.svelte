<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
	import type { Puzzle } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { NUMERALS } from '#lib/game/end';
	import type { World } from '#lib/game/map';
	import { clampZoom, pinsOf, sphereLand, turnBy, voyageStops, type Land, type Stop } from '#lib/game/voyage';
	import { CHECK, CROSS } from '../Mark.svelte';

	let { puzzle }: { puzzle: Puzzle } = $props();

	/** The turn from one question to the next, and the time at each question when the tour runs by itself. */
	const TURN_MS = 1100;
	const STAY_MS = 3200;
	const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	let canvas = $state<HTMLCanvasElement>();
	let stops = $state<Stop[]>([]);
	let index = $state(0);
	/** After the first touch the tour stops for good and the caption is read aloud. */
	let tapped = $state(false);
	let land: Land[] = [];
	/** The colours and the hatch of a missed answer, read once when the map data loads. */
	let ink: Record<string, string> = {};
	let missed: CanvasPattern | string = '';
	type View = { centre: [number, number]; zoom: number };
	/** What the globe shows now. A drag or a zoom changes it (owner, 2026-11-30: "rotate/zoom in the globe freely"). */
	let view: View | null = null;
	/** The turn to a question. A drag stops it where it is. */
	let turn: { from: View; to: View; at: number } | null = null;
	/** The radius of the globe in CSS pixels at the last draw, for the drag. */
	let radius = 1;
	/** The pointers on the globe, and the spread and zoom at the start of a pinch. */
	const pointers = new Map<number, { x: number; y: number }>();
	let pinch: { spread: number; zoom: number } | null = null;
	let timer = 0;
	let frame = 0;

	const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

	function redraw() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(draw);
	}

	/** Turns the globe to question `i`. With reduced motion, the globe jumps. */
	function goTo(i: number) {
		index = i;
		const to = { centre: stops[i].centre, zoom: stops[i].zoom };
		turn = reduced || !view ? null : { from: view, to, at: performance.now() };
		if (!turn) view = to;
		redraw();
	}

	function next() {
		if (stops.length > 1) goTo((index + 1) % stops.length);
	}

	/** The first touch of the globe or of a button stops the tour for good. */
	function stopTour() {
		tapped = true;
		clearInterval(timer);
	}

	function choose(i: number) {
		stopTour();
		goTo(i);
	}

	const spread = () => {
		const [a, b] = [...pointers.values()];
		return Math.hypot(a.x - b.x, a.y - b.y) || 1;
	};

	function down(e: PointerEvent) {
		if (!view) return;
		stopTour();
		turn = null;
		canvas?.setPointerCapture(e.pointerId);
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		pinch = pointers.size === 2 ? { spread: spread(), zoom: view.zoom } : null;
	}

	function move(e: PointerEvent) {
		const last = pointers.get(e.pointerId);
		if (!last || !view) return;
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		// One pointer turns the globe. Two pointers zoom it.
		if (pinch && pointers.size === 2) view = { ...view, zoom: clampZoom((pinch.zoom * spread()) / pinch.spread) };
		else if (pointers.size === 1) view = { ...view, centre: turnBy(view.centre, e.clientX - last.x, e.clientY - last.y, radius) };
		redraw();
	}

	function up(e: PointerEvent) {
		pointers.delete(e.pointerId);
		pinch = null;
	}

	/** The wheel zooms. At the end of the zoom range, the wheel scrolls the page again. */
	function wheel(e: WheelEvent) {
		if (!view) return;
		const zoom = clampZoom(view.zoom * Math.exp(-e.deltaY * 0.002));
		if (zoom === view.zoom) return;
		e.preventDefault();
		stopTour();
		turn = null;
		view = { ...view, zoom };
		redraw();
	}

	/** The hatch of a missed answer, in the right seal colour (as on the reveal). */
	function hatch(g: CanvasRenderingContext2D, colour: string): CanvasPattern | string {
		const tile = document.createElement('canvas');
		tile.width = tile.height = 8;
		const t = tile.getContext('2d');
		if (!t) return colour;
		t.strokeStyle = colour;
		t.lineWidth = 1.2;
		t.beginPath();
		t.moveTo(0, 8);
		t.lineTo(8, 0);
		t.moveTo(-2, 2);
		t.lineTo(2, -2);
		t.moveTo(6, 10);
		t.lineTo(10, 6);
		t.stroke();
		return g.createPattern(tile, 'repeat') ?? colour;
	}

	/** Reads the colours and makes the hatch once. */
	function setup(c: HTMLCanvasElement) {
		const css = getComputedStyle(c);
		for (const name of ['sea', 'sepia', 'vellum', 'ink', 'right-land', 'wrong-land', 'right-seal', 'wrong-seal', 'on-wax'])
			ink[name] = css.getPropertyValue(`--${name}`).trim();
		const g = c.getContext('2d');
		if (g) missed = hatch(g, ink['right-seal']);
	}

	function draw(now: number) {
		const c = canvas;
		if (!c || !stops.length) return;
		const w = c.clientWidth;
		const h = Math.round(w * 0.86);
		const dpr = Math.min(2, devicePixelRatio || 1);
		if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
			c.width = Math.round(w * dpr);
			c.height = Math.round(h * dpr);
		}
		const g = c.getContext('2d');
		if (!g || !w) return;
		const col = (name: string) => ink[name.slice(2)];
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.clearRect(0, 0, w, h);

		const to = stops[index];
		if (turn) {
			const k = ease(Math.max(0, Math.min(1, (now - turn.at) / TURN_MS)));
			const { from, to: end } = turn;
			view = k < 1 ? { centre: geoInterpolate(from.centre, end.centre)(k), zoom: from.zoom + (end.zoom - from.zoom) * k } : end;
			if (k === 1) turn = null;
		}
		view ??= { centre: to.centre, zoom: to.zoom };
		const { centre, zoom } = view;
		const base = Math.min(w, h) / 2 - 6;
		radius = base * zoom;
		const proj = geoOrthographic().rotate([-centre[0], -centre[1]]).scale(base * zoom).translate([w / 2, h / 2]).clipAngle(90);
		const path = geoPath(proj, g);

		g.save();
		g.beginPath();
		g.arc(w / 2, h / 2, base, 0, 2 * Math.PI);
		g.clip();
		g.beginPath();
		path({ type: 'Sphere' });
		g.fillStyle = col('--sea');
		g.fill();
		g.beginPath();
		path(geoGraticule10());
		g.strokeStyle = col('--sepia');
		g.globalAlpha = 0.2;
		g.lineWidth = 0.5;
		g.stroke();
		g.globalAlpha = 1;
		g.beginPath();
		for (const f of land) path(f);
		g.fillStyle = col('--vellum');
		g.fill();
		for (const f of land) {
			const shade = to.states.get(f.properties.code ?? '');
			if (!shade) continue;
			g.beginPath();
			path(f);
			g.fillStyle = shade === 'miss' ? missed : col(shade === 'ok' ? '--right-land' : '--wrong-land');
			g.fill();
		}
		g.beginPath();
		for (const f of land) path(f);
		g.strokeStyle = col('--ink');
		g.globalAlpha = 0.5;
		g.lineWidth = 0.5;
		g.stroke();
		g.globalAlpha = 1;
		// The voyage so far: a dotted line through the middle of each question up to this one.
		const line = stops.slice(0, index + 1).map((s) => s.centre);
		if (line.length > 1) {
			g.beginPath();
			path({ type: 'LineString', coordinates: line } as import('geojson').LineString);
			g.setLineDash([3, 3]);
			g.strokeStyle = col('--ink');
			g.lineWidth = 1.3;
			g.stroke();
			g.setLineDash([]);
		}
		if (!turn)
			for (const s of to.seals) {
				if (geoDistance(s.pin, centre) > Math.PI / 2) continue;
				const p = proj(s.pin);
				if (!p) continue;
				g.beginPath();
				g.arc(p[0] + 0.8, p[1] + 1.2, 7, 0, 2 * Math.PI);
				g.fillStyle = 'rgb(43 31 22 / 0.3)';
				g.fill();
				g.beginPath();
				g.arc(p[0], p[1], 7, 0, 2 * Math.PI);
				g.fillStyle = col(s.correct ? '--right-seal' : '--wrong-seal');
				g.fill();
				// The mark of the seal: the pen strokes of Mark.svelte (16 × 16) at half size.
				g.save();
				g.translate(p[0] - 4, p[1] - 4);
				g.scale(0.5, 0.5);
				g.strokeStyle = col('--on-wax');
				g.lineWidth = 3.4;
				g.lineCap = 'round';
				g.lineJoin = 'round';
				for (const d of s.correct ? CHECK : CROSS) g.stroke(new Path2D(d));
				g.restore();
			}
		g.restore();
		g.beginPath();
		g.arc(w / 2, h / 2, base, 0, 2 * Math.PI);
		g.strokeStyle = col('--ink');
		g.lineWidth = 1.4;
		g.stroke();
		if (turn) frame = requestAnimationFrame(draw);
	}

	onMount(() => {
		let alive = true;
		let visible = false;
		fetch(asset('map/world.json'))
			.then((r) => r.json())
			.then((world: World) => {
				if (!alive) return;
				land = sphereLand(world);
				if (canvas) setup(canvas);
				stops = voyageStops(puzzle, pinsOf(land));
				redraw();
			})
			.catch((error) => console.error(error));
		const watch = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
		const size = new ResizeObserver(redraw);
		if (canvas) {
			watch.observe(canvas);
			size.observe(canvas);
			// Not passive: the wheel zooms the globe and does not scroll the page.
			canvas.addEventListener('wheel', wheel, { passive: false });
		}
		// The tour runs one round and stops when it is back at the first question.
		if (!reduced)
			timer = window.setInterval(() => {
				if (!visible || document.visibilityState !== 'visible') return;
				next();
				if (index === 0) clearInterval(timer);
			}, STAY_MS);
		return () => {
			alive = false;
			canvas?.removeEventListener('wheel', wheel);
			watch.disconnect();
			size.disconnect();
			clearInterval(timer);
			cancelAnimationFrame(frame);
		};
	});
</script>

<!-- A1 (owner pick, 2026-11-30). The figure stays hidden when the map data does not load. -->
<figure class="voyage" data-stamp hidden={!stops.length}>
	<h2 class="sr-only">The voyage on the globe</h2>
	<canvas
		bind:this={canvas}
		aria-hidden="true"
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
	></canvas>
	{#if stops.length > 1}
		<!-- Owner, 2026-11-30: "a button to select a specific question to view the answers. don't change questions on click." -->
		<div class="questions" role="group" aria-label="Show a question on the globe">
			{#each stops as s, i (s.question)}
				<button type="button" class="button" aria-pressed={i === index} aria-label="Question {s.question}: {category(s.category).short}" onclick={() => choose(i)}>
					{NUMERALS[s.question - 1] ?? s.question}
				</button>
			{/each}
		</div>
	{/if}
	<ul class="key">
		<li><i class="right"></i>Correct</li>
		<li><i class="wrong"></i>Wrong</li>
		<li><i class="miss"></i>Missed</li>
	</ul>
	<figcaption>
		<span aria-live={tapped ? 'polite' : 'off'}>
			{#if stops[index]}Question {stops[index].question} of {puzzle.questions.length} · {category(stops[index].category).short}{/if}
		</span>
		<span class="muted">Drag to turn the globe. Pinch or scroll to zoom.</span>
	</figcaption>
</figure>

<style>
	.voyage {
		display: grid;
		gap: 0.4rem;
		margin: 0;
	}

	/* The display rule above beats the browser's own [hidden] rule, so hidden needs its own rule. */
	.voyage[hidden] {
		display: none;
	}

	canvas {
		display: block;
		width: 100%;
		aspect-ratio: 1 / 0.86;
		/* The globe takes the drag and the pinch. Outside the globe, a finger scrolls the page. */
		touch-action: none;
		cursor: grab;
	}

	canvas:active {
		cursor: grabbing;
	}

	.questions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.questions .button {
		min-width: 3rem;
		padding: 0 0.6rem;
		font-variant-numeric: lining-nums;
	}

	.questions .button[aria-pressed='true'],
	.questions .button[aria-pressed='true']:hover {
		background: var(--ink);
		color: var(--card);
	}

	figcaption {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.2rem 1rem;
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 1rem;
		margin: 0;
		padding: 0;
		list-style: none;
		color: var(--sepia);
		font-size: 0.9rem;
	}

	.key i {
		display: inline-block;
		width: 0.9em;
		height: 0.9em;
		margin-right: 0.35em;
		vertical-align: -0.1em;
		box-shadow: inset 0 0 0 1px var(--ink);
	}

	.right {
		background: var(--right-land);
	}

	.wrong {
		background: var(--wrong-land);
	}

	.miss {
		background: repeating-linear-gradient(135deg, var(--right-seal) 0 1px, transparent 1px 4px);
	}
</style>
