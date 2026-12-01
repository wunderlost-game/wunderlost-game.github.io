import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERASE_MS, SHADE_MS } from './charcoal';
import { REVEAL_LEAD, REVEAL_STEP, SCORE_MS, TURN_MS, eraseStrokes, hatchStrokes, pickCue, revealAt, revealCues } from './sound';

const picks = (...results: boolean[]) => results.map((correct, i) => ({ code: `C${i}`, correct }));

describe('pickCue', () => {
	it('gives place for a new pick, remove for a removed pick, and nothing for no change', () => {
		expect(pickCue([], ['FRA'])).toBe('place');
		expect(pickCue(['FRA', 'DEU'], ['DEU'])).toBe('remove');
		// A 5th tap when the 4 slots are full changes nothing.
		expect(pickCue(['FRA', 'DEU', 'ITA', 'ESP'], ['FRA', 'DEU', 'ITA', 'ESP'])).toBeNull();
	});
});

describe('the pick and remove sounds (item N, owner 2026-12-01: "sound like someone\'s sketching on a piece of paper")', () => {
	// Random sources: the low end, the middle and the high end of each jitter.
	const sources = [() => 0, () => 0.5, () => 0.999];
	const end = (strokes: { at: number; length: number }[]) => Math.max(...strokes.map((s) => s.at + s.length));

	it('P1 hatch: 6 strokes in 3 passes 0.14 s apart, from the tap, all over before the hatch is drawn (SHADE_MS)', () => {
		for (const random of sources) {
			const strokes = hatchStrokes(random);
			expect(strokes).toHaveLength(6);
			strokes.forEach((s, n) => {
				const [pass, k] = [Math.floor(n / 2), n % 2];
				expect(s.at - pass * 0.14 - k * 0.066).toBeGreaterThanOrEqual(0);
				expect(s.at - pass * 0.14 - k * 0.066).toBeLessThanOrEqual(0.006);
				// Each pass is a stroke up and a stroke down, and the first pass is the strongest.
				expect(s.up).toBe(k === 0);
				expect(s.level).toBeCloseTo(0.3 * [1, 0.74, 0.74][pass], 6);
				expect(s.f).toBeGreaterThanOrEqual(4300 * 0.92);
				expect(s.f).toBeLessThanOrEqual(4300 * 1.08);
				// The pencil of the chooser page (sketch-sound.html), as the owner heard it.
				expect(s).toMatchObject({ q: 1.1, slide: 0.28, hp: 1500, grain: 0.55, tooth: 4 });
				expect(Math.abs(s.length / 0.052 - 1)).toBeLessThanOrEqual(0.12 + 1e-9);
			});
			expect(end(strokes)).toBeLessThan(SHADE_MS / 1000);
		}
		expect(hatchStrokes(() => 0)[0].at).toBe(0);
	});

	it('E1 eraser: 4 low strokes from the tap, all over before the lines are erased (ERASE_MS)', () => {
		for (const random of sources) {
			const strokes = eraseStrokes(random);
			expect(strokes.map((s) => s.at)).toEqual([0, 0.062, 0.124, 0.186].map((at) => expect.closeTo(at, 9)));
			expect(strokes.map((s) => s.up)).toEqual([true, false, true, false]);
			expect(strokes.map((s) => s.level)).toEqual([0.34, 0.34, 0.34, 0.34 * 0.7].map((l) => expect.closeTo(l, 9)));
			for (const s of strokes) {
				expect(Math.abs(s.f / 850 - 1)).toBeLessThanOrEqual(0.1);
				expect(s).toMatchObject({ q: 0.8, slide: 0.15, hp: 180, grain: 0.3, tooth: 11 });
				expect(Math.abs(s.length / 0.05 - 1)).toBeLessThanOrEqual(0.1 + 1e-9);
			}
			expect(end(strokes)).toBeLessThan(ERASE_MS / 1000);
		}
	});
});

describe('revealAt', () => {
	it('gives the globe time to turn to each pick before its seal stamps (owner decision, 2026-11-28)', () => {
		// The globe starts to turn TURN_MS before each step. The old reveal had 250 ms before the first step and 300 ms for each step.
		expect(revealAt(0) - TURN_MS).toBeGreaterThanOrEqual(250);
		expect(REVEAL_STEP - TURN_MS).toBeGreaterThanOrEqual(300);
		// Approximately 0.8 s for each step.
		expect(REVEAL_STEP).toBeGreaterThanOrEqual(700);
		expect(REVEAL_STEP).toBeLessThanOrEqual(900);
	});
});

describe('revealCues', () => {
	it('gives a cue for each pick in order, at the time its pin changes on the map', () => {
		expect(revealCues({ picks: picks(true, false, true), multiplier: 1 })).toEqual([
			{ cue: 'right', at: revealAt(0), step: 0 },
			{ cue: 'wrong', at: revealAt(1), step: 1 },
			{ cue: 'right', at: revealAt(2), step: 2 }
		]);
		expect(revealAt(2)).toBe(REVEAL_LEAD + 2 * REVEAL_STEP);
	});

	it('adds the bonus cue when the score stops, only for a ×2 or ×3', () => {
		expect(revealCues({ picks: picks(true, true, true), multiplier: 2 }).at(-1)).toEqual({
			cue: 'bonus',
			at: revealAt(3) + SCORE_MS,
			step: 3
		});
		expect(revealCues({ picks: picks(true, true, true, false), multiplier: 0 }).map((c) => c.cue)).toEqual([
			'right',
			'right',
			'right',
			'wrong'
		]);
	});
});

/** A stand-in for the browser audio: it counts the audio it makes and each resume, and keeps the start time of each sample. */
class FakeAudio {
	static made = 0;
	state = 'suspended';
	resumes = 0;
	sampleRate = 44100;
	currentTime = 0;
	destination = {};
	starts: number[] = [];
	constructor() {
		FakeAudio.made++;
	}
	resume() {
		this.resumes++;
		this.state = 'running';
		return Promise.resolve();
	}
	createBuffer(_channels: number, length: number) {
		return { getChannelData: () => new Float32Array(length) };
	}
	createBufferSource() {
		return { buffer: null, connect: (to: unknown) => to, start: (at: number) => this.starts.push(at), stop: () => undefined };
	}
	createBiquadFilter() {
		return { type: '', Q: param(), frequency: param(), connect: (to: unknown) => to };
	}
	createGain() {
		return { gain: param(), connect: (to: unknown) => to };
	}
}
const param = () => ({ value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined });

describe('audio (iOS: Safari, and Chrome on an iPhone, which is WebKit in a WKWebView)', () => {
	let page: EventTarget;
	const load = async () => {
		vi.resetModules();
		return import('./sound');
	};
	beforeEach(() => {
		FakeAudio.made = 0;
		page = new EventTarget();
		vi.stubGlobal('window', page);
		vi.stubGlobal('AudioContext', FakeAudio);
		// As in a WKWebView where the browser does not report the tap.
		vi.stubGlobal('navigator', { userActivation: { hasBeenActive: false, isActive: false } });
	});
	afterEach(() => vi.unstubAllGlobals());

	it('has no audio before the first tap, so cues never wait and play together', async () => {
		vi.stubGlobal('navigator', {});
		const { audio } = await load();
		expect(audio()).toBeNull();
		expect(FakeAudio.made).toBe(0);
	});

	it('makes and starts the audio inside the first tap, also when navigator.userActivation stays false', async () => {
		const { audio } = await load();
		page.dispatchEvent(new Event('touchend'));
		expect(FakeAudio.made).toBe(1);
		const c = audio() as unknown as FakeAudio;
		expect(c).not.toBeNull();
		expect(c.resumes).toBe(1);
		expect(c.state).toBe('running');
	});

	it('starts a held audio again in the next tap (iOS holds it during a call)', async () => {
		const { audio } = await load();
		page.dispatchEvent(new Event('pointerup'));
		const c = audio() as unknown as FakeAudio;
		c.state = 'interrupted';
		page.dispatchEvent(new Event('click'));
		expect(c.state).toBe('running');
		expect(FakeAudio.made).toBe(1);
	});

	it('makes the audio in the tap that turns the sound on', async () => {
		const { audio, setSoundOn } = await load();
		setSoundOn(false);
		page.dispatchEvent(new Event('touchend'));
		expect(audio()).toBeNull();
		expect(FakeAudio.made).toBe(0);
		setSoundOn(true);
		expect(FakeAudio.made).toBe(1);
		expect(audio()).not.toBeNull();
	});

	it('plays the pick and remove sounds at the tap, with no delay (item N)', async () => {
		const { audio, play } = await load();
		page.dispatchEvent(new Event('pointerup'));
		const c = audio() as unknown as FakeAudio;
		c.currentTime = 5;
		c.starts = [];
		play('place');
		expect(c.starts).toHaveLength(6);
		// The 10 ms lead of each cue, and the 6 ms jitter of the first stroke.
		expect(Math.min(...c.starts)).toBeGreaterThanOrEqual(5.01);
		expect(Math.min(...c.starts)).toBeLessThanOrEqual(5.016);
		c.starts = [];
		play('remove');
		expect(c.starts).toHaveLength(4);
		expect(Math.min(...c.starts)).toBeCloseTo(5.01, 9);
	});
});
