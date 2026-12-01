<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
	import type { Puzzle } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { STEP, lensRing, outside } from '#lib/game/dial';
	import { NUMERALS } from '#lib/game/end';
	import { middleFit, type Circle, type World } from '#lib/game/map';
	import { clampZoom, LIGHT_ZOOM, MAX_ZOOM, onShow, pinsOf, shapesOf, sphereLand, turnBy, voyageStops, type Land, type Stop } from '#lib/game/voyage';
	import LensRing, { type DialMove } from '../LensRing.svelte';
	import { CHECK, CROSS } from '../Mark.svelte';
	import SoundToggle from '../SoundToggle.svelte';

	/**
	 * `onpick`: the player chose a question with a button under the globe (the question number).
	 * `first`: the globe starts with this question and with no tour (a new layout keeps the question of the open answer).
	 */
	let { puzzle, onpick = () => {}, first = null }: { puzzle: Puzzle; onpick?: (question: number) => void; first?: number | null } = $props();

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
	let shapes: ReturnType<typeof shapesOf> | null = null;
	/** The graticule does not change, so it is made once. */
	const graticule = geoGraticule10();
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
	/** The circle of the ring (lens ring, 2026-11-30) in the box of the canvas, for its size, and the size of the sound button. */
	let fit = $state.raw<(Circle & { w: number; h: number; sound: number }) | null>(null);
	let soundSize = $state(44);
	// The ring set fits again when the sound button gets its real size.
	$effect(() => void (soundSize && redraw()));
	let ring = $state<ReturnType<typeof LensRing>>();
	/** The centre of the globe at the start of a move back to the start view (the plate of the ring). */
	let homeFrom: [number, number] = [0, 0];
	/** The view jumped by the code (the first view, a question with reduced motion): the ring makes no clicks for it. */
	let jumped = true;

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
		if (!turn) {
			view = to;
			jumped = true;
		}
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
		onpick(stops[i].question);
	}

	/** Shows a question on the globe, for a tap on its answer in the logbook (owner, 2026-11-30). It stops the tour, as a button does. */
	export function show(question: number) {
		const i = stops.findIndex((s) => s.question === question);
		if (i < 0) return;
		stopTour();
		goTo(i);
	}

	const spread = () => {
		const [a, b] = [...pointers.values()];
		return Math.hypot(a.x - b.x, a.y - b.y) || 1;
	};

	function down(e: PointerEvent) {
		// Only the main mouse button drags.
		if (!view || (e.pointerType === 'mouse' && e.button !== 0)) return;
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
		// When a third finger lifts, the two that stay start a new pinch.
		pinch = pointers.size === 2 && view ? { spread: spread(), zoom: view.zoom } : null;
	}

	/** One frame of a move of the ring: the zoom, and on the way back to the start view the centre of the question at ×1. */
	function ringMove({ pos, t, i, home }: DialMove) {
		if (!view) return;
		if (i === 0) {
			stopTour();
			turn = null;
			homeFrom = view.centre;
		}
		view = { centre: home ? geoInterpolate(homeFrom, stops[index].centre)(t) : view.centre, zoom: clampZoom(STEP ** pos) };
		redraw();
	}

	/** Zooms by `factor`. False when the zoom is already at its end. */
	function zoomBy(factor: number): boolean {
		if (!view) return false;
		const zoom = clampZoom(view.zoom * factor);
		if (zoom === view.zoom) return false;
		stopTour();
		turn = null;
		view = { ...view, zoom };
		redraw();
		return true;
	}

	/** The wheel zooms. At the end of the zoom range, the wheel scrolls the page again. */
	function wheel(e: WheelEvent) {
		// Firefox gives lines (deltaMode 1) or pages (2) for a mouse wheel, and not pixels.
		const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
		if (zoomBy(Math.exp(-pixels * 0.002))) e.preventDefault();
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
		// A move of the code (the tour, a question button) makes no clicks.
		const quiet = !!turn || jumped;
		jumped = false;
		if (turn) {
			const k = ease(Math.max(0, Math.min(1, (now - turn.at) / TURN_MS)));
			const { from, to: end } = turn;
			view = k < 1 ? { centre: geoInterpolate(from.centre, end.centre)(k), zoom: from.zoom + (end.zoom - from.zoom) * k } : end;
			if (k === 1) turn = null;
		}
		view ??= { centre: to.centre, zoom: to.zoom };
		const { centre, zoom } = view;
		// The ring set fits in the box of the canvas, clear of the sound button at the top right. The map shows inside the ring.
		if (!fit || fit.w !== w || fit.h !== h || fit.sound !== soundSize)
			fit = { ...middleFit([{ x: 0, y: 0, w, h }], [], [{ x: w - soundSize, y: 0, w: soundSize, h: soundSize }], 6, outside), w, h, sound: soundSize };
		const base = lensRing(fit.r).r0;
		radius = base * zoom;
		ring?.sync(Math.log(zoom) / Math.log(STEP), quiet);
		// Speed (headless Chromium, 360 px canvas at dpr 2, 4x slower CPU, a drag; before: 182 ms to draw at zoom 1 and 198 ms at
		// zoom 4). precision(0) turns off the adaptive resampling of d3. Each country goes through the projection once, into a Path2D.
		const proj = geoOrthographic().rotate([-centre[0], -centre[1]]).scale(base * zoom).translate([fit.x, fit.y]).clipAngle(90).precision(0);
		const path = geoPath(proj, g);

		g.save();
		g.beginPath();
		g.arc(fit.x, fit.y, base, 0, 2 * Math.PI);
		g.clip();
		// The sea is the whole circle: the sphere has the same size at zoom 1 and is larger than the circle above it.
		g.fillStyle = col('--sea');
		g.fillRect(0, 0, w, h);
		g.beginPath();
		path(graticule);
		g.strokeStyle = col('--sepia');
		g.globalAlpha = 0.2;
		g.lineWidth = 0.5;
		g.stroke();
		g.globalAlpha = 1;
		const all = new Path2D();
		const shades: Record<string, Path2D> = { ok: new Path2D(), bad: new Path2D(), miss: new Path2D() };
		if (shapes) {
			// A light shape below LIGHT_ZOOM has half of the points, and the paint of the points was most of the time left at zoom 1.
			// A country outside the circle of the globe is not projected at all: at zoom 4, the draw went from 198 to 12 ms.
			const list = zoom < LIGHT_ZOOM ? shapes.light : shapes.full;
			list.forEach((f, i) => {
				if (!onShow(shapes!.caps[i], centre, zoom)) return;
				const one = new Path2D();
				geoPath(proj, one)(f);
				all.addPath(one);
				const shade = to.states.get(f.properties.code ?? '');
				if (shade) shades[shade].addPath(one);
			});
		}
		g.fillStyle = col('--vellum');
		g.fill(all);
		for (const shade of ['ok', 'bad', 'miss'] as const) {
			g.fillStyle = shade === 'miss' ? missed : col(shade === 'ok' ? '--right-land' : '--wrong-land');
			g.fill(shades[shade]);
		}
		g.strokeStyle = col('--ink');
		g.globalAlpha = 0.5;
		g.lineWidth = 0.5;
		g.stroke(all);
		g.globalAlpha = 1;
		// The voyage so far: a dotted line through the middle of each question up to this one.
		const line = stops.slice(0, index + 1).map((s) => s.centre);
		if (line.length > 1) {
			g.beginPath();
			// This line keeps the resampling of d3 (no precision(0)): a long line between two questions follows the great circle.
			const curved = geoOrthographic().rotate([-centre[0], -centre[1]]).scale(base * zoom).translate([fit.x, fit.y]).clipAngle(90);
			geoPath(curved, g)({ type: 'LineString', coordinates: line } as import('geojson').LineString);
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
		g.arc(fit.x, fit.y, base, 0, 2 * Math.PI);
		g.strokeStyle = col('--ink');
		g.lineWidth = 1.4;
		g.stroke();
		if (turn) frame = requestAnimationFrame(draw);
	}

	onMount(() => {
		const c = canvas;
		let alive = true;
		let visible = false;
		fetch(asset('map/world.json'))
			.then((r) => r.json())
			.then((world: World) => {
				if (!alive) return;
				land = sphereLand(world);
				shapes = shapesOf(land);
				if (canvas) setup(canvas);
				stops = voyageStops(puzzle, pinsOf(land));
				if (first !== null) show(first);
				redraw();
			})
			.catch((error) => console.error(error));
		const watch = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
		const size = new ResizeObserver(redraw);
		if (c) {
			watch.observe(c);
			size.observe(c);
			// Not passive: the wheel zooms the globe and does not scroll the page.
			c.addEventListener('wheel', wheel, { passive: false });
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
			c?.removeEventListener('wheel', wheel);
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
	<!-- The first touch of the ring, its plate or its caps also stops the tour. -->
	<div class="globe-stage" role="presentation" onpointerdown={stopTour}>
		<canvas
			bind:this={canvas}
			aria-hidden="true"
			onpointerdown={down}
			onpointermove={move}
			onpointerup={up}
			onpointercancel={up}
		></canvas>
		{#if fit && stops.length}
			<!-- The zoom ring round the globe, as on the map (lens ring, 2026-11-30). It replaces the − and + buttons. -->
			<!-- First, so the Tab order follows the screen: the sound button is at the top right. -->
			<div class="sound" bind:offsetWidth={soundSize}><SoundToggle /></div>
			<LensRing bind:this={ring} x={fit.x} y={fit.y} r={fit.r} max={Math.log(MAX_ZOOM) / Math.log(STEP)} onmove={ringMove} />
		{/if}
	</div>
	{#if stops.length > 1}
		<div class="controls">
			<!-- Owner, 2026-11-30: "a button to select a specific question to view the answers. don't change questions on click." -->
			<div class="questions" role="group" aria-label="Show a question on the globe">
				{#each stops as s, i (s.question)}
					{@const numeral = NUMERALS[s.question - 1] ?? String(s.question)}
					<button type="button" class="button" aria-pressed={i === index} aria-label="Question {numeral}, {category(s.category).short}" onclick={() => choose(i)}>
						{numeral}
					</button>
				{/each}
			</div>
		</div>
	{/if}
	<ul class="key">
		<li><i class="right"></i>Correct</li>
		<li><i class="wrong"></i>Wrong</li>
		<li><i class="miss"></i>Also correct</li>
	</ul>
	<!-- Owner, 2026-11-30: the question shows here, in place of the hint for the drag. A screen reader reads the caption after the
	     first touch, not in the tour. -->
	<figcaption aria-live={tapped ? 'polite' : 'off'}>
		<span>
			{#if stops[index]}Question {stops[index].question} of {puzzle.questions.length} · {category(stops[index].category).short}{/if}
		</span>
		<span class="prompt">
			{#if stops[index]}{puzzle.questions.find((q) => q.question === stops[index].question)?.prompt}{/if}
		</span>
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

	/* The box of the globe: the canvas, the ring set over it and the sound button at its top right. */
	.globe-stage {
		position: relative;
	}

	.sound {
		position: absolute;
		top: 0;
		right: 0;
	}

	canvas {
		display: block;
		width: 100%;
		aspect-ratio: 1 / 0.86;
		/* The globe takes the drag and the pinch. Outside the globe, a finger scrolls the page. */
		touch-action: none;
		cursor: grab;
		/* A mouse drag on the globe does not select the text around it. */
		user-select: none;
		-webkit-user-select: none;
	}

	canvas:active {
		cursor: grabbing;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.4rem 1rem;
	}

	/* Above the ring: the drag area of the ring goes 14 px past it, over the top of these buttons. */
	.questions {
		position: relative;
		z-index: 1;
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
		display: grid;
		gap: 0.2rem;
	}

	/* The question, as in the logbook. Room for two lines, so the globe does not move when the question changes. */
	.prompt {
		min-height: 2lh;
		font-family: var(--font-prompt);
		font-style: italic;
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
