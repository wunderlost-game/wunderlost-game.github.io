import { describe, it, expect } from 'vitest';
import { dueClicks, edgeLook, follow, follower, ticker } from './ticks';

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

	it('has a strength of its own for the edge blur, full at 5 steps each second (owner pick C, calibrated on the game wheel)', () => {
		const f = run((t) => 2.5 * t, 1);
		expect(f.b).toBeCloseTo(2.5 / 5, 2);
		expect(f.s).toBeCloseTo(2.5 / 3.2, 2);
	});

	it('smooths the way of the zoom for the edge blur (150 ms)', () => {
		// In for 1 s, then out: the way turns from 1 toward −1, not at once.
		const path = (t: number) => (t < 1 ? 3 * t : 3 - 3 * (t - 1));
		expect(run(path, 0.9).way).toBeCloseTo(1, 6);
		const soon = run(path, 1.1).way;
		expect(soon).toBeGreaterThan(-0.5);
		expect(soon).toBeLessThan(0.9);
		expect(run(path, 2).way).toBeLessThan(-0.95);
	});

	it('with a zoom ZOOM_SLOW times as slow, gives the same strengths for the same hand movement', () => {
		expect(run((t) => t, 1, 2).s).toBeCloseTo(run((t) => 2 * t, 1).s, 9);
		expect(run((t) => 2 * t, 1, 2).b).toBeCloseTo(run((t) => 4 * t, 1).b, 9);
	});
});

describe('edgeLook', () => {
	it('is the look C "Tunnel in, open out" of the page: stronger when faster, a smaller sharp middle on the way in', () => {
		expect(edgeLook(0, 1)).toEqual({ opacity: 0, blur: 1, sharp: 44, full: 84 });
		expect(edgeLook(1, 1)).toEqual({ opacity: 1, blur: 8, sharp: 18, full: 62 });
		expect(edgeLook(1, -1)).toEqual({ opacity: 1, blur: 4, sharp: 52, full: 94 });
		expect(edgeLook(0.06, 1).opacity).toBe(0.5);
	});

	it('rounds the blur to 0.25 px and the % to whole numbers, so a small change does not restyle the layer', () => {
		expect(edgeLook(0.5, 0)).toEqual({ opacity: 1, blur: 3.5, sharp: 43, full: 85 });
	});
});

describe('dueClicks', () => {
	const half = () => 0.5;
	/** The clicks when the zoom goes from `from` to `to` in one frame. */
	const clicks = (from: number, to: number, s = 0) => {
		const k = ticker();
		dueClicks(k, from, 1, s, 0, half);
		return dueClicks(k, to, to > from ? 1 : -1, s, 1 / 60, half);
	};

	it('gives nothing on the first frame', () => {
		expect(dueClicks(ticker(), 3.5, 1, 0, 0)).toEqual([]);
	});

	it('clicks once each time the zoom passes a whole step', () => {
		expect(clicks(0.9, 1.1)).toHaveLength(1);
		expect(clicks(0.5, 1)).toHaveLength(1);
		expect(clicks(1, 1.9)).toHaveLength(0);
		expect(clicks(0, 0.99)).toHaveLength(0);
		expect(clicks(0.2, 3.1)).toHaveLength(3);
	});

	it('clicks once each time the zoom passes a whole step on the way out', () => {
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
		dueClicks(k, 0.9, 1, 0, 0);
		const [first] = dueClicks(k, 1.1, 1, 0, 0.01);
		const [second] = dueClicks(k, 2.1, 1, 0, 0.015);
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
		dueClicks(k, 0.9, 1, 0, 0, () => 0);
		const [low] = dueClicks(k, 1.1, 1, 0, 0.01, () => 0);
		dueClicks(k, 1.9, 1, 0, 0.2, () => 1);
		const [high] = dueClicks(k, 2.1, 1, 0, 0.21, () => 1);
		expect(low.level).toBeCloseTo(0.217 * 0.85, 6);
		expect(high.level).toBeCloseTo(0.217, 6);
		expect(low.pitch).toBeCloseTo(1.03 * 0.965, 6);
		expect(high.pitch).toBeCloseTo(1.03 * 1.035, 6);
	});
});
