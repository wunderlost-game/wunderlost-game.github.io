import { describe, expect, it } from 'vitest';
import { ERASE_MS, OCHRE_AT, PASSES, SHADE_MS, cover, hatchLines, ochre, ochreWindow, shadeAt, strength, sweepBox } from './charcoal';

describe('shadeAt', () => {
	it('shades from 0 to 1 in SHADE_MS on a pick', () => {
		const s = { on: true, from: 0, at: 1000 };
		expect(shadeAt(s, 1000, false)).toEqual({ p: 0, moving: true });
		expect(shadeAt(s, 1000 + SHADE_MS / 2, false).p).toBeCloseTo(0.5);
		expect(shadeAt(s, 1000 + SHADE_MS, false)).toEqual({ p: 1, moving: false });
	});

	it('erases from the shade it had to 0 in ERASE_MS', () => {
		const s = { on: false, from: 0.6, at: 0 };
		expect(shadeAt(s, ERASE_MS / 2, false).p).toBeCloseTo(0.3);
		expect(shadeAt(s, ERASE_MS, false)).toEqual({ p: 0, moving: false });
	});

	it('goes on from where an interrupted change was', () => {
		expect(shadeAt({ on: true, from: 0.4, at: 0 }, SHADE_MS / 2, false).p).toBeCloseTo(0.7);
	});

	it('shows the end at once with reduced motion', () => {
		expect(shadeAt({ on: true, from: 0, at: 0 }, 0, true)).toEqual({ p: 1, moving: false });
		expect(shadeAt({ on: false, from: 1, at: 0 }, 0, true)).toEqual({ p: 0, moving: false });
	});
});

describe('the passes', () => {
	it('has three passes with the angles and the strengths of the spec', () => {
		expect(PASSES).toEqual([
			{ angle: -0.78, alpha: 0.95 },
			{ angle: -0.55, alpha: 0.7 },
			{ angle: -1.0, alpha: 0.7 }
		]);
	});

	it('covers clamp(3p - i, 0, 1) of the box with pass i', () => {
		expect([0, 1, 2].map((i) => cover(0, i))).toEqual([0, 0, 0]);
		expect([0, 1, 2].map((i) => cover(0.5, i))).toEqual([1, 0.5, 0]);
		expect([0, 1, 2].map((i) => cover(1, i))).toEqual([1, 1, 1]);
	});
});

describe('the ochre and the settle', () => {
	it('starts the ochre under the last pass, at p = 0.45, with a cubic ease out', () => {
		expect(ochre(0)).toBe(0);
		expect(ochre(0.45)).toBe(0);
		expect(ochre(0.45 + 0.55 / 2)).toBeCloseTo(1 - 0.5 ** 3);
		expect(ochre(1)).toBe(1);
	});

	it('settles the lines of a pick to 35 %, and keeps them full on an erase', () => {
		expect(strength(true, 0)).toBe(1);
		expect(strength(true, 1)).toBeCloseTo(0.35);
		expect(strength(false, 1)).toBe(1);
		expect(strength(false, 0.2)).toBe(1);
	});
});

describe('hatchLines', () => {
	const lines = hatchLines(200, 120, -0.78, 1);

	it('gives the same lines for the same seed, so the hatch does not flicker', () => {
		expect(hatchLines(200, 120, -0.78, 1)).toEqual(lines);
		expect(hatchLines(200, 120, -0.78, 2)).not.toEqual(lines);
	});

	it('makes lines of charcoal with the sizes of the spec', () => {
		expect(lines.length).toBeGreaterThan(100);
		for (const l of lines) {
			expect(l.width).toBeGreaterThanOrEqual(0.6);
			expect(l.width).toBeLessThanOrEqual(1.5);
			expect(l.alpha).toBeGreaterThanOrEqual(0.35);
			expect(l.alpha).toBeLessThanOrEqual(0.85);
			const length = Math.hypot(l.x1 - l.x0, l.y1 - l.y0);
			expect(length).toBeGreaterThanOrEqual(10);
			expect(length).toBeLessThanOrEqual(36.1);
		}
	});

	it('puts the rows 3.2 px apart, with gaps of at most 5 px in a row', () => {
		// In the frame of the pass (turned back by the angle), the rows are lines of the same y.
		const back = (x: number, y: number): [number, number] => [x * Math.cos(0.78) - y * Math.sin(0.78), x * Math.sin(0.78) + y * Math.cos(0.78)];
		const rows = new Map<number, [number, number][]>();
		for (const l of lines) {
			const [a, ay] = back(l.x0 - 100, l.y0 - 60);
			const [b] = back(l.x1 - 100, l.y1 - 60);
			const row = Math.round(ay / 3.2);
			rows.set(row, [...(rows.get(row) ?? []), [a, b]]);
		}
		expect(rows.size).toBeGreaterThan(20);
		for (const segments of rows.values()) {
			segments.sort((p, q) => p[0] - q[0]);
			for (let i = 1; i < segments.length; i++) expect(segments[i][0] - segments[i - 1][1]).toBeLessThanOrEqual(5.01);
		}
	});
});

describe('sweepBox', () => {
	it('is the box round the boxes of the parts, clamped to the view', () => {
		expect(sweepBox([{ x0: -20, y0: 10, x1: 60, y1: 50 }, { x0: 80, y0: 30, x1: 120, y1: 90 }], 100, 80)).toEqual({ x0: 0, y0: 10, x1: 100, y1: 80 });
	});

	it('is null when the box is smaller than 8 px, or out of the view', () => {
		expect(sweepBox([{ x0: 10, y0: 10, x1: 16, y1: 40 }], 100, 80)).toBeNull();
		expect(sweepBox([{ x0: 120, y0: 10, x1: 160, y1: 40 }], 100, 80)).toBeNull();
		expect(sweepBox([], 100, 80)).toBeNull();
	});
});

describe('ochreWindow', () => {
	it('fades the ochre in from the time the shade gets to OCHRE_AT to the end of a pick', () => {
		expect(OCHRE_AT).toBe(0.45);
		const w = ochreWindow(true, 0);
		expect(w.start).toBeCloseTo(0.45 * SHADE_MS);
		expect(w.start + w.duration).toBeCloseTo(SHADE_MS);
	});

	it('starts at once for a pick that interrupts an erase past OCHRE_AT, and has no NaN at a full shade', () => {
		expect(ochreWindow(true, 0.6)).toEqual({ start: 0, duration: SHADE_MS });
		expect(ochreWindow(true, 1)).toEqual({ start: 0, duration: 0 });
	});

	it('fades the ochre out at the start of an erase, until the shade gets to OCHRE_AT', () => {
		const w = ochreWindow(false, 1);
		expect(w.start).toBe(0);
		expect(w.duration).toBeCloseTo(0.55 * ERASE_MS);
		expect(ochreWindow(false, 0.3)).toEqual({ start: 0, duration: 0 });
	});
});
