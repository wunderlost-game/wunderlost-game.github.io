import { describe, it, expect } from 'vitest';
import { INDEX, NOTCH, STOP, ZOOM_SLOW, angleAt, clampStep, dragTo, factorText, lensRing, nextNotch, notchAt, outside, ringOf, ringSvg, stopMotion, turnOf } from './dial';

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

describe('the cap and key steps (clampStep of nextNotch)', () => {
	it('goes one step for each press of a cap or an arrow key', () => {
		expect(clampStep(nextNotch(3, 1), 10)).toBe(4);
		expect(clampStep(nextNotch(3, -1), 10)).toBe(3 - 1);
		expect(clampStep(nextNotch(3.4, 1), 10)).toBe(4);
	});

	it('stops at each end: at the start view and at the deepest zoom, a press does not move', () => {
		expect(clampStep(nextNotch(0, -1), 10)).toBe(0);
		expect(clampStep(nextNotch(10, 1), 10)).toBe(10);
		// The deepest zoom changes with the latitude, so it need not be a whole step.
		expect(clampStep(nextNotch(7, 1), 7.4)).toBe(7.4);
		expect(clampStep(nextNotch(7.4, 1), 7.4)).toBe(7.4);
	});

	it('Home goes back to the start view', () => {
		expect(clampStep(0, 10)).toBe(0);
	});
});

describe('the ring drag (owner pick R1)', () => {
	it('gives the angle of a point clockwise from the top of the ring, as the red mark (INDEX)', () => {
		expect(angleAt(0, -10)).toBeCloseTo(0, 9);
		expect(angleAt(10, 0)).toBeCloseTo(90, 9);
		expect(angleAt(0, 10)).toBeCloseTo(180, 9);
		expect(angleAt(-10, 0)).toBeCloseTo(-90, 9);
		expect(angleAt(-10, 10)).toBeCloseTo(-135, 9);
	});

	it('wraps the turn between two moves at ±180°, so a drag over the top is a small turn', () => {
		expect(turnOf(350, 20)).toBeCloseTo(30, 9);
		expect(turnOf(20, 350)).toBeCloseTo(-30, 9);
		expect(turnOf(-170, 170)).toBeCloseTo(-20, 9);
		expect(turnOf(170, -170)).toBeCloseTo(20, 9);
		expect(turnOf(10, 100)).toBeCloseTo(90, 9);
	});

	/** The ring after a drag through the angles `path` (degrees, as angleAt gives them), from `rot`. */
	const drag = (path: number[], max = 10, rot = 0) => path.slice(1).reduce((r, a, i) => dragTo(r, path[i], a, max), rot);

	it('a clockwise drag of 90° is 3 steps, also across the top of the ring', () => {
		const across = [-60, -50, -40, -30, -20, -10, 0, 10, 20, 30];
		expect(drag(across)).toBeCloseTo(90, 9);
		expect(notchAt(drag(across), 10)).toBe(3);
		// The same drag as angleAt gives it in screen points: from 300° (−60°) to 30°.
		expect(notchAt(drag(across.map((a) => angleAt(Math.sin((a * Math.PI) / 180), -Math.cos((a * Math.PI) / 180)))), 10)).toBe(3);
	});

	it('an anticlockwise drag zooms out: 60° back is 2 steps', () => {
		expect(notchAt(drag([100, 80, 60, 40], 10, 5 * NOTCH), 10)).toBe(3);
	});

	it('one step is NOTCH (30°) of ring: the notch nearest the ring', () => {
		expect(NOTCH).toBe(30);
		expect(INDEX).toBe(225);
		expect([notchAt(14, 10), notchAt(16, 10), notchAt(44, 10), notchAt(46, 10)]).toEqual([0, 1, 1, 2]);
	});

	it('a full turn works: the ring follows the finger round and round, to a hard stop STOP° past each end', () => {
		const round = Array.from({ length: 37 }, (_, i) => -180 + 10 * i);
		expect(drag(round, 20)).toBeCloseTo(360, 9);
		expect(notchAt(drag(round, 20), 20)).toBe(12);
		expect(drag(round, 10)).toBe(10 * NOTCH + STOP);
		expect(notchAt(drag(round, 10), 10)).toBe(10);
		expect(drag([0, -40, -80])).toBe(-STOP);
		expect(notchAt(drag([0, -40, -80]), 10)).toBe(0);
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

describe('lensRing (the sizes of style M for a circle of 360 px, scaled with the circle)', () => {
	it('for a circle of 360 px: a band of 13 px, the plate at 225°, r1 + 31, and the caps at 126° and 144°, r1 + 21', () => {
		const g = lensRing(180);
		expect(g.u).toBe(1);
		expect(g.band).toBe(13);
		expect(g.r0).toBe(167);
		const at = (deg: number, r: number) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)];
		expect([g.plate.x, g.plate.y]).toEqual(at(INDEX, 211).map((n) => expect.closeTo(n, 9)));
		expect(g.plate.w).toBeCloseTo(52, 9);
		expect(g.plate.h).toBeCloseTo(26, 9);
		expect(g.font).toBe(16);
		expect(g.caps.map((c) => [c.x, c.y])).toEqual([at(126, 201), at(144, 201)].map((p) => p.map((n) => expect.closeTo(n, 9))));
		expect(g.caps.every((c) => c.r === 19)).toBe(true);
		// The ring drag: from 6 px inside the map circle to 14 px outside the ring.
		expect(g.hit).toEqual([161, 194]);
	});

	it('scales with the circle: twice the circle, twice the band, the caps and the number', () => {
		const g = lensRing(360);
		expect([g.u, g.band, g.r0, g.font, g.caps[0].r]).toEqual([2, 26, 334, 32, 30]);
	});

	it('keeps the band at 12 px or more, the caps at 38 px or more and the number at 14 px or more on a small globe', () => {
		const g = lensRing(100);
		expect(g.band).toBe(12);
		expect(g.r0).toBe(88);
		expect(2 * g.caps[0].r).toBe(38);
		expect(g.font).toBe(14);
	});

	it('keeps the caps outside the ring, also when a small globe makes them larger than 30u (probe of 2026-11-30: a 1 px overlap)', () => {
		for (const r1 of [80, 120, 153, 170, 180, 360]) {
			const g = lensRing(r1);
			for (const c of g.caps) expect(Math.hypot(c.x, c.y) - c.r, String(r1)).toBeGreaterThanOrEqual(r1 + 2 * g.u - 1e-9);
		}
	});

	it('keeps the + and − caps apart on a small globe, and at 126° and 144° when there is room (review of 2026-11-30)', () => {
		for (const r1 of [50, 70, 90, 101, 120, 180, 360]) {
			const [a, b] = lensRing(r1).caps;
			expect(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r, String(r1)).toBeGreaterThanOrEqual(2 * lensRing(r1).u - 1e-9);
		}
		const deg = (c: { x: number; y: number }) => (Math.atan2(c.x, -c.y) * 180) / Math.PI;
		expect(lensRing(180).caps.map(deg)).toEqual([expect.closeTo(126, 9), expect.closeTo(144, 9)]);
	});

	it('gives a map circle of 1 px or more for a tiny circle (the first layout, before the sizes come: a NaN zoom broke the map)', () => {
		for (const r1 of [1, 5, 12]) expect(lensRing(r1).r0, String(r1)).toBeGreaterThanOrEqual(1);
	});

	it('ringOf gives the ring around a map circle (r0): the inverse of lensRing', () => {
		for (const r0 of [60, 88, 154, 167, 172, 410]) expect(lensRing(ringOf(r0)).r0).toBeCloseTo(r0, 9);
	});

	it('outside gives the caps as circles and the plate as a box, round the middle of the circle', () => {
		const { round, boxes } = outside(180);
		const g = lensRing(180);
		expect(round).toEqual(g.caps);
		expect(boxes).toEqual([{ x: g.plate.x - 26, y: g.plate.y - 13, w: 52, h: 26 }]);
	});
});

describe('ringSvg (style M)', () => {
	const svg = ringSvg(180, 0, C);
	const paths = [...svg.matchAll(/<path d="([^"]*)"/g)].map((m) => m[1]);
	const lines = (d: string) => d.split('M').length - 1;

	it('has no values on the ring: one number on the plate shows the zoom (owner, 2026-11-30: the numbers are too small on an iPhone)', () => {
		expect(svg).toMatch(/^</);
		expect(svg).not.toContain('<text');
	});

	it('has 160 grooves, a mark at each step and a shorter mark at each half step, all round the ring', () => {
		expect(paths.some((d) => lines(d) === 160)).toBe(true);
		const marks = paths.find((d) => lines(d) === 24);
		expect(marks).toBeDefined();
		const length = (seg: string) => {
			const [a, b] = seg.split('L').map((p) => p.split(',').map(Number));
			return Math.hypot(b[0] - a[0], b[1] - a[1]);
		};
		const segs = marks!.split('M').slice(1);
		// The first mark is at the red mark (INDEX), from r0 + 0.55 B.
		expect(segs[0].startsWith(`${(-174.15 * Math.SQRT1_2).toFixed(2)},${(174.15 * Math.SQRT1_2).toFixed(2)}`)).toBe(true);
		expect(length(segs[0])).toBeGreaterThan(length(segs[1]) + 1);
		expect(length(segs[2])).toBeCloseTo(length(segs[0]), 1);
	});

	it('has the fixed red mark outside the ring at 225°: its tip at r1 + 1u, its base at r1 + 10u', () => {
		const tip = (181 * Math.SQRT1_2).toFixed(2);
		expect(svg).toContain(`M-${tip},${tip}`);
		expect(svg).toContain(`fill="${C.wax}"`);
	});

	it('turns with a transform: the grooves and the marks are in one group that turns round the middle', () => {
		const turned = ringSvg(180, 37, C);
		expect([...turned.matchAll(/<g class="turn" transform="rotate\(([-\d.]+)\)">/g)].map((m) => +m[1])).toEqual([37]);
		// The fixed parts do not change with the turn.
		expect(turned.replace(/rotate\([-\d.]+\)/, '')).toBe(svg.replace(/rotate\([-\d.]+\)/, ''));
	});

	it('scales with the circle: the ring of a circle of 720 px is the ring of 360 px, twice as large', () => {
		const big = ringSvg(360, 0, C);
		expect(big).toContain(`M-${(362 * Math.SQRT1_2).toFixed(2)},${(362 * Math.SQRT1_2).toFixed(2)}`);
	});
});
