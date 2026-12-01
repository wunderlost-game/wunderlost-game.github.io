// The zoom sound "Ticks by speed" (owner picks, 2026-11-29, on the page zoom-fx.html: sound H, click E "Ratchet wrench", 1 click
// for each step, pitch R, variation on). Each time the zoom passes a whole step (×1.6), the ring clicks. A faster zoom gives a
// harder click that is a little higher. The code is copied from the page: the movement follower of frame(), ENGINES.H,
// clickKit and CLICK_KINDS.E. The edge blur that the follower also drove is gone (owner, 2026-11-30: "For the blur, i only
// want the focus blur"). All zoom values here are in steps.
// Item H (owner picks S1, P1 and A0, 2026-12-01, on the page zoom-sound.html): the clicks are at the marks of the ring, the
// round numbers 1, 1.5, 2, 3, 5, 7, 10 … (marksOf), in place of each whole step. Every mark has the same click (A0).
import { passedMarks, type Mark } from './dial';

/** The movement of the zoom: the speed v in steps each second (smoothed), the strength s of the clicks (0 to 1) and the direction (1 = in). */
export type Follower = { z: number | null; v: number; s: number; dir: number };
/** The clicks so far: the last zoom and audio time, and the first time that the next click can start. */
export type Ticker = { z: number | null; t: number; free: number };
/** One click: its audio time, its pitch factor, its loudness and the strength of its strike (edge) and of its ring (body). */
export type Click = { when: number; pitch: number; level: number; edge: number; body: number };

export const follower = (): Follower => ({ z: null, v: 0, s: 0, dir: 1 });
export const ticker = (): Ticker => ({ z: null, t: 0, free: 0 });

/** The strength of the clicks is 1 at this speed, in steps each second. */
const FULL_SPEED = 3.2;
/** The gain of the ratchet click (equal loudness with the other kinds of the page). */
const GAIN = 0.217;
/** Clicks are at least this far apart, in seconds. A click that would start more than LATE seconds late is dropped. */
const GAP = 0.022;
const LATE = 0.15;

const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/**
 * Moves the follower to the zoom `z`, `dt` seconds after the last frame. The strengths come up fast and die away slowly.
 * `slow`: the zoom is this many times as slow (ZOOM_SLOW), so the same hand movement gives the same strengths.
 */
export function follow(f: Follower, z: number, dt: number, slow = 1) {
	dt = Math.min(0.1, dt);
	const v = f.z === null ? 0 : (z - f.z) / Math.max(dt, 1e-3);
	f.v += (v - f.v) * (1 - Math.exp(-dt / 0.06));
	const rise = (now: number, target: number) => now + (target - now) * (1 - Math.exp(-dt / (target > now ? 0.05 : 0.35)));
	f.s = rise(f.s, clamp((Math.abs(f.v) * slow) / FULL_SPEED, 0, 1));
	if (Math.abs(f.v) > 0.05) f.dir = Math.sign(f.v);
	f.z = z;
}

/**
 * The clicks for a move of the zoom to `z` at the audio time `t`: one for each of the `marks` that the zoom passed since the last
 * call. `s` and `dir` come from the follower.
 */
export function dueClicks(k: Ticker, z: number, dir: number, s: number, t: number, marks: Mark[], random = Math.random): Click[] {
	if (k.z === null) {
		[k.z, k.t] = [z, t];
		return [];
	}
	const steps = passedMarks(marks, k.z, z);
	const dt = clamp(t - k.t, 0.001, 0.1);
	[k.z, k.t] = [z, t];
	const base = 2 ** (0.35 * s) * (dir > 0 ? 1.03 : 0.97);
	const span = Math.max(dt, steps.length * GAP);
	const clicks: Click[] = [];
	steps.forEach((_, i) => {
		const when = Math.max(t + (i * span) / steps.length, k.free);
		if (when > t + LATE) return;
		k.free = when + GAP;
		clicks.push({ when, level: GAIN * (0.85 + 0.15 * random()), pitch: base * (1 + (random() - 0.5) * 0.07), edge: 0.5 + s, body: 0.8 + 0.3 * s });
	});
	return clicks;
}

/** The parts of one click (clickKit of the page): a hard strike, a short burst of noise and a ring that dies away. */
function clickKit(ctx: BaseAudioContext, out: AudioNode) {
	const n = Math.floor(ctx.sampleRate * 0.03);
	const buf = ctx.createBuffer(1, n, ctx.sampleRate);
	const d = buf.getChannelData(0);
	for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
	const top = ctx.sampleRate * 0.45;
	const imp = ctx.createBuffer(1, 8, ctx.sampleRate);
	imp.getChannelData(0).set([1, -0.6, 0.3, -0.1]);
	const k = {
		lvl: 1,
		edge: 1,
		body: 1,
		noise(t: number, dur: number, fl: { bp: number; q: number }, vol: number) {
			const src = ctx.createBufferSource();
			const g = ctx.createGain();
			const fi = ctx.createBiquadFilter();
			src.buffer = buf;
			fi.type = 'bandpass';
			fi.frequency.value = Math.min(top, fl.bp);
			fi.Q.value = fl.q;
			g.gain.setValueAtTime(vol * k.lvl * k.edge, t);
			g.gain.setTargetAtTime(0, t, dur / 7);
			src.connect(fi).connect(g).connect(out);
			src.start(t);
			src.stop(t + dur + 0.005);
		},
		mode(t: number, freq: number, decay: number, vol: number) {
			if (freq > top) return;
			const o = ctx.createOscillator();
			const g = ctx.createGain();
			o.frequency.value = freq;
			g.gain.setValueAtTime(vol * k.lvl * k.body, t);
			g.gain.setTargetAtTime(0, t, decay / 3);
			o.connect(g).connect(out);
			o.start(t);
			o.stop(t + decay * 2.5);
		},
		/** A very short hard strike: 4 samples, through a high-pass filter. It makes the click sharp. */
		impulse(t: number, hp: number, vol: number) {
			const src = ctx.createBufferSource();
			const fi = ctx.createBiquadFilter();
			const g = ctx.createGain();
			src.buffer = imp;
			fi.type = 'highpass';
			fi.frequency.value = Math.min(top, hp);
			g.gain.value = vol * k.lvl * k.edge;
			src.connect(fi).connect(g).connect(out);
			src.start(t);
		}
	};
	return k;
}

/** Click E "Ratchet wrench": a double click (the pawl hits a tooth and then sits down) with a small metal rasp. */
const ratchet = (c: ReturnType<typeof clickKit>, t: number, P: number, acc: boolean) => {
	const a = acc ? 1.3 : 1;
	c.impulse(t, 2500, 0.45 * a);
	c.impulse(t + 0.0016, 2500, 0.3 * a);
	c.noise(t, 0.005, { bp: 6000 * P, q: 1.5 }, 0.12 * a);
	c.mode(t, (acc ? 3500 : 4200) * P, 0.012, 0.18 * a);
};

/** Returns a function that plays clicks (dueClicks) on `out`. Each click is on a mark, so each is a strong click. */
export function clickPlayer(ctx: BaseAudioContext, out: AudioNode) {
	// The output of the page: a gain of 0.9 into a limiter, so many fast clicks do not clip.
	const limiter = ctx.createDynamicsCompressor();
	limiter.threshold.value = -10;
	limiter.ratio.value = 8;
	limiter.attack.value = 0.005;
	limiter.release.value = 0.2;
	const master = ctx.createGain();
	master.gain.value = 0.9;
	master.connect(limiter).connect(out);
	const kit = clickKit(ctx, master);
	return (click: Click) => {
		[kit.lvl, kit.edge, kit.body] = [click.level, click.edge, click.body];
		ratchet(kit, click.when, click.pitch, true);
	};
}
