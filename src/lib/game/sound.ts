import type { Reveal } from '../api/types';

/** The sound effects. The browser makes each one, so the game has no sound files. */
export type Cue = 'place' | 'remove' | 'lock' | 'right' | 'wrong' | 'bonus';

/** Seconds from a new pick to the moment its seal is down on the map (the press animation in WorldMap). */
export const PIN_HIT = 0.14;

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

/** Plays a cue after `delay` seconds. `step` makes each right pick of a reveal a little higher. */
export function play(cue: Cue, step = 0, delay = 0) {
	const c = audio();
	// The audio clock plays a delayed cue, so the tap still starts the audio.
	if (c) VOICES[cue](c, c.currentTime + 0.01 + delay, step);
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

/** Semitones of a pentatonic scale: the right picks of a reveal go up it. */
const SCALE = [0, 2, 4, 7, 9];

const VOICES: Record<Cue, (c: AudioContext, at: number, step: number) => void> = {
	// A pin goes into the map: a short wooden knock.
	place: (c, at) => {
		note(c, at, 'sine', 320, 140, 0.09, 0.45);
		hit(c, at, 0.03, 0.2, 2500);
	},
	// A pin comes out: the knock goes up, and it is softer.
	remove: (c, at) => note(c, at, 'sine', 170, 340, 0.08, 0.25),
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
