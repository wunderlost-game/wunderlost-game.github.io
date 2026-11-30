<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
	import type { Puzzle } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import type { World } from '#lib/game/map';
	import { pinsOf, sphereLand, voyageStops, type Land, type Stop } from '#lib/game/voyage';
	import { CHECK, CROSS } from '../Mark.svelte';

	let { puzzle }: { puzzle: Puzzle } = $props();

	/** The turn from one question to the next, and the time at each question when the tour runs by itself. */
	const TURN_MS = 1100;
	const STAY_MS = 3200;
	const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	let canvas = $state<HTMLCanvasElement>();
	let stops = $state<Stop[]>([]);
	let index = $state(0);
	/** After the first tap the tour stops for good and the caption is read aloud. */
	let tapped = $state(false);
	let land: Land[] = [];
	/** The colours and the hatch of a missed answer, read once when the map data loads. */
	let ink: Record<string, string> = {};
	let missed: CanvasPattern | string = '';
	/** The last centre and zoom that the game drew, so a turn that a tap interrupts starts from there. */
	let shown: { centre: [number, number]; zoom: number } | null = null;
	let from: { centre: [number, number]; zoom: number } | null = null;
	let timer = 0;
	let at = 0;
	let frame = 0;

	const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

	function redraw() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(draw);
	}

	function next() {
		if (stops.length < 2) return;
		from = shown ?? stops[index];
		index = (index + 1) % stops.length;
		// With reduced motion, the globe jumps to the next question.
		at = reduced ? -Infinity : performance.now();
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
		const k = from ? ease(Math.max(0, Math.min(1, (now - at) / TURN_MS))) : 1;
		const centre = from && k < 1 ? geoInterpolate(from.centre, to.centre)(k) : to.centre;
		const zoom = from && k < 1 ? from.zoom + (to.zoom - from.zoom) * k : to.zoom;
		shown = { centre, zoom };
		const base = Math.min(w, h) / 2 - 6;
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
		if (k === 1)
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
		if (k < 1) frame = requestAnimationFrame(draw);
	}

	function tap() {
		tapped = true;
		clearInterval(timer);
		next();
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
	<button type="button" class="globe" onclick={tap} disabled={stops.length < 2} aria-label="Show the next question on the globe">
		<canvas bind:this={canvas} aria-hidden="true"></canvas>
	</button>
	<ul class="key">
		<li><i class="right"></i>Correct</li>
		<li><i class="wrong"></i>Wrong</li>
		<li><i class="miss"></i>Missed</li>
	</ul>
	<figcaption>
		<span aria-live={tapped ? 'polite' : 'off'}>
			{#if stops[index]}Question {stops[index].question} of {puzzle.questions.length} · {category(stops[index].category).short}{/if}
		</span>
		{#if stops.length > 1}<span class="muted">Tap the globe for the next question.</span>{/if}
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

	.globe {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}

	.globe:disabled {
		cursor: default;
	}

	canvas {
		display: block;
		width: 100%;
		aspect-ratio: 1 / 0.86;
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
