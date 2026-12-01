import { describe, it, expect } from 'vitest';
import { marksOf, stepOf, type Mark } from './dial';
import { dueClicks, follow, follower, ticker } from './ticks';

/** A mark at each whole step, as the clicks were before item H: the tests of the gap, the strength and the pitch use them. */
const whole: Mark[] = Array.from({ length: 21 }, (_, i) => ({ at: i, label: String(i), wide: false, end: false }));

/** Runs the follower over a zoom path (in steps) at 60 frames each second. `slow`: ZOOM_SLOW (1 = the speeds of the page). */
function run(path: (t: number) => number, seconds: number, slow = 1) {
	const f = follower();
	for (let t = 0; t <= seconds + 1e-9; t += 1 / 60) follow(f, path(t), 1 / 60, slow);
	return f;
}

describe('follow', () => {
	it('follows the speed of the zoom in steps each second', () => {
		const f = run((t) => 2 * t, 1);
		expect(f.v).toBeCloseTo(2, 1);
		// The strength is the speed as a part of 3.2 steps each second.
		expect(f.s).toBeCloseTo(2 / 3.2, 1);
		expect(f.dir).toBe(1);
	});

	it('gives the direction of the last movement', () => {
		expect(run((t) => 5 - 2 * t, 1).dir).toBe(-1);
	});

	it('comes up fast and dies away slowly', () => {
		// 0.1 s at 4 steps each second: the strength is near its top (attack 50 ms).
		expect(run((t) => 4 * Math.min(t, 0.1), 0.1).s).toBeGreaterThan(0.6);
		// 0.3 s after the zoom stops, some strength stays (release 350 ms). After 1.5 s, almost none.
		expect(run((t) => 4 * Math.min(t, 0.5), 0.8).s).toBeGreaterThan(0.3);
		expect(run((t) => 4 * Math.min(t, 0.5), 2).s).toBeLessThan(0.02);
	});

	it('gives the strength of the clicks as the speed over 3.2 steps each second', () => {
		expect(run((t) => 2.5 * t, 1).s).toBeCloseTo(2.5 / 3.2, 2);
	});

	it('with a zoom ZOOM_SLOW times as slow, gives the same strengths for the same hand movement', () => {
		expect(run((t) => t, 1, 2).s).toBeCloseTo(run((t) => 2 * t, 1).s, 9);
	});
});

describe('dueClicks', () => {
	const half = () => 0.5;
	/** The clicks when the zoom goes from `from` to `to` in one frame. */
	const clicks = (from: number, to: number, s = 0) => {
		const k = ticker();
		dueClicks(k, from, 1, s, 0, whole, half);
		return dueClicks(k, to, to > from ? 1 : -1, s, 1 / 60, whole, half);
	};

	it('gives nothing on the first frame', () => {
		expect(dueClicks(ticker(), 3.5, 1, 0, 0, whole)).toEqual([]);
	});

	it('clicks once each time the zoom passes a mark (here a mark at each whole step)', () => {
		expect(clicks(0.9, 1.1)).toHaveLength(1);
		expect(clicks(0.5, 1)).toHaveLength(1);
		expect(clicks(1, 1.9)).toHaveLength(0);
		expect(clicks(0, 0.99)).toHaveLength(0);
		expect(clicks(0.2, 3.1)).toHaveLength(3);
	});

	it('clicks once each time the zoom passes a mark on the way out', () => {
		expect(clicks(2.1, 1.9)).toHaveLength(1);
		expect(clicks(1.5, 1)).toHaveLength(1);
		expect(clicks(2, 1.5)).toHaveLength(0);
	});

	it('keeps the clicks at least 22 ms apart, and drops those that would start more than 150 ms late', () => {
		const fast = clicks(0, 4);
		expect(fast).toHaveLength(4);
		const all = clicks(0, 10);
		expect(all).toHaveLength(7);
		for (const list of [fast, all]) for (let i = 1; i < list.length; i++) expect(list[i].when - list[i - 1].when).toBeGreaterThanOrEqual(0.022 - 1e-9);
		expect(Math.max(...all.map((c) => c.when))).toBeLessThanOrEqual(1 / 60 + 0.15);
	});

	it('keeps the gap across frames', () => {
		const k = ticker();
		dueClicks(k, 0.9, 1, 0, 0, whole);
		const [first] = dueClicks(k, 1.1, 1, 0, 0.01, whole);
		const [second] = dueClicks(k, 2.1, 1, 0, 0.015, whole);
		expect(second.when - first.when).toBeCloseTo(0.022, 6);
	});

	it('gives a higher, harder click when the zoom is fast (pitch R), a little higher in than out', () => {
		const [slowIn] = clicks(0.9, 1.1, 0);
		const [fastIn] = clicks(0.9, 1.1, 1);
		const [slowOut] = clicks(1.1, 0.9, 0);
		expect(slowIn.pitch).toBeCloseTo(1.03, 6);
		expect(slowOut.pitch).toBeCloseTo(0.97, 6);
		expect(fastIn.pitch).toBeCloseTo(2 ** 0.35 * 1.03, 6);
		expect([slowIn.edge, fastIn.edge]).toEqual([0.5, 1.5]);
		expect([slowIn.body, fastIn.body]).toEqual([0.8, 1.1]);
	});

	it('gives each click the gain of the ratchet click, with a little random pitch and loudness', () => {
		const k = ticker();
		dueClicks(k, 0.9, 1, 0, 0, whole, () => 0);
		const [low] = dueClicks(k, 1.1, 1, 0, 0.01, whole, () => 0);
		dueClicks(k, 1.9, 1, 0, 0.2, whole, () => 1);
		const [high] = dueClicks(k, 2.1, 1, 0, 0.21, whole, () => 1);
		expect(low.level).toBeCloseTo(0.217 * 0.85, 6);
		expect(high.level).toBeCloseTo(0.217, 6);
		expect(low.pitch).toBeCloseTo(1.03 * 0.965, 6);
		expect(high.pitch).toBeCloseTo(1.03 * 1.035, 6);
	});
	it('clicks at the round numbers (item H, S1): 6 clicks from ×1 to ×12 (1.5, 2, 3, 5, 7, 10), each the same click (A0)', () => {
		const k = ticker();
		const marks = marksOf(10);
		dueClicks(k, 0, 1, 0, 0, marks, half);
		const list = dueClicks(k, stepOf(12), 1, 0, 1 / 60, marks, half);
		expect(list).toHaveLength(6);
		expect(new Set(list.map(({ when, ...same }) => JSON.stringify(same))).size).toBe(1);
	});

	it('clicks 7 times from ×12 back to ×1 (10, 7, 5, 3, 2, 1.5, 1), one after the other', () => {
		const k = ticker();
		const marks = marksOf(10);
		dueClicks(k, stepOf(12), -1, 0, 0, marks, half);
		const list = dueClicks(k, 0, -1, 0, 1 / 60, marks, half);
		expect(list).toHaveLength(7);
		for (let i = 1; i < list.length; i++) expect(list[i].when).toBeGreaterThan(list[i - 1].when);
	});
});
