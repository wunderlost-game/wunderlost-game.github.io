<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
	import { STEP, lensRing, outside } from '#lib/game/dial';
	import { middleFit, type Circle, type World } from '#lib/game/map';
	import { audio } from '#lib/game/sound';
	import { spinSpeed } from '#lib/game/start';
	import { clickPlayer } from '#lib/game/ticks';
	import { LIGHT_ZOOM, MAX_ZOOM, clampZoom, onShow, shapesOf, sphereLand, turnBy } from '#lib/game/voyage';
	import LensRing, { type DialMove } from './LensRing.svelte';
	import SoundToggle from './SoundToggle.svelte';

	/**
	 * M4 (item J): the longitude at the start, from the puzzle number. Null while the puzzle loads: the globe waits, and it does
	 * not turn. Without the prop, the globe starts at 10°.
	 */
	let { startLon = 10 }: { startLon?: number | null } = $props();

	/** The view in degrees north, the shortest time between two turning frames, and the turn between two ratchet clicks (M2). */
	const TILT = 20;
	const FRAME_MS = 50;
	const CLICK_DEG = 15;
	const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	let canvas = $state<HTMLCanvasElement>();
	let ring = $state<ReturnType<typeof LensRing>>();
	/** The circle of the ring (lens ring, 2026-11-30) in the square of the canvas, for its size `s`, and the size of the sound button. */
	let fit = $state.raw<(Circle & { s: number; sound: number }) | null>(null);
	let soundSize = $state(44);
	/**
	 * The globe turns by itself until the first touch, and then stops for good (owner pick H1, 2026-11-30: the home globe gets the
	 * controls of the other globes). With reduced motion, it does not turn.
	 */
	let turning = !reduced;
	/** A touch stopped the turn: the start longitude does not move the globe after that. */
	let touched = false;
	// The turn (turn) or the effect below sets the start longitude.
	let view: { centre: [number, number]; zoom: number } = { centre: [10, TILT], zoom: 1 };
	/**
	 * M2 (item J): the spin-down. It starts at the first frame with a start longitude, turns fast and slows to the turn of 6° a
	 * second (spinSpeed). `turned` counts the degrees for the ratchet clicks.
	 */
	let spin: { start: number; last: number; lon: number; turned: number; next: number } | null = null;
	let click: ReturnType<typeof clickPlayer> | null = null;
	/** The radius of the globe in CSS pixels at the last draw, for the drag. */
	let radius = 1;
	/** The pointers on the globe, and the spread and zoom at the start of a pinch. */
	const pointers = new Map<number, { x: number; y: number }>();
	let pinch: { spread: number; zoom: number } | null = null;
	/** The centre of the globe at the start of a move back to the start view (the plate of the ring). */
	let homeFrom: [number, number] = [0, 0];
	let frame = 0;
	let draw: (now: number) => void = () => {};

	/** One frame on demand. While the globe turns, the loop draws: a redraw must not cancel its frame (review of 2026-11-30). */
	function redraw() {
		if (turning) return;
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(draw);
	}
	// The ring set fits again when the sound button gets its real size.
	$effect(() => void (soundSize && redraw()));

	/** The first touch stops the turn for good. */
	function stopTurn() {
		touched = true;
		if (!turning) return;
		turning = false;
		redraw();
	}

	// A new load (Retry) starts a new spin-down. With no turn (reduced motion), the globe goes to the start longitude when the
	// puzzle comes, if no touch moved it before.
	$effect(() => {
		const lon = startLon;
		if (lon === null) spin = null;
		if (lon === null || turning || touched) return;
		view = { ...view, centre: [lon, TILT] };
		redraw();
	});

	/** M2: one ratchet click of the ring, softer as the globe slows. Only with the sound on and the audio running (sound.ts). */
	function tick(v: number) {
		const ctx = audio();
		if (!ctx || ctx.state !== 'running') return;
		click ??= clickPlayer(ctx, ctx.destination);
		click({ when: ctx.currentTime + 0.005, pitch: 1, level: 0.217 * Math.min(1, Math.sqrt(v / 120) + 0.25), edge: 1, body: 1 });
	}

	/** One turning frame: the spin-down from the start longitude, then the turn. A long gap (a hidden tab) counts as 2 frames. */
	function turn(now: number) {
		if (startLon === null) return;
		spin ??= { start: now, last: now, lon: startLon, turned: 0, next: CLICK_DEG };
		const v = spinSpeed((now - spin.start) / 1000);
		const step = (v * Math.min(now - spin.last, 2 * FRAME_MS)) / 1000;
		spin.last = now;
		spin.lon += step;
		spin.turned += step;
		if (v > 12) for (; spin.turned >= spin.next; spin.next += CLICK_DEG) tick(v);
		view = { ...view, centre: [spin.lon, TILT] };
	}

	const spread = () => {
		const [a, b] = [...pointers.values()];
		return Math.hypot(a.x - b.x, a.y - b.y) || 1;
	};

	function down(e: PointerEvent) {
		// Only the main mouse button drags.
		if (e.pointerType === 'mouse' && e.button !== 0) return;
		stopTurn();
		canvas?.setPointerCapture(e.pointerId);
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		pinch = pointers.size === 2 ? { spread: spread(), zoom: view.zoom } : null;
	}

	function move(e: PointerEvent) {
		const last = pointers.get(e.pointerId);
		if (!last) return;
		pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		// One pointer turns the globe. Two pointers zoom it.
		if (pinch && pointers.size === 2) view = { ...view, zoom: clampZoom((pinch.zoom * spread()) / pinch.spread) };
		else if (pointers.size === 1) view = { ...view, centre: turnBy(view.centre, e.clientX - last.x, e.clientY - last.y, radius) };
		redraw();
	}

	function up(e: PointerEvent) {
		pointers.delete(e.pointerId);
		// When a third finger lifts, the two that stay start a new pinch.
		pinch = pointers.size === 2 ? { spread: spread(), zoom: view.zoom } : null;
	}

	/** The wheel zooms. At the end of the zoom range, the wheel scrolls the page again. */
	function wheel(e: WheelEvent) {
		// Firefox gives lines (deltaMode 1) or pages (2) for a mouse wheel, and not pixels.
		const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
		const zoom = clampZoom(view.zoom * Math.exp(-pixels * 0.002));
		if (zoom === view.zoom) return;
		e.preventDefault();
		stopTurn();
		view = { ...view, zoom };
		redraw();
	}

	/** One frame of a move of the ring: the zoom, and on the way back to the start view the start tilt at ×1. */
	function ringMove({ pos, t, i, home }: DialMove) {
		if (i === 0) {
			stopTurn();
			homeFrom = view.centre;
		}
		view = { centre: home ? geoInterpolate(homeFrom, [homeFrom[0], TILT])(t) : view.centre, zoom: clampZoom(STEP ** pos) };
		redraw();
	}

	onMount(() => {
		const c = canvas;
		const g = c?.getContext('2d');
		if (!c || !g) return;
		// The colours are read once.
		const css = getComputedStyle(c);
		const col = Object.fromEntries(['sea', 'sepia', 'vellum', 'ink'].map((n) => [n, css.getPropertyValue(`--${n}`).trim()]));
		let shapes: ReturnType<typeof shapesOf> | null = null;
		const graticule = geoGraticule10();
		let alive = true;
		let visible = false;
		let last = -Infinity;

		draw = (now: number) => {
			const w = c.clientWidth;
			if (!w || !shapes) return;
			const dpr = Math.min(2, devicePixelRatio || 1);
			if (c.width !== Math.round(w * dpr)) c.width = c.height = Math.round(w * dpr);
			g.setTransform(dpr, 0, 0, dpr, 0, 0);
			g.clearRect(0, 0, w, w);
			// The ring set fits in the square, clear of the sound button at the top right. The map shows inside the ring.
			if (!fit || fit.s !== w || fit.sound !== soundSize)
				fit = { ...middleFit([{ x: 0, y: 0, w, h: w }], [], [{ x: w - soundSize, y: 0, w: soundSize, h: soundSize }], 6, outside), s: w, sound: soundSize };
			const r = lensRing(fit.r).r0;
			if (turning) turn(now);
			const { centre, zoom } = view;
			radius = r * zoom;
			const proj = geoOrthographic().rotate([-centre[0], -centre[1]]).scale(r * zoom).translate([fit.x, fit.y]).clipAngle(90).precision(0);
			const path = geoPath(proj, g);
			g.save();
			g.beginPath();
			g.arc(fit.x, fit.y, r, 0, 2 * Math.PI);
			g.clip();
			// The sea is the whole circle: zoomed in, the sphere is larger than the circle.
			g.fillStyle = col.sea;
			g.fillRect(0, 0, w, w);
			g.beginPath();
			path(graticule);
			g.strokeStyle = col.sepia;
			g.globalAlpha = 0.2;
			g.lineWidth = 0.5;
			g.stroke();
			g.globalAlpha = 1;
			// Speed: the same fix as on the score screen globe (VoyageGlobe.svelte). One projection of each country into a Path2D, with
			// no adaptive resampling, a light shape below LIGHT_ZOOM, and no projection of a country outside the circle.
			const all = new Path2D();
			const list = zoom < LIGHT_ZOOM ? shapes.light : shapes.full;
			list.forEach((f, i) => onShow(shapes!.caps[i], centre, zoom) && geoPath(proj, all)(f));
			g.fillStyle = col.vellum;
			g.fill(all);
			g.strokeStyle = col.ink;
			g.globalAlpha = 0.5;
			g.stroke(all);
			g.restore();
			g.globalAlpha = 1;
			g.beginPath();
			g.arc(fit.x, fit.y, r, 0, 2 * Math.PI);
			g.strokeStyle = col.ink;
			g.lineWidth = 1.4;
			g.stroke();
			ring?.sync(Math.log(zoom) / Math.log(STEP));
		};

		/** A turning frame at most 20 times a second, and none when the globe is off the screen or the tab is hidden. */
		function loop(now: number) {
			if (!turning) return;
			frame = requestAnimationFrame(loop);
			if (!visible || document.visibilityState !== 'visible' || now - last < FRAME_MS) return;
			last = now;
			draw(now);
		}

		const watch = new IntersectionObserver((entries) => {
			visible = entries[entries.length - 1].isIntersecting;
			redraw();
		});
		watch.observe(c);
		const size = new ResizeObserver(redraw);
		size.observe(c);
		// Not passive: the wheel zooms the globe and does not scroll the page.
		c.addEventListener('wheel', wheel, { passive: false });
		if (turning) frame = requestAnimationFrame(loop);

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
			c.removeEventListener('wheel', wheel);
			watch.disconnect();
			size.disconnect();
		};
	});
</script>

<!-- S1 (owner pick, 2026-11-30), with the controls of the other globes (H1). The box keeps its size before the map data loads. -->
<div class="globe-stage" role="presentation" onpointerdown={stopTurn}>
	<canvas bind:this={canvas} aria-hidden="true" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}></canvas>
	{#if fit}
		<!-- First, so the Tab order follows the screen: the sound button is at the top right. -->
		<div class="sound" bind:offsetWidth={soundSize}><SoundToggle /></div>
		<LensRing bind:this={ring} x={fit.x} y={fit.y} r={fit.r} max={Math.log(MAX_ZOOM) / Math.log(STEP)} onmove={ringMove} />
	{/if}
</div>

<style>
	/* The page can set the size of the globe (item J). */
	.globe-stage {
		position: relative;
		width: var(--globe-size, min(100%, 26rem, 40dvh));
		margin: 0 auto;
	}

	canvas {
		display: block;
		width: 100%;
		aspect-ratio: 1;
		/* The globe takes the drag and the pinch. */
		touch-action: none;
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
	}

	canvas:active {
		cursor: grabbing;
	}

	.sound {
		position: absolute;
		top: 0;
		right: 0;
	}
</style>
