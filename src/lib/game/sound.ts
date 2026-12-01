import type { Reveal } from '../api/types';

/** The sound effects. The browser makes each one, so the game has no sound files. */
export type Cue = 'place' | 'remove' | 'lock' | 'right' | 'wrong' | 'bonus';

/** The globe turns to each pick for this time (ms) before its seal stamps (owner decision, 2026-11-28). */
export const TURN_MS = 500;

/** The reveal: after REVEAL_LEAD ms, one pick changes each REVEAL_STEP ms. Then the score counts up for SCORE_MS. */
export const REVEAL_LEAD = 250 + TURN_MS;
export const REVEAL_STEP = 300 + TURN_MS;
export const SCORE_MS = 700;

/** The time in ms when step `step` of the reveal starts. Steps 0 to n−1 are the picks, step n is the missed answers and the score. */
export const revealAt = (step: number) => REVEAL_LEAD + step * REVEAL_STEP;

/** The cue for a change of the picks, or null when nothing changed. */
export function pickCue(before: readonly string[], after: readonly string[]): Cue | null {
	if (after.length > before.length) return 'place';
	return after.length < before.length ? 'remove' : null;
}

/** The cues of the reveal, in time order. They match the times of the pins and the score on the screen. */
export function revealCues(reveal: Pick<Reveal, 'picks' | 'multiplier'>): { cue: Cue; at: number; step: number }[] {
	const cues = reveal.picks.map((p, step) => ({ cue: (p.correct ? 'right' : 'wrong') as Cue, at: revealAt(step), step }));
	const n = reveal.picks.length;
	if (reveal.multiplier > 1) cues.push({ cue: 'bonus', at: revealAt(n) + SCORE_MS, step: n });
	return cues;
}

/**
 * One stroke of a pencil or an eraser on paper (item N): noise in a band round `f` Hz that slides up or down by `slide` of it
 * in `length` seconds, from `at` seconds after the tap. `tooth` (ms) and `grain` are the paper under it.
 */
export type Stroke = { at: number; length: number; f: number; q: number; slide: number; hp: number; grain: number; tooth: number; up: boolean; level: number };

// The values of the chooser page that the owner heard (sketch-sound.html, owner picks P1 and E1, 2026-12-01).
// The three passes of the hatch: 0.14 s each, the first one the strongest (charcoal.ts PASSES: 0.95, 0.7, 0.7).
const PASS_S = 0.14;
const PASS_LEVEL = [1, 0.74, 0.74];
const PENCIL = { f: 4300, q: 1.1, slide: 0.28, hp: 1500, grain: 0.55, tooth: 4 };
const ERASER = { q: 0.8, slide: 0.15, hp: 180, grain: 0.3, tooth: 11 };
/** `value` made larger or smaller by at most `part` of it, at random. */
const jit = (value: number, part: number, random: () => number) => value * (1 - part + random() * 2 * part);

/** The pick sound (P1, pencil hatch): three quick passes of a pencil, two strokes each, in time with the three passes of lines. */
export function hatchStrokes(random: () => number = Math.random): Stroke[] {
	return PASS_LEVEL.flatMap((level, pass) =>
		[0, 1].map((k) => {
			const at = pass * PASS_S + k * 0.066 + random() * 0.006;
			const length = jit(0.052, 0.12, random);
			return { ...PENCIL, at, length, f: jit(PENCIL.f, 0.08, random), up: k === 0, level: 0.3 * level };
		})
	);
}

/** The remove sound (E1, eraser): four short rubs of an eraser while the lines erase. */
export function eraseStrokes(random: () => number = Math.random): Stroke[] {
	return [0, 1, 2, 3].map((k) => {
		const length = jit(0.05, 0.1, random);
		return { ...ERASER, at: k * 0.062, length, f: jit(850, 0.1, random), up: k % 2 === 0, level: 0.34 * (k === 3 ? 0.7 : 1) };
	});
}

/** The localStorage key that keeps the sound on or off in this browser. */
const SOUND_KEY = 'wunderlost-sound';
let off: boolean | undefined;
let context: AudioContext | undefined;

/** True when the sound is on. It is on until the player turns it off. */
export function soundOn(): boolean {
	if (off === undefined) {
		try {
			off = localStorage.getItem(SOUND_KEY) === 'off';
		} catch {
			off = false;
		}
	}
	return !off;
}

export function setSoundOn(on: boolean) {
	off = !on;
	try {
		localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
	} catch {
		// The choice stays for this visit only.
	}
	// The sound button is a tap, so the audio can start in it.
	if (on) unlock();
}

/**
 * Makes or starts the audio. Call it only inside a tap or a key press: iOS plays Web Audio only from audio that a tap made or
 * started. In Chrome on an iPhone (WebKit in a WKWebView), audio made outside a tap can fail to start later, and
 * navigator.userActivation can stay false (owner bug, 2026-11-29: no sound in Chrome on an iPhone).
 */
function unlock() {
	if (typeof AudioContext === 'undefined' || !soundOn()) return;
	try {
		context ??= new AudioContext();
	} catch {
		return;
	}
	// iOS holds the audio during a call, or when the page was in the background: the next tap starts it again.
	if (context.state === 'running') return;
	void context.resume();
	// A silent sample in the tap also opens the audio on older iOS.
	const silence = context.createBufferSource();
	silence.buffer = context.createBuffer(1, 1, context.sampleRate);
	silence.connect(context.destination);
	silence.start(0);
}

// The events that let a browser start audio. The capture phase sees each tap first, before the game code plays a cue for it.
if (typeof window !== 'undefined')
	for (const type of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(type, unlock, { capture: true, passive: true });

/** The audio of the game, or null when the sound is off or before the first tap. */
export function audio(): AudioContext | null {
	// A cue before the first tap is dropped, so cues never wait and play together.
	if (!context || !soundOn()) return null;
	if (context.state !== 'running') void context.resume();
	return context;
}

/** Plays a cue now. `step` makes each right pick of a reveal a little higher. */
export function play(cue: Cue, step = 0) {
	const c = audio();
	if (c) VOICES[cue](c, c.currentTime + 0.01, step);
}

/** One note that slides from `from` Hz to `to` Hz and fades out in `length` seconds. */
function note(c: AudioContext, at: number, type: OscillatorType, from: number, to: number, length: number, volume: number, lowpass = 0) {
	const wave = c.createOscillator();
	const gain = c.createGain();
	wave.type = type;
	wave.frequency.setValueAtTime(from, at);
	wave.frequency.exponentialRampToValueAtTime(to, at + length);
	gain.gain.setValueAtTime(0.0001, at);
	gain.gain.exponentialRampToValueAtTime(volume, at + 0.006);
	gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
	let out: AudioNode = wave;
	if (lowpass) {
		const filter = c.createBiquadFilter();
		filter.frequency.value = lowpass;
		out = wave.connect(filter);
	}
	out.connect(gain).connect(c.destination);
	wave.start(at);
	wave.stop(at + length + 0.02);
}

/** A short burst of noise that falls away: the hit of a stamp. */
function hit(c: AudioContext, at: number, length: number, volume: number, lowpass: number) {
	const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * length), c.sampleRate);
	const data = buffer.getChannelData(0);
	for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
	const source = c.createBufferSource();
	const filter = c.createBiquadFilter();
	const gain = c.createGain();
	source.buffer = buffer;
	filter.frequency.value = lowpass;
	gain.gain.value = volume;
	source.connect(filter).connect(gain).connect(c.destination);
	source.start(at);
}

/** Two seconds of white noise for each audio, made once: each stroke reads it from a point at random. */
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(c: BaseAudioContext) {
	let buffer = noises.get(c);
	if (!buffer) {
		buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
		const data = buffer.getChannelData(0);
		for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
		noises.set(c, buffer);
	}
	return buffer;
}

/** One stroke (sketch-sound.html): band-passed noise that slides with the speed of the hand, with the tooth of the paper in it. */
function stroke(c: BaseAudioContext, at: number, s: Stroke) {
	const source = c.createBufferSource();
	source.buffer = noise(c);
	const band = c.createBiquadFilter();
	band.type = 'bandpass';
	band.Q.value = s.q;
	const [low, high] = [s.f * (1 - s.slide / 2), s.f * (1 + s.slide / 2)];
	band.frequency.setValueAtTime(s.up ? low : high, at);
	band.frequency.linearRampToValueAtTime(s.up ? high : low, at + s.length);
	const highpass = c.createBiquadFilter();
	highpass.type = 'highpass';
	highpass.frequency.value = s.hp;
	const tooth = c.createGain();
	const step = s.tooth / 1000;
	for (let t = 0; t < s.length; t += step * (0.6 + Math.random() * 0.8)) tooth.gain.setValueAtTime(1 - s.grain * Math.random(), at + t);
	const envelope = c.createGain();
	envelope.gain.setValueAtTime(0.0001, at);
	envelope.gain.exponentialRampToValueAtTime(s.level, at + Math.min(0.012, s.length * 0.3));
	envelope.gain.setValueAtTime(s.level, at + s.length * 0.6);
	envelope.gain.exponentialRampToValueAtTime(0.0001, at + s.length);
	source.connect(band).connect(highpass).connect(tooth).connect(envelope).connect(c.destination);
	source.start(at, Math.random() * 1.6);
	source.stop(at + s.length + 0.03);
}

/** Semitones of a pentatonic scale: the right picks of a reveal go up it. */
const SCALE = [0, 2, 4, 7, 9];

const VOICES: Record<Cue, (c: AudioContext, at: number, step: number) => void> = {
	// A pick: a pencil hatches the country, in time with the three passes of lines (item N, P1).
	place: (c, at) => {
		for (const s of hatchStrokes()) stroke(c, at + s.at, s);
	},
	// A pick comes out: an eraser rubs while the lines erase (item N, E1).
	remove: (c, at) => {
		for (const s of eraseStrokes()) stroke(c, at + s.at, s);
	},
	// Lock in: a heavy stamp.
	lock: (c, at) => {
		note(c, at, 'sine', 120, 45, 0.35, 0.6);
		hit(c, at, 0.12, 0.5, 900);
	},
	// A right pick: a small bell.
	right: (c, at, step) => {
		const f = 659.25 * 2 ** (SCALE[step % SCALE.length] / 12);
		note(c, at, 'triangle', f, f, 0.6, 0.22);
		note(c, at, 'sine', f * 2.76, f * 2.76, 0.25, 0.05);
	},
	// A wrong pick: a dull, low buzz.
	wrong: (c, at) => note(c, at, 'sawtooth', 98, 70, 0.32, 0.2, 500),
	// ×2 or ×3: three bells that go up.
	bonus: (c, at) => [784, 988, 1319].forEach((f, i) => note(c, at + i * 0.09, 'triangle', f, f, 0.5, 0.16))
};
