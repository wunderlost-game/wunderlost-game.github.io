<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
	import type { Puzzle } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import type { World } from '#lib/game/map';
	import { pinsOf, sphereLand, voyageStops, type Land, type Stop } from '#lib/game/voyage';

	let { puzzle }: { puzzle: Puzzle } = $props();

	/** The turn from one question to the next, and the time at each question when the tour runs by itself. */
	const TURN_MS = 1100;
	const STAY_MS = 3200;
	const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	let canvas = $state<HTMLCanvasElement>();
	let stops = $state<Stop[]>([]);
	let index = $state(0);
	let land: Land[] = [];
	let from: Stop | null = null;
	let at = 0;
	let frame = 0;

	const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

	function redraw() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(draw);
	}

	function next() {
		if (stops.length < 2) return;
		from = stops[index];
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

	function draw(now: number) {
		const c = canvas;
		if (!c || !stops.length) return;
		const w = c.clientWidth;
		const h = Math.round(w * 0.86);
		const dpr = Math.min(2, devicePixelRatio || 1);
		if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
			c.style.height = `${h}px`;
			c.width = Math.round(w * dpr);
			c.height = Math.round(h * dpr);
		}
		const g = c.getContext('2d');
		if (!g || !w) return;
		const css = getComputedStyle(c);
		const col = (name: string) => css.getPropertyValue(name).trim();
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.clearRect(0, 0, w, h);

		const to = stops[index];
		const k = from ? ease(Math.min(1, (now - at) / TURN_MS)) : 1;
		const centre = from && k < 1 ? geoInterpolate(from.centre, to.centre)(k) : to.centre;
		const zoom = from && k < 1 ? from.zoom + (to.zoom - from.zoom) * k : to.zoom;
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
		const missed = hatch(g, col('--right-seal'));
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
				g.arc(p[0] + 0.8, p[1] + 1.2, 6, 0, 2 * Math.PI);
				g.fillStyle = 'rgb(43 31 22 / 0.3)';
				g.fill();
				g.beginPath();
				g.arc(p[0], p[1], 6, 0, 2 * Math.PI);
				g.fillStyle = col(s.correct ? '--right-seal' : '--wrong-seal');
				g.fill();
				g.fillStyle = col('--on-wax');
				g.font = "700 8px 'Alegreya', Georgia, serif";
				g.textAlign = 'center';
				g.textBaseline = 'middle';
				g.fillText(s.correct ? '✓' : '✗', p[0], p[1] + 0.5);
			}
		g.restore();
		g.beginPath();
		g.arc(w / 2, h / 2, base, 0, 2 * Math.PI);
		g.strokeStyle = col('--ink');
		g.lineWidth = 1.4;
		g.stroke();
		if (k < 1) frame = requestAnimationFrame(draw);
	}

	onMount(() => {
		let alive = true;
		let visible = false;
		fetch(asset('map/world.json'))
			.then((r) => r.json())
			.then((world: World) => {
				if (!alive) return;
				land = sphereLand(world);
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
		const timer = reduced
			? 0
			: window.setInterval(() => {
					if (visible && document.visibilityState === 'visible') next();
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
	<button type="button" class="globe" onclick={next} aria-label="Show the next question on the globe">
		<canvas bind:this={canvas} aria-hidden="true"></canvas>
	</button>
	<ul class="key">
		<li><i class="right"></i>Correct</li>
		<li><i class="wrong"></i>Wrong</li>
		<li><i class="miss"></i>Missed</li>
	</ul>
	<figcaption>
		<span aria-live="polite">
			Question {index + 1} of {stops.length}{stops[index] ? ` · ${category(stops[index].category).short}` : ''}
		</span>
		<span class="muted">Tap the globe for the next question.</span>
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

	canvas {
		display: block;
		width: 100%;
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
