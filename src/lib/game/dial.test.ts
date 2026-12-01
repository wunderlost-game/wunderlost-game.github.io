import { describe, it, expect } from 'vitest';
import { FRAME_MS, INDEX, NOTCH, STOP, ZOOM_SLOW, angleAt, dragTo, factorText, lensRing, markAt, marksOf, nextMark, outside, passedMarks, plateAt, ringOf, ringSvg, stepOf, stopMotion, turnOf } from './dial';

const C = { ink: '#2b1f16', paper: '#fbf6ea', sea: '#cbbe9a', wax: '#8c1d18' };
/** The ring of the score globe and the home globe ends at ×8. The play map here ends at ×110 (10 steps). */
const X8 = stepOf(8);
const labels = (marks: { label: string }[]) => marks.map((m) => m.label);

describe('marksOf (owner item H, owner picks S1, P1 and A0, 2026-12-01: the ring clicks at round numbers)', () => {
	it('puts a mark at 1, 1.5, 2, 3, 5 and 7 times 1, 10, 100 … up to the end of the ring, and one at the end', () => {
		expect(labels(marksOf(X8))).toEqual(['1', '1.5', '2', '3', '5', '7', '8.0']);
		expect(marksOf(X8).map((m) => m.end)).toEqual([false, false, false, false, false, false, true]);
		expect(labels(marksOf(10))).toEqual(['1', '1.5', '2', '3', '5', '7', '10', '15', '20', '30', '50', '70', '100', '110.0']);
		expect(labels(marksOf(stepOf(2000)))).toEqual(expect.arrayContaining(['150', '200', '300', '500', '700', '1000', '1500', '2000']));
	});

	it('puts each mark at its step: ×1.5 at 25.9° of ring, ×10 at 147° and ×100 at 294°', () => {
		const at = (label: string) => marksOf(10).find((m) => m.label === label)!.at;
		expect(at('1')).toBe(0);
		expect(NOTCH * at('1.5')).toBeCloseTo(25.9, 1);
		expect(NOTCH * at('10')).toBeCloseTo(147, 0);
		expect(NOTCH * at('100')).toBeCloseTo(294, 0);
		expect(at('110.0')).toBe(10);
	});

	it('has no end mark when a round number is less than 0.1 step below the end', () => {
		expect(labels(marksOf(stepOf(100.05))).at(-1)).toBe('100');
		expect(marksOf(stepOf(100.05)).some((m) => m.end)).toBe(false);
		expect(marksOf(stepOf(100)).some((m) => m.end)).toBe(false);
		// A round number past the end cannot be reached, so the end keeps its mark.
		expect(marksOf(stepOf(99.9)).at(-1)).toMatchObject({ label: '99.9', end: true, wide: false });
	});

	it('stops for a ring end that is NaN, Infinity or below ×1 (the first layout: a NaN zoom broke the map before)', () => {
		expect(labels(marksOf(NaN))).toEqual(['1']);
		expect(labels(marksOf(-1))).toEqual(['1']);
		expect(marksOf(Infinity).length).toBeLessThan(100);
	});

	it('makes the marks of ×10, ×100 and ×1000 wide on the ring, and no other mark, also not the end', () => {
		expect(marksOf(stepOf(2000)).filter((m) => m.wide).map((m) => m.label)).toEqual(['10', '100', '1000']);
		expect(marksOf(X8).some((m) => m.wide)).toBe(false);
		expect(marksOf(stepOf(10.5)).at(-1)).toMatchObject({ end: true, wide: false });
	});
});

describe('nextMark (the + and − caps and the arrow keys)', () => {
	it('goes to the next mark in the way of the cap or the arrow key', () => {
		expect(nextMark(0, 1, 10)).toBe(stepOf(1.5));
		expect(nextMark(stepOf(1.5), 1, 10)).toBe(stepOf(2));
		expect(nextMark(stepOf(1.5), -1, 10)).toBe(0);
	});

	it('between two marks (after a wheel or a pinch), goes to the next mark in that way', () => {
		expect(nextMark(stepOf(12), 1, 10)).toBe(stepOf(15));
		expect(nextMark(stepOf(12), -1, 10)).toBe(stepOf(10));
	});

	it('goes to the end of the ring from the last mark: from ×7 on a ×8 globe, + goes to ×8', () => {
		expect(nextMark(stepOf(7), 1, X8)).toBe(X8);
		expect(nextMark(stepOf(100), 1, stepOf(100.05))).toBe(stepOf(100.05));
	});

	it('stops at each end: at ×1 and at the end of the ring, a press does not move', () => {
		expect(nextMark(0, -1, 10)).toBe(0);
		expect(nextMark(X8, 1, X8)).toBe(X8);
		expect(nextMark(10, 1, 10)).toBe(10);
	});

	it('counts a zoom up to 0.01 step off a mark as that mark: the ring follows the map only to 0.002 (bug 2026-11-30: after a fold, the first + did nothing)', () => {
		expect(nextMark(-0.001, 1, 10)).toBe(stepOf(1.5));
		expect(nextMark(stepOf(1.5) - 0.005, 1, 10)).toBe(stepOf(2));
		expect(nextMark(stepOf(1.5) + 0.005, -1, 10)).toBe(0);
		expect(nextMark(stepOf(1.5) - 0.02, 1, 10)).toBe(stepOf(1.5));
	});
});

describe('passedMarks (the ring clicks at each mark that the zoom passes)', () => {
	it('gives the marks that a zoom in passes, in order: a mark counts when the zoom reaches it', () => {
		expect(labels(passedMarks(marksOf(10), 0, stepOf(12)))).toEqual(['1.5', '2', '3', '5', '7', '10']);
		expect(labels(passedMarks(marksOf(10), stepOf(4), stepOf(6)))).toEqual(['5']);
		expect(labels(passedMarks(marksOf(10), 0, stepOf(1.5)))).toEqual(['1.5']);
		expect(passedMarks(marksOf(10), stepOf(1.5), stepOf(1.9))).toEqual([]);
	});

	it('gives the marks that a zoom out passes, in the order of the move: ×1 is the last', () => {
		expect(labels(passedMarks(marksOf(10), stepOf(12), 0))).toEqual(['10', '7', '5', '3', '2', '1.5', '1']);
		expect(labels(passedMarks(marksOf(10), stepOf(12), stepOf(8)))).toEqual(['10']);
	});

	it('counts a mark a hair above the zoom once, when the zoom reaches it', () => {
		const pos = stepOf(1.5) - 1e-7;
		expect(labels(passedMarks(marksOf(10), pos, stepOf(2)))).toEqual(['1.5', '2']);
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

	it('a clockwise drag of 90° is 3 steps (×4.1), also across the top of the ring: the nearest mark is ×5', () => {
		const across = [-60, -50, -40, -30, -20, -10, 0, 10, 20, 30];
		expect(drag(across)).toBeCloseTo(90, 9);
		expect(markAt(drag(across), 10)).toBe(stepOf(5));
		// The same drag as angleAt gives it in screen points: from 300° (−60°) to 30°.
		expect(markAt(drag(across.map((a) => angleAt(Math.sin((a * Math.PI) / 180), -Math.cos((a * Math.PI) / 180)))), 10)).toBe(stepOf(5));
	});

	it('an anticlockwise drag zooms out: 60° back from ×10.5 (150°) is ×4.1, and the nearest mark is ×5', () => {
		expect(markAt(drag([100, 80, 60, 40], 10, 5 * NOTCH), 10)).toBe(stepOf(5));
	});

	it('one step is NOTCH (30°) of ring: the drag snaps to the mark nearest the ring', () => {
		expect(NOTCH).toBe(30);
		expect(INDEX).toBe(225);
		// ×1.5 is at 25.9° and ×2 at 44.2°: the half ways are at 12.9° and 35.1°.
		expect([markAt(12, 10), markAt(14, 10), markAt(35, 10), markAt(36, 10)]).toEqual([0, stepOf(1.5), stepOf(1.5), stepOf(2)]);
	});

	it('a full turn works: the ring follows the finger round and round, to a hard stop STOP° past each end', () => {
		const round = Array.from({ length: 37 }, (_, i) => -180 + 10 * i);
		expect(drag(round, 20)).toBeCloseTo(360, 9);
		expect(markAt(drag(round, 20), 20)).toBe(stepOf(300));
		expect(drag(round, 10)).toBe(10 * NOTCH + STOP);
		expect(markAt(drag(round, 10), 10)).toBe(10);
		expect(drag([0, -40, -80])).toBe(-STOP);
		expect(markAt(drag([0, -40, -80]), 10)).toBe(0);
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
	it('gives the zoom factor of a step with one decimal, also from ×10 up (owner, 2026-12-01: "I also want decimals above 10")', () => {
		expect([0, 1, 3, 5, 10].map(factorText)).toEqual(['1.0', '1.6', '4.1', '10.5', '110.0']);
		expect([stepOf(1.5), stepOf(5), stepOf(9.96), stepOf(45.33)].map(factorText)).toEqual(['1.5', '5.0', '10.0', '45.3']);
	});
});

describe('plateAt (owner, 2026-12-01: "I want the numbers to change very smoothly, not in large chunks")', () => {
	const frames = stopMotion();
	const n = frames.length;
	const X10 = stepOf(10);

	it('starts at the zoom before the move', () => {
		expect(plateAt(2, 5, 0, n)).toBe(2);
		// The first screen frame can have a time a little before the start of the move.
		expect(plateAt(2, 5, -5, n)).toBe(2);
	});

	it('stops one tenth short of the target: the plate shows the target in the frame where the map gets there, with its click', () => {
		expect(factorText(plateAt(0, stepOf(1.5), 10 * FRAME_MS, n))).toBe('1.4');
		expect(factorText(plateAt(X10, stepOf(7), 10 * FRAME_MS, n))).toBe('7.1');
		expect(factorText(plateAt(0, X10, (n - 1) * FRAME_MS, n))).toBe('9.9');
		// With one held frame (reduced motion) too.
		expect(factorText(plateAt(0, X10, 0, 1))).toBe('9.9');
		// A move of less than one tenth does not go back past its start.
		expect(plateAt(stepOf(7.95), stepOf(8), 10 * FRAME_MS, n)).toBeGreaterThanOrEqual(stepOf(7.95));
		expect(plateAt(stepOf(8), stepOf(7.95), 10 * FRAME_MS, n)).toBeLessThanOrEqual(stepOf(8));
	});

	it('stays near the held frames of the map: within 8 % of the move at the time of each held frame after the first', () => {
		frames.forEach((f, i) => i && expect(Math.abs(plateAt(0, X10, i * FRAME_MS, n) / X10 - f), String(i)).toBeLessThan(0.08));
	});

	it('counts on each screen frame (60 each second): no change is more than 12 % of the move', () => {
		let last = 0;
		for (let ms = 1000 / 60; ms <= n * FRAME_MS; ms += 1000 / 60) {
			const now = plateAt(0, X10, ms, n) / X10;
			expect(now - last).toBeLessThan(0.12);
			expect(now).toBeGreaterThanOrEqual(last);
			last = now;
		}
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

	it('keeps the plate outside the ring, also when a small globe makes the number larger than 16u (probe of 2026-12-01: a 5 px overlap)', () => {
		for (const r1 of [40, 60, 80, 100, 109, 120, 153, 180, 360]) {
			const { plate: p, u } = lensRing(r1);
			const gap = Math.hypot(Math.max(0, Math.abs(p.x) - p.w / 2), Math.max(0, Math.abs(p.y) - p.h / 2));
			expect(gap, String(r1)).toBeGreaterThanOrEqual(r1 + 2 * u - 1e-9);
		}
	});

	it('gives each cap a touch area of 44 px or more that does not cover the other cap or the plate (item J)', () => {
		for (const r1 of [40, 60, 80, 100, 109, 120, 153, 180, 264, 360]) {
			const { caps, plate: p } = lensRing(r1);
			const hit = caps.map((c) => ({ ...c, r: Math.max(c.r, 22) }));
			const [a, b] = hit;
			expect(Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r, `caps ${r1}`).toBeGreaterThanOrEqual(0);
			for (const c of hit) {
				const gap = Math.hypot(Math.max(0, Math.abs(c.x - p.x) - p.w / 2), Math.max(0, Math.abs(c.y - p.y) - p.h / 2)) - c.r;
				expect(gap, `plate ${r1}`).toBeGreaterThanOrEqual(0);
			}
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

	it('has 160 grooves, a long mark at each round number up to ×200 and a short mark half way between, and no even marks (item H)', () => {
		expect(paths.some((d) => lines(d) === 160)).toBe(true);
		const turn = svg.match(/<g class="turn"[^>]*>(.*?)<\/g>/)![1];
		const sets = [...turn.matchAll(/<path d="([^"]*)"[^>]*stroke-width="([\d.]+)"/g)].map((m) => ({ segs: m[1].split('M').slice(1), w: +m[2] })).filter((s) => s.segs.length !== 160);
		const angle = (seg: string) => {
			const [x, y] = seg.split('L')[0].split(',').map(Number);
			return ((angleAt(x, y) + 360) % 360);
		};
		const length = (seg: string) => {
			const [a, b] = seg.split('L').map((p) => p.split(',').map(Number));
			return Math.hypot(b[0] - a[0], b[1] - a[1]);
		};
		const ring = (f: number) => (((INDEX - NOTCH * stepOf(f)) % 360) + 360) % 360;
		const [long, wide, short] = [sets.find((s) => s.segs.length === 13), sets.find((s) => s.segs.length === 2), sets.find((s) => s.segs.length === 14)];
		expect(long!.segs.map(angle)).toEqual([1, 1.5, 2, 3, 5, 7, 15, 20, 30, 50, 70, 150, 200].map((f) => expect.closeTo(ring(f), 1)));
		expect(wide!.segs.map(angle)).toEqual([10, 100].map((f) => expect.closeTo(ring(f), 1)));
		// The short marks are half way between two round numbers, in steps: the first between ×1 and ×1.5.
		expect(angle(short!.segs[0])).toBeCloseTo(INDEX - (NOTCH * stepOf(1.5)) / 2, 1);
		// The widths of the page: ×10 and ×100 1.8 times as wide, the short marks 0.7 times.
		expect([long!.w, wide!.w, short!.w]).toEqual([1, 1.8, 0.7]);
		// The first mark is at the red mark (INDEX), from r0 + 0.55 B. The long marks are longer than the short marks.
		expect(long!.segs[0].startsWith(`${(-174.15 * Math.SQRT1_2).toFixed(2)},${(174.15 * Math.SQRT1_2).toFixed(2)}`)).toBe(true);
		expect(length(long!.segs[0])).toBeGreaterThan(length(short!.segs[0]) + 1);
		expect(length(wide!.segs[0])).toBeCloseTo(length(long!.segs[0]), 1);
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
