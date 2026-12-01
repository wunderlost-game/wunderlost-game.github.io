<script lang="ts" module>
	import type { Click } from '#lib/game/ticks';

	/** One frame of a move of the ring: the zoom `pos` in steps, frame `i` of `n` (`t` from 0 to 1). `home`: back to the start view. */
	export type DialMove = { pos: number; t: number; i: number; n: number; home: boolean };

	/** The ratchet clicks of the zoom: one player for the audio of the page, for every ring and every new map. */
	let clicks: { audio: AudioContext; play: (click: Click) => void } | undefined;
</script>

<script lang="ts">
	// The lens ring (owner picks M, R1 and H1, 2026-11-30): the zoom ring around the circle of each globe, with the zoom number on a
	// plate beside the red mark, and the + and − caps at the bottom right. The same part is on every globe, so the globes cannot
	// drift apart. The control code is the code of the corner dial before (ZoomDial), from makeRing of the page zoom-dial.html.
	// The ring drag is from the page lens-ring.html. Item H (owner picks S1, P1 and A0, 2026-12-01): the ring has marks at round
	// numbers (marksOf). The caps, the keys and a drag go to the marks. Each mark that the zoom passes plays the ratchet click of
	// ticks.ts, and the plate shows its number in the same frame.
	import '@fontsource/alegreya-sans/500.css';
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { NOTCH, ZOOM_SLOW, angleAt, dragTo, lensRing, markAt, markBelow, marksOf, nextMark, passedMarks, ringSvg, stopMotion, turnOf } from '#lib/game/dial';
	import { audio } from '#lib/game/sound';
	import { clickPlayer, dueClicks, follow, follower, ticker } from '#lib/game/ticks';

	/** A move of the ring is in held frames (stopMotion), 12 each second, smaller at the end, as the zoom buttons before. */
	const FRAME_MS = 1000 / 12;
	/** A turn starts after this many degrees, so a tap does not turn the ring. */
	const DEAD = 4;
	/** The detent: the ring goes this many degrees past the mark and springs back after SPRING_MS. */
	const OVER = 1.8;
	const SPRING_MS = 70;

	let {
		x,
		y,
		r,
		max,
		onmove
	}: {
		/** The middle of the circle in the box of the globe, and the outer radius of the ring (r1), in CSS pixels. */
		x: number;
		y: number;
		r: number;
		/** The deepest zoom in steps. It need not be a whole number. */
		max: number;
		onmove: (move: DialMove) => void;
	} = $props();

	const g = $derived(lensRing(r));
	/** The drawing goes this far past the ring: the shadow, the red mark and the area for the drag. */
	const pad = $derived(Math.max(16, 12 * g.u + 2));
	let box = $state<HTMLDivElement>();
	let svg = $state<SVGSVGElement>();
	/** The step of the ring now, for the screen reader. */
	let now = $state(0);
	/** The cap that is down while its move runs. */
	let pressed = $state<'in' | 'out' | null>(null);
	const marks = $derived(marksOf(max));
	/** The number on the plate: the last mark that the zoom passed (P1). */
	let label = $state('1');
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lift: ReturnType<typeof setTimeout> | undefined;
	const d = {
		step: 0,
		pos: 0,
		rot: 0,
		queue: [] as { to: number; home: boolean }[],
		busy: false,
		drag: null as null | { id: number; last: number; moved: number }
	};

	/** The group of the drawing that turns (ringSvg). */
	let turn: Element | null = null;
	// A new size draws the ring again, with the colours of the page.
	$effect(() => {
		if (!svg) return;
		const css = getComputedStyle(svg);
		const [ink, paper, sea, wax] = ['--ink', '--paper', '--sea', '--wax'].map((name) => css.getPropertyValue(name).trim());
		svg.innerHTML = ringSvg(r, d.rot, { ink, paper, sea, wax });
		turn = svg.querySelector('.turn');
	});

	/** Only the transform changes: the ring turns. */
	const draw = () => {
		turn?.setAttribute('transform', `rotate(${Math.round(d.rot * 100) / 100})`);
		now = d.step;
		hearFrame ||= requestAnimationFrame(hear);
	};

	/** The plate and the clicks follow the zoom on each frame: one click for each mark, harder for a faster zoom. */
	const heard = follower();
	const ticks = ticker();
	let hearFrame = 0;
	let heardAt = 0;
	/** The zoom where the plate last looked for marks, and the end of the ring then. */
	let seen = 0;
	let seenEnd = NaN;
	function hear(time: number) {
		hearFrame = 0;
		const z = d.pos;
		const changed = heard.z === null || Math.abs(z - heard.z) > 1e-6;
		follow(heard, z, heardAt ? (time - heardAt) / 1000 : 1 / 60, ZOOM_SLOW);
		heardAt = time;
		if (changed) {
			// The end of the play map moves with the latitude: while the player pans at the end, the zoom stays at the end, and
			// that is no new mark.
			const riding = Math.abs(seen - seenEnd) < 1e-6 && Math.abs(z - max) < 1e-6;
			const list = riding ? marks.filter((m) => !m.end) : marks;
			const passed = passedMarks(list, seen, z);
			if (passed.length) label = passed[passed.length - 1].label;
			[seen, seenEnd] = [z, max];
			const c = audio();
			// With no sound, the clicks start again from this zoom when the sound comes on. A held audio clock does not move, so
			// clicks for it would all play at once later.
			if (c?.state !== 'running') ticks.z = z;
			else {
				if (clicks?.audio !== c) clicks = { audio: c, play: clickPlayer(c, c.destination) };
				for (const click of dueClicks(ticks, z, heard.dir, heard.s, c.currentTime, list)) clicks.play(click);
			}
		}
		if (changed || heard.s > 0.002) hearFrame = requestAnimationFrame(hear);
		else heardAt = 0;
	}

	function run() {
		if (d.busy || !d.queue.length) return;
		d.busy = true;
		const { to, home } = d.queue.shift()!;
		const [from, r0, r1] = [d.pos, d.rot, NOTCH * to];
		const reduced = prefersReducedMotion.current;
		const frames = reduced ? [1] : stopMotion();
		let i = 0;
		const next = () => {
			const t = frames[i];
			d.pos = from + (to - from) * t;
			if (!d.drag) d.rot = r0 + (r1 - r0) * t;
			onmove({ pos: d.pos, t, i, n: frames.length, home });
			draw();
			i++;
			if (i < frames.length) return void (timer = setTimeout(next, FRAME_MS));
			const over = reduced || d.drag || from === to ? 0 : Math.sign(to - from) * OVER;
			if (!d.drag) d.rot = r1 + over;
			draw();
			timer = setTimeout(
				() => {
					if (!d.drag) d.rot = NOTCH * d.step;
					pressed = null;
					draw();
					d.busy = false;
					run();
				},
				over ? SPRING_MS : 0
			);
		};
		next();
	}

	/** The step where the ring goes now: the end of the last move in the queue. */
	const last = () => (d.queue.length ? d.queue[d.queue.length - 1].to : d.step);

	/** Turns the ring to the step `to` (a mark). `home`: back to the start view, also when the zoom is there. False when nothing moves. */
	function go(to: number, home = false): boolean {
		to = Math.max(0, Math.min(max, to));
		if (to === last() && !home) return false;
		d.step = to;
		if (home) d.queue = [];
		d.queue.push({ to, home });
		run();
		return true;
	}

	/** A cap goes to the next mark, also when a wheel or a pinch left the zoom between two marks. */
	function press(cap: 'in' | 'out') {
		clearTimeout(lift);
		pressed = cap;
		// At an end, the cap still goes down and comes up.
		if (!go(nextMark(last(), cap === 'in' ? 1 : -1, max))) lift = setTimeout(() => (pressed = null), FRAME_MS);
	}

	function key(e: KeyboardEvent) {
		const k = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
		if (k) {
			e.preventDefault();
			go(nextMark(last(), k, max));
		}
		if (e.key === 'Home') {
			e.preventDefault();
			go(0, true);
		}
	}

	/** The angle of the pointer round the middle of the circle. */
	const at = (e: PointerEvent) => {
		const b = box!.getBoundingClientRect();
		return angleAt(e.clientX - b.left - r, e.clientY - b.top - r);
	};

	function down(e: PointerEvent) {
		// One finger or the main mouse button turns the ring. A second finger does not take it over.
		if (!e.isPrimary || e.button > 0) return;
		d.drag = { id: e.pointerId, last: at(e), moved: 0 };
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
	}

	// Only the pointer that started the drag moves or ends it: a second finger on the band made the ring jump (review 2026-11-30).
	function move(e: PointerEvent) {
		if (d.drag?.id !== e.pointerId) return;
		const [from, to] = [d.drag.last, at(e)];
		d.drag.last = to;
		d.drag.moved += Math.abs(turnOf(from, to));
		if (d.drag.moved < DEAD) return;
		// The ring follows the finger round the circle (R1). The map steps when the nearest mark changes.
		d.rot = dragTo(d.rot, from, to, max);
		const mark = markAt(d.rot, max);
		if (mark !== d.step) go(mark);
		if (!d.busy) draw();
	}

	function release(e: PointerEvent) {
		if (d.drag?.id !== e.pointerId) return;
		d.drag = null;
		if (!d.busy) {
			d.rot = NOTCH * d.step;
			draw();
		}
	}

	/**
	 * Shows the zoom `pos` (steps) of the globe, when the player zooms it another way. `quiet`: a move of the code (a turn of the
	 * reveal, a fold, the tour) makes no clicks, and the plate shows the mark at or below the zoom.
	 */
	export function sync(pos: number, quiet = false) {
		if (quiet) {
			Object.assign(heard, { z: pos, v: 0, s: 0 });
			ticks.z = pos;
			[seen, seenEnd] = [pos, max];
			label = markBelow(marks, pos).label;
		}
		// A small move that passes a mark still counts: a wheel zoom out stopped a hair above ×1, and the plate stayed at 1.5.
		if (d.busy || d.drag || (Math.abs(pos - d.pos) < 0.002 && !passedMarks(marks, d.pos, pos).length)) return;
		d.pos = pos;
		d.step = Math.min(max, pos);
		d.rot = NOTCH * pos;
		draw();
	}

	onMount(() => {
		draw();
		return () => {
			[timer, lift].forEach(clearTimeout);
			cancelAnimationFrame(hearFrame);
		};
	});
</script>

<!-- The box is the square round the circle of the ring. The drawing, the plate and the caps go past it. -->
<div class="lens-ring" role="group" aria-label="Zoom ring" data-r0={g.r0} bind:this={box} style:left="{x - r}px" style:top="{y - r}px" style:width="{2 * r}px" style:height="{2 * r}px">
	<svg class="art" viewBox="{-r - pad} {-r - pad} {2 * (r + pad)} {2 * (r + pad)}" style:inset="{-pad}px" aria-hidden="true" bind:this={svg}></svg>
	<!-- A pointer down on the band turns the ring. Inside the band, the pointer goes to the globe under it. -->
	<svg class="hit" viewBox="{-r - pad} {-r - pad} {2 * (r + pad)} {2 * (r + pad)}" style:inset="{-pad}px" aria-hidden="true">
		<path
			class="ring-band"
			role="presentation"
			d="M{g.hit[1]},0A{g.hit[1]},{g.hit[1]} 0 1,0 {-g.hit[1]},0A{g.hit[1]},{g.hit[1]} 0 1,0 {g.hit[1]},0ZM{g.hit[0]},0A{g.hit[0]},{g.hit[0]} 0 1,0 {-g.hit[0]},0A{g.hit[0]},{g.hit[0]} 0 1,0 {g.hit[0]},0Z"
			fill-rule="evenodd"
			onpointerdown={down}
			onpointermove={move}
			onpointerup={release}
			onpointercancel={release}
		/>
	</svg>
	<div
		class="slider"
		role="slider"
		tabindex="0"
		aria-label="Zoom"
		aria-valuemin={0}
		aria-valuemax={Math.round(max * 100) / 100}
		aria-valuenow={Math.round(now * 100) / 100}
		aria-valuetext="×{label}"
		onkeydown={key}
	></div>
	{#snippet cap(i: number)}
		{@const which = i ? 'out' : 'in'}
		{@const c = g.caps[i]}
		<button type="button" class="cap" class:down={pressed === which} aria-label={i ? 'Zoom out' : 'Zoom in'} style:left="{r + c.x}px" style:top="{r + c.y}px" style:width="{2 * c.r}px" style:font-size="{c.r}px" onclick={() => press(which)}
			>{i ? '−' : '+'}</button
		>
	{/snippet}
	<!-- The Tab order follows the screen from the top: the + cap, the plate, the − cap. -->
	{@render cap(0)}
	<!-- The zoom now, beside the red mark. A tap goes back to the start view. Its name has the visible number (WCAG 2.5.3). -->
	<button type="button" class="zoom-plate" aria-label="×{label}: back to the start view" style:left="{r + g.plate.x}px" style:top="{r + g.plate.y}px" style:font-size="{g.font}px" onclick={() => go(0, true)}
		><small>×</small>{label}</button
	>
	{@render cap(1)}
</div>

<style>
	/* Its own layer: a new frame of the globe does not paint the ring again. */
	.lens-ring {
		position: absolute;
		pointer-events: none;
		user-select: none;
		-webkit-user-select: none;
		will-change: transform;
	}

	svg {
		position: absolute;
		overflow: visible;
		pointer-events: none;
	}

	.hit {
		touch-action: none;
	}

	.ring-band {
		fill: transparent;
		pointer-events: all;
		cursor: grab;
	}

	.ring-band:active {
		cursor: grabbing;
	}

	.slider {
		position: absolute;
		inset: 0;
		border-radius: 50%;
	}

	.zoom-plate,
	.cap {
		position: absolute;
		margin: 0;
		border: 1px solid var(--ink);
		background: var(--paper);
		box-shadow: 1px 1.5px 0 rgb(43 31 22 / 0.2);
		color: var(--ink);
		font-family: 'Alegreya Sans', system-ui, sans-serif;
		font-weight: 500;
		line-height: 1;
		transform: translate(-50%, -50%);
		cursor: pointer;
		pointer-events: auto;
		-webkit-tap-highlight-color: transparent;
	}

	/* The plate: the number font of the dial before, lining tabular figures and a small ×. */
	.zoom-plate {
		min-width: 3.25em;
		height: 1.625em;
		padding: 0 0.3em;
		border-radius: 3px;
		font-variant-numeric: lining-nums tabular-nums;
		white-space: nowrap;
	}

	.zoom-plate small {
		margin-right: 0.08em;
		font-size: 0.6em;
	}

	.cap {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		padding: 0;
		border-radius: 50%;
	}

	.cap.down,
	.cap:active {
		transform: translate(-50%, calc(-50% + 1px));
		box-shadow: none;
	}

	.slider:focus-visible,
	button:focus-visible {
		outline: 2px solid var(--blue);
		outline-offset: 2px;
	}
</style>
