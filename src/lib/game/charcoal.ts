// K1 "Hatch strokes" (owner pick, 2026-11-30; plan docs/plans/2026-11-30-set-sail.md): the rules of the charcoal on a pick.
// Three passes of fine lines go across the country from west to east, the ochre comes in under the last pass, and the lines
// settle to a faint texture. A removed pick loses its ochre first, then an eraser takes the lines away.
import { cubicOut } from 'svelte/easing';

/** A pick shades in SHADE_MS. A removed pick erases in ERASE_MS. */
export const SHADE_MS = 420;
export const ERASE_MS = 260;
/** The three passes: the angle of the lines (rad) and their strength. */
export const PASSES = [
	{ angle: -0.78, alpha: 0.95 },
	{ angle: -0.55, alpha: 0.7 },
	{ angle: -1.0, alpha: 0.7 }
];
/** The lines of a pick settle to this part of their strength. */
export const SETTLED = 0.35;
/** The space between the rows of lines, in screen pixels. */
const ROW = 3.2;

/** A change of the shade: to 1 (`on`, a pick) or to 0 (an erase), from the shade `from`, at the time `at` (ms). */
export type Shade = { on: boolean; from: number; at: number };
export type Box = { x0: number; y0: number; x1: number; y1: number };
export type Line = { x0: number; y0: number; x1: number; y1: number; width: number; alpha: number };

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** The shade p (0: none, 1: a full pick) at the time `now`, and if it still changes. With reduced motion, the end shows at once. */
export function shadeAt(s: Shade, now: number, reduced: boolean): { p: number; moving: boolean } {
	const k = reduced ? 1 : clamp((now - s.at) / (s.on ? SHADE_MS : ERASE_MS));
	return { p: s.on ? s.from + (1 - s.from) * k : s.from * (1 - k), moving: k < 1 };
}

/** The part of the country box (from its west edge) that pass `i` covers at the shade p. */
export const cover = (p: number, i: number) => clamp(3 * p - i);

/** The ochre starts under the last pass, at this shade. */
export const OCHRE_AT = 0.45;

/** The strength of the ochre at the shade p: it comes in under the last pass. */
export const ochre = (p: number) => cubicOut(clamp((p - OCHRE_AT) / (1 - OCHRE_AT)));

/**
 * When MapLibre changes the ochre, in ms from the start of a change from the shade `from`: on a pick, from the time the shade gets
 * to OCHRE_AT to the end; on an erase, from the start until the shade gets to OCHRE_AT.
 */
export function ochreWindow(on: boolean, from: number): { start: number; duration: number } {
	if (!on) return { start: 0, duration: from > OCHRE_AT ? (1 - OCHRE_AT / from) * ERASE_MS : 0 };
	if (from >= 1) return { start: 0, duration: 0 };
	const start = (Math.max(0, OCHRE_AT - from) / (1 - from)) * SHADE_MS;
	return { start, duration: SHADE_MS - start };
}

/** The strength of the lines: on a pick they settle to SETTLED under the ochre; on an erase they stay full. */
export const strength = (on: boolean, p: number) => (on ? 1 - (1 - SETTLED) * ochre(p) : 1);

/** A random number generator with a seed (mulberry32), so that the hatch is the same each time and does not flicker. */
function random(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/**
 * The lines of one pass on a tile of w × h pixels: rows ROW apart at `angle`, each line 10 to 36 px long, 0.6 to 1.5 px wide,
 * with a strength of 0.35 to 0.85 and a gap of at most 5 px to the next. Only the lines with their middle on the tile, so a
 * tile that draws each line also one tile over on each side repeats with no double lines.
 */
export function hatchLines(w: number, h: number, angle: number, seed: number): Line[] {
	const next = random(seed);
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const half = Math.ceil(Math.hypot(w, h) / 2 / ROW) * ROW;
	const lines: Line[] = [];
	for (let y = -half; y <= half; y += ROW) {
		for (let x = -half; x < half; ) {
			const length = 10 + next() * 26;
			const alpha = 0.35 + next() * 0.5;
			const width = 0.6 + next() * 0.9;
			const [ya, yb] = [y + (next() - 0.5), y + (next() - 0.5) * 1.6];
			const [x0, y0] = [w / 2 + x * cos - ya * sin, h / 2 + x * sin + ya * cos];
			const [x1, y1] = [w / 2 + (x + length) * cos - yb * sin, h / 2 + (x + length) * sin + yb * cos];
			const [mx, my] = [(x0 + x1) / 2, (y0 + y1) / 2];
			if (mx >= 0 && mx < w && my >= 0 && my < h) lines.push({ x0, y0, x1, y1, width, alpha });
			x += length + next() * 5;
		}
	}
	return lines;
}

/** The box of a sweep: round the boxes of the parts of a country on the screen, clamped to the view. Null when under `least` px. */
export function sweepBox(boxes: readonly Box[], w: number, h: number, least = 8): Box | null {
	if (!boxes.length) return null;
	const box = {
		x0: Math.max(0, Math.min(...boxes.map((b) => b.x0))),
		y0: Math.max(0, Math.min(...boxes.map((b) => b.y0))),
		x1: Math.min(w, Math.max(...boxes.map((b) => b.x1))),
		y1: Math.min(h, Math.max(...boxes.map((b) => b.y1)))
	};
	return box.x1 - box.x0 < least || box.y1 - box.y0 < least ? null : box;
}
