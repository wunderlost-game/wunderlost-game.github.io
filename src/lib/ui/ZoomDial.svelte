<script lang="ts" module>
	/** One frame of a move of the ring: the zoom `pos` in steps, frame `i` of `n` (`t` from 0 to 1). `home`: back to the start view. */
	export type DialMove = { pos: number; t: number; i: number; n: number; home: boolean };
</script>

<script lang="ts">
	// The zoom ring M "Bauhaus" with the + and − caps (owner picks, 2026-11-29). The control code is copied from makeRing of the
	// page zoom-dial.html. The page played a tick here; the game plays the ratchet clicks of ticks.ts for every zoom instead.
	import '@fontsource/alegreya-sans/500.css';
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { DIAL_W, FIGURE_EM, NOTCH, RH, RX, RY, TIMES, factorText, nextNotch, numberSize, ringSvg, stopMotion, type DialColours } from '#lib/game/dial';

	/** A move of the ring is in held frames (stopMotion), 12 each second, smaller at the end, as the zoom buttons before. */
	const FRAME_MS = 1000 / 12;
	/** A turn starts after this many degrees, so a tap does not turn the ring. */
	const DEAD = 4;
	/** The ring turns this many degrees past each end and then stops hard. */
	const STOP = 8;
	/** The detent: the ring goes this many degrees past the notch and springs back after SPRING_MS. */
	const OVER = 1.8;
	const SPRING_MS = 70;
	/** Pointer distance from the middle, in pixels: the ring turns up to REACH, and a tap nearer than MIDDLE goes to the start view. */
	const REACH = 41;
	const MIDDLE = 17;

	let {
		max,
		colours,
		onmove
	}: {
		/** The deepest zoom in steps. It need not be a whole number. */
		max: number;
		colours: DialColours;
		onmove: (move: DialMove) => void;
	} = $props();

	const id = $props.id();
	let box = $state<HTMLDivElement>();
	let svg = $state<SVGSVGElement>();
	/** The step of the ring now, for the screen reader and the number in the middle. */
	let now = $state(0);
	const factor = $derived(factorText(now));
	const size = $derived(numberSize(factor));
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lift: ReturnType<typeof setTimeout> | undefined;
	const d = {
		step: 0,
		pos: 0,
		rot: 0,
		queue: [] as { to: number; home: boolean }[],
		busy: false,
		drag: null as null | { last: number; moved: number; start: { deg: number; dist: number } },
		pressed: null as 'in' | 'out' | null
	};

	/** The drawing now: its cap that is down, and its parts that turn (ringSvg). */
	let drawn: { pressed: 'in' | 'out' | null; turn: Element[] } | undefined;
	const draw = () => {
		if (svg && drawn?.pressed !== d.pressed) {
			svg.innerHTML = ringSvg(id, d.rot, d.pressed, colours);
			drawn = { pressed: d.pressed, turn: [...svg.querySelectorAll('.turn')] };
		} else if (drawn) {
			// Only the transforms change: the ring turns.
			const rot = Math.round(d.rot * 100) / 100;
			for (const g of drawn.turn) g.setAttribute('transform', `rotate(${rot} ${RX} ${RY})`);
		}
		now = d.step;
	};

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
					d.pressed = null;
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

	/** Turns the ring to the notch nearest `to`. `home`: back to the start view, also when the zoom is there. False when nothing moves. */
	function go(to: number, home = false): boolean {
		to = Math.max(0, Math.min(max, Math.round(to)));
		if (to === last() && !home) return false;
		d.step = to;
		if (home) d.queue = [];
		d.queue.push({ to, home });
		run();
		return true;
	}

	/** A cap goes one step: to the next notch, also when a wheel or a pinch left the zoom between two notches. */
	function press(cap: 'in' | 'out') {
		clearTimeout(lift);
		const to = nextNotch(last(), cap === 'in' ? 1 : -1);
		d.pressed = cap;
		draw();
		// At an end, the cap still goes down and comes up.
		if (!go(to)) lift = setTimeout(() => ((d.pressed = null), draw()), FRAME_MS);
	}

	function key(e: KeyboardEvent) {
		const k = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
		if (k) {
			e.preventDefault();
			go(nextNotch(last(), k));
		}
		if (e.key === 'Home') {
			e.preventDefault();
			go(0, true);
		}
	}

	const at = (e: PointerEvent) => {
		const r = box!.getBoundingClientRect();
		const [x, y] = [e.clientX - r.left - RX, e.clientY - r.top - RY];
		return { deg: (Math.atan2(x, -y) * 180) / Math.PI, dist: Math.hypot(x, y) };
	};

	function down(e: PointerEvent) {
		// One finger or the main mouse button turns the ring. A second finger does not take it over.
		if (!e.isPrimary || e.button > 0 || (e.target as Element).closest('.in, .out')) return;
		const p = at(e);
		if (p.dist > REACH) return;
		d.drag = { last: p.deg, moved: 0, start: p };
		box!.setPointerCapture(e.pointerId);
	}

	function move(e: PointerEvent) {
		if (!d.drag) return;
		const p = at(e);
		let delta = p.deg - d.drag.last;
		if (delta > 180) delta -= 360;
		if (delta < -180) delta += 360;
		d.drag.last = p.deg;
		d.drag.moved += Math.abs(delta);
		if (d.drag.moved < DEAD) return;
		// The ring follows the finger, with a hard stop a little past each end. The map steps when the nearest notch changes.
		d.rot = Math.max(-STOP, Math.min(NOTCH * max + STOP, d.rot + delta));
		const notch = Math.max(0, Math.min(max, Math.round(d.rot / NOTCH)));
		if (notch !== d.step) go(notch);
		if (!d.busy) draw();
	}

	function release(cancelled: boolean) {
		if (!d.drag) return;
		const { moved, start } = d.drag;
		d.drag = null;
		if (!cancelled && moved < DEAD) {
			// A tap in the middle goes back to the start view. The ring has no values to tap.
			if (start.dist < MIDDLE) go(0, true);
			return;
		}
		if (!d.busy) {
			d.rot = NOTCH * d.step;
			draw();
		}
	}

	/** Shows the zoom `pos` (steps) of the map, when the player zooms it another way. */
	export function sync(pos: number) {
		if (d.busy || d.drag || Math.abs(pos - d.pos) < 0.002) return;
		d.pos = pos;
		d.step = Math.min(max, pos);
		d.rot = NOTCH * pos;
		draw();
	}

	onMount(() => {
		draw();
		return () => [timer, lift].forEach(clearTimeout);
	});
</script>

<div
	class="dial"
	role="group"
	aria-label="Zoom ring"
	bind:this={box}
	onpointerdown={down}
	onpointermove={move}
	onpointerup={() => release(false)}
	onpointercancel={() => release(true)}
>
	<svg viewBox="0 0 {DIAL_W} {RH}" aria-hidden="true" bind:this={svg}></svg>
	<!-- The zoom now, upright in the middle of the ring (owner, 2026-11-30). The slider gives it to a screen reader. The
	     baseline is half the figure height below the middle, so the figures are in the middle. The small × goes up to their middle. -->
	<svg class="factor" viewBox="0 0 {DIAL_W} {RH}" aria-hidden="true">
		<text x={RX} y={RY + (FIGURE_EM / 2) * size} font-size={size} fill={colours.ink}
			><tspan font-size={TIMES * size} dy={-0.14 * size}>×</tspan><tspan dy={0.14 * size}>{factor}</tspan></text
		>
	</svg>
	<div
		class="ring"
		role="slider"
		tabindex="0"
		aria-label="Zoom"
		aria-valuemin={0}
		aria-valuemax={Math.round(max * 100) / 100}
		aria-valuenow={Math.round(now * 100) / 100}
		aria-valuetext="×{factor}"
		onkeydown={key}
	></div>
	<!-- A tap in the middle goes to the start view through the pointer code. The button is for the keyboard. -->
	<button type="button" class="reset" aria-label="Back to the start view" onclick={(e) => e.detail === 0 && go(0, true)}></button>
	<button type="button" class="in" aria-label="Zoom in" onclick={() => press('in')}></button>
	<button type="button" class="out" aria-label="Zoom out" onclick={() => press('out')}></button>
</div>

<style>
	.dial {
		position: relative;
		width: 110px;
		height: 84px;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}

	.dial svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
	}

	.factor text {
		font-family: 'Alegreya Sans', system-ui, sans-serif;
		font-weight: 500;
		font-variant-numeric: lining-nums tabular-nums;
		text-anchor: middle;
	}

	.ring {
		position: absolute;
		top: 0;
		left: 0;
		width: 84px;
		height: 84px;
		border-radius: 50%;
	}

	/* No look of their own: the ring drawing shows the caps. Each cap takes taps in 44 × 44 pixels, to 119 px from the left of the dial. */
	button {
		position: absolute;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}

	.reset {
		top: 27px;
		left: 27px;
		width: 30px;
		height: 30px;
	}

	.in,
	.out {
		left: 75px;
		width: 44px;
		height: 44px;
	}

	.in {
		top: -2px;
	}

	.out {
		top: 42px;
	}

	.ring:focus-visible,
	button:focus-visible {
		outline: 2px solid var(--blue);
		outline-offset: 2px;
	}
</style>
