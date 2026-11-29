import { describe, it, expect } from 'vitest';
import { ZOOM_SLOW, factorText, nextNotch, ringSvg, stopMotion, tapStep, valueAngle } from './dial';

const C = { ink: '#2b1f16', paper: '#fbf6ea', sea: '#cbbe9a', wax: '#8c1d18' };

describe('valueAngle', () => {
	it('puts the value ×1 at the triangle (225°) when the ring has not turned', () => {
		expect(valueAngle(1, 0)).toBeCloseTo(225, 9);
	});

	it('turns one step (×1.6) for each 30° of ring, clockwise to zoom in', () => {
		expect(valueAngle(1.6, 0)).toBeCloseTo(195, 9);
		expect(valueAngle(1.6, 30)).toBeCloseTo(225, 9);
		expect(valueAngle(1.6 ** 4, 120)).toBeCloseTo(225, 9);
	});
});

describe('tapStep', () => {
	it('gives the step of the value under a tap on the ring', () => {
		expect(tapStep(0, 225, 10)).toBeCloseTo(0, 9);
		expect(tapStep(0, 195, 10)).toBeCloseTo(1, 9);
		expect(tapStep(60, 195, 10)).toBeCloseTo(3, 9);
		// Across 0°: the values go on past the top of the ring.
		expect(tapStep(0, 345, 10)).toBeCloseTo(8, 9);
		// A little before the value ×1: less than half a step, so the tap still counts.
		expect(tapStep(0, 235, 10)).toBeCloseTo(-1 / 3, 9);
	});

	it('gives null outside the values, more than half a step past an end', () => {
		expect(tapStep(0, 250, 10)).toBeNull();
		expect(tapStep(0, 225 - 30 * 8.5 - 20, 8.5)).toBeNull();
		expect(tapStep(0, 225 - 30 * 8.5 - 10, 8.5)).toBeCloseTo(8.5 + 1 / 3, 9);
	});
});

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

describe('ringSvg', () => {
	const svg = ringSvg(7, 0, null, C);

	it('has the values 1, 4, 16 and 64, upright, in Alegreya Sans 500 at font size 6.4', () => {
		const labels = [...svg.matchAll(/<text [^>]*>(\d+)<\/text>/g)];
		expect(labels.map((m) => m[1])).toEqual(['1', '4', '16', '64']);
		for (const [text] of labels) {
			expect(text).toContain('font-family="Alegreya Sans, system-ui, sans-serif"');
			expect(text).toContain('font-weight="500"');
			expect(text).toContain('font-size="6.4"');
			expect(text).toMatch(/rotate\(0 /);
		}
	});

	it('has 120 grooves, a tick at each step and a short tick at each half step, and the red triangle', () => {
		const paths = [...svg.matchAll(/<path d="([^"]*)"/g)].map((m) => m[1]);
		expect(paths.some((d) => d.split('M').length - 1 === 120)).toBe(true);
		expect(paths.some((d) => d.split('M').length - 1 === 21)).toBe(true);
		expect(svg).toContain(`fill="${C.wax}"`);
		expect(svg).toContain('id="dish-7"');
	});

	it('turns with a transform: the ticks, the values and the grooves turn round the middle, and the values stay upright', () => {
		const turned = ringSvg(7, 37, null, C);
		const groups = [...turned.matchAll(/<g class="turn" transform="rotate\(([-\d.]+) 42 42\)">/g)].map((m) => +m[1]);
		expect(groups).toEqual([37, 37]);
		const labels = [...turned.matchAll(/<text class="up" x="([-\d.]+)" y="([-\d.]+)" transform="rotate\(([-\d.]+) ([-\d.]+) ([-\d.]+)\)"[^>]*>(\d+)<\/text>/g)];
		expect(labels).toHaveLength(4);
		for (const [, x, y, back, bx, by, v] of labels) {
			expect([+back, +bx, +by]).toEqual([-37, +x, +y]);
			// After the turn of its group, each value is where the page draws it: at valueAngle on a circle of 31.8.
			const a = ((valueAngle(+v, 37) - 37) * Math.PI) / 180;
			const [ax, ay] = [42 + 31.8 * Math.sin(a), 42 - 31.8 * Math.cos(a)];
			const t = (37 * Math.PI) / 180;
			const [px, py] = [42 + (+x - 42) * Math.cos(t) - (+y - 42) * Math.sin(t), 42 + (+x - 42) * Math.sin(t) + (+y - 42) * Math.cos(t)];
			const b = (valueAngle(+v, 37) * Math.PI) / 180;
			expect(Math.hypot(+x - ax, +y - ay)).toBeLessThan(0.01);
			expect(Math.hypot(px - (42 + 31.8 * Math.sin(b)), py - (42 - 31.8 * Math.cos(b)))).toBeLessThan(0.01);
		}
	});

	it('moves a pressed cap down', () => {
		expect(ringSvg(7, 0, 'in', C)).toContain('cy="22.8"');
		expect(svg).not.toContain('cy="22.8"');
	});
});
