import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REVEAL_LEAD, REVEAL_STEP, SCORE_MS, TURN_MS, pickCue, revealAt, revealCues } from './sound';

const picks = (...results: boolean[]) => results.map((correct, i) => ({ code: `C${i}`, correct }));

describe('pickCue', () => {
	it('gives place for a new pick, remove for a removed pick, and nothing for no change', () => {
		expect(pickCue([], ['FRA'])).toBe('place');
		expect(pickCue(['FRA', 'DEU'], ['DEU'])).toBe('remove');
		// A 5th tap when the 4 slots are full changes nothing.
		expect(pickCue(['FRA', 'DEU', 'ITA', 'ESP'], ['FRA', 'DEU', 'ITA', 'ESP'])).toBeNull();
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

/** A stand-in for the browser audio: it counts the audio it makes and each resume. */
class FakeAudio {
	static made = 0;
	state = 'suspended';
	resumes = 0;
	sampleRate = 44100;
	currentTime = 0;
	destination = {};
	constructor() {
		FakeAudio.made++;
	}
	resume() {
		this.resumes++;
		this.state = 'running';
		return Promise.resolve();
	}
	createBuffer() {
		return {};
	}
	createBufferSource() {
		return { buffer: null, connect: () => undefined, start: () => undefined };
	}
}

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
});
