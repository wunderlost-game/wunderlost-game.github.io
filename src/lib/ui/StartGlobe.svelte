<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { geoGraticule10, geoOrthographic, geoPath } from 'd3-geo';
	import type { World } from '#lib/game/map';
	import { onShow, shapesOf, sphereLand } from '#lib/game/voyage';

	/** The turn in degrees a second, the view in degrees north, and the longest time between two frames. */
	const TURN = 6;
	const TILT = 20;
	const FRAME_MS = 50;

	let canvas = $state<HTMLCanvasElement>();

	onMount(() => {
		const c = canvas;
		const g = c?.getContext('2d');
		if (!c || !g) return;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		// The colours are read once.
		const css = getComputedStyle(c);
		const col = Object.fromEntries(['sea', 'sepia', 'vellum', 'ink'].map((n) => [n, css.getPropertyValue(`--${n}`).trim()]));
		let shapes: ReturnType<typeof shapesOf> | null = null;
		const graticule = geoGraticule10();
		let alive = true;
		let visible = false;
		let last = -Infinity;
		let frame = 0;

		function draw(now: number) {
			const w = c!.clientWidth;
			if (!g || !w || !shapes) return;
			const dpr = Math.min(2, devicePixelRatio || 1);
			if (c!.width !== Math.round(w * dpr)) c!.width = c!.height = Math.round(w * dpr);
			g.setTransform(dpr, 0, 0, dpr, 0, 0);
			g.clearRect(0, 0, w, w);
			const r = w / 2 - 2;
			const lon = reduced ? 10 : (now * TURN) / 1000;
			const proj = geoOrthographic().rotate([-lon, -TILT]).scale(r).translate([w / 2, w / 2]).clipAngle(90).precision(0);
			const path = geoPath(proj, g);
			g.save();
			g.beginPath();
			g.arc(w / 2, w / 2, r, 0, 2 * Math.PI);
			g.clip();
			g.beginPath();
			path({ type: 'Sphere' });
			g.fillStyle = col.sea;
			g.fill();
			g.beginPath();
			path(graticule);
			g.strokeStyle = col.sepia;
			g.globalAlpha = 0.2;
			g.lineWidth = 0.5;
			g.stroke();
			g.globalAlpha = 1;
			// Speed: the same fix as on the score screen globe (VoyageGlobe.svelte). One projection of each country into a Path2D, with
			// no adaptive resampling, a light shape (the globe is at zoom 1), and no projection of a country on the far side.
			const all = new Path2D();
			const centre: [number, number] = [lon, TILT];
			shapes.light.forEach((f, i) => onShow(shapes!.caps[i], centre, 1) && geoPath(proj, all)(f));
			g.fillStyle = col.vellum;
			g.fill(all);
			g.strokeStyle = col.ink;
			g.globalAlpha = 0.5;
			g.stroke(all);
			g.restore();
			g.globalAlpha = 1;
			g.beginPath();
			g.arc(w / 2, w / 2, r, 0, 2 * Math.PI);
			g.strokeStyle = col.ink;
			g.lineWidth = 1.4;
			g.stroke();
		}

		/** A turning frame at most 20 times a second, and none when the globe is off the screen or the tab is hidden. */
		function loop(now: number) {
			frame = requestAnimationFrame(loop);
			if (!visible || document.visibilityState !== 'visible' || now - last < FRAME_MS) return;
			last = now;
			draw(now);
		}

		const redraw = () => visible && document.visibilityState === 'visible' && draw(performance.now());
		const watch = new IntersectionObserver((entries) => {
			visible = entries[entries.length - 1].isIntersecting;
			if (reduced) redraw();
		});
		watch.observe(c);
		const size = new ResizeObserver(redraw);
		size.observe(c);
		if (!reduced) frame = requestAnimationFrame(loop);

		fetch(asset('map/world.json'))
			.then((r) => {
				if (!r.ok) throw new Error(`map/world.json: HTTP ${r.status}`);
				return r.json();
			})
			.then((world: World) => {
				if (!alive) return;
				shapes = shapesOf(sphereLand(world));
				redraw();
			})
			.catch((error) => console.error(error));

		return () => {
			alive = false;
			cancelAnimationFrame(frame);
			watch.disconnect();
			size.disconnect();
		};
	});
</script>

<!-- S1 (owner pick, 2026-11-30). Decoration only. The box keeps its size before the map data loads. -->
<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
	canvas {
		display: block;
		width: min(100%, 26rem, 40dvh);
		aspect-ratio: 1;
		margin: 0 auto;
	}
</style>
