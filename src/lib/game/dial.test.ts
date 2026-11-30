import { describe, it, expect } from 'vitest';
import { NUMBER_PX, ZOOM_SLOW, factorText, nextNotch, numberSize, ringSvg, stopMotion } from './dial';

const C = { ink: '#2b1f16', paper: '#fbf6ea', sea: '#cbbe9a', wax: '#8c1d18' };

describe('nextNotch', () => {
	it('gives the next whole step in the way of the cap or the arrow key', () => {
		expect(nextNotch(3, 1)).toBe(4);
		expect(nextNotch(3, -1)).toBe(2);
	});

	it('between two notches (after a wheel or a pinch), goes to the next notch: never more than one step', () => {
		expect([nextNotch(3.4, 1), nextNotch(3.4, -1), nextNotch(3.6, 1), nextNotch(3.6, -1)]).toEqual([4, 3, 4, 3]);
		// A step that is a little off by rounding counts as that step.
		expect(nextNotch(3 - 1e-9, 1)).toBe(4);
		expect(nextNotch(3 + 1e-9, -1)).toBe(2);
	});

	it('counts a step up to 0.01 off a notch as that notch: the ring follows the map only to 0.002 (bug 2026-11-30: after a fold, the first + did nothing)', () => {
		expect(nextNotch(-0.001, 1)).toBe(1);
		expect(nextNotch(2.995, 1)).toBe(4);
		expect(nextNotch(3.005, -1)).toBe(2);
		expect(nextNotch(2.98, 1)).toBe(3);
	});
});

describe('stopMotion', () => {
	it('is 4 held frames at the normal speed, smaller at the end (quadOut)', () => {
		expect(stopMotion(1)).toEqual([0.4375, 0.75, 0.9375, 1]);
	});

	it('has ZOOM_SLOW times as many frames for a slower zoom, so the frames stay 12 each second (owner request, 2026-11-29)', () => {
		expect(stopMotion(1.5)).toHaveLength(6);
		expect(stopMotion(2)).toHaveLength(8);
		expect(stopMotion(2).at(-1)).toBe(1);
	});

	it('zooms 1.5 times as slow in the game: 6 held frames for each step (owner change from 2, 2026-11-29)', () => {
		expect(ZOOM_SLOW).toBe(1.5);
		expect(stopMotion()).toHaveLength(6);
	});
});

describe('factorText', () => {
	it('gives the zoom factor of a step, with one decimal below 10', () => {
		expect([0, 1, 3, 5, 10].map(factorText)).toEqual(['1', '1.6', '4.1', '10', '110']);
	});
});

describe('numberSize', () => {
	/** The zoom numbers from ×1 to the deepest zoom of a small phone near a pole (approximately 25 steps). */
	const numbers = [...new Set(Array.from({ length: 251 }, (_, i) => factorText(i / 10)))];
	/** The figures are 0.48 em wide (lining, tabular), the point 0.23 em, the × 0.6 of the size; the figures are 0.7 em high. */
	const box = (text: string, size: number) => ({ w: size * (0.6 * 0.48 + [...text].reduce((w, c) => w + (c === '.' ? 0.23 : 0.48), 0)), h: 0.7 * size });

	it('fits each number in the dish of the ring (r 21), 1.5 px in', () => {
		for (const text of numbers) {
			const { w, h } = box(text, numberSize(text));
			expect(Math.hypot(w / 2, h / 2), text).toBeLessThanOrEqual(19.5 + 1e-9);
		}
	});

	it('is the same large size up to three figures, and at least 16 px up to four figures', () => {
		expect(NUMBER_PX).toBeGreaterThanOrEqual(20);
		for (const text of numbers.filter((n) => n.replace('.', '').length <= 3)) expect(numberSize(text), text).toBe(NUMBER_PX);
		for (const text of numbers.filter((n) => n.length === 4)) expect(numberSize(text), text).toBeGreaterThanOrEqual(16);
	});
});

describe('ringSvg', () => {
	const svg = ringSvg(7, 0, null, C);

	it('has no values on the ring: the zoom number is in the middle (owner, 2026-11-30: the numbers are too small on an iPhone)', () => {
		expect(svg).not.toContain('<text');
		expect(ringSvg(7, 37, 'in', C)).not.toContain('<text');
	});

	it('has 120 grooves, a tick at each step and a short tick at each half step, and the red triangle', () => {
		const paths = [...svg.matchAll(/<path d="([^"]*)"/g)].map((m) => m[1]);
		expect(paths.some((d) => d.split('M').length - 1 === 120)).toBe(true);
		expect(paths.some((d) => d.split('M').length - 1 === 21)).toBe(true);
		expect(svg).toContain(`fill="${C.wax}"`);
		expect(svg).toContain('id="dish-7"');
	});

	it('turns with a transform: the ticks and the grooves turn round the middle', () => {
		const turned = ringSvg(7, 37, null, C);
		const groups = [...turned.matchAll(/<g class="turn" transform="rotate\(([-\d.]+) 42 42\)">/g)].map((m) => +m[1]);
		expect(groups).toEqual([37, 37]);
	});

	it('moves a pressed cap down', () => {
		expect(ringSvg(7, 0, 'in', C)).toContain('cy="22.8"');
		expect(svg).not.toContain('cy="22.8"');
	});
});
