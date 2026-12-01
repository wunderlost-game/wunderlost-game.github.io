// The lens ring: the zoom ring M "Bauhaus" around the circle of each globe (owner picks M, R1 and H1, 2026-11-30, on the page
// lens-ring.html; before, the ring was a small dial in a corner, owner picks of 2026-11-29 on the page zoom-dial.html).
// The ring turns as the zoom ring of a camera lens: one step of the zoom (×1.6) is 30° of ring, and clockwise zooms in. A fixed
// red triangle at the bottom left points at the zoom. The drawing is copied from the page: geometryOf, STYLES.M and the red mark
// of drawStage. The ring has no values on it: one number on a plate beside the red mark shows the zoom (owner, 2026-11-30:
// "the different numbers are to dmall for an iphone"). LensRing.svelte shows it on each globe.
// Item H (owner, 2026-12-01: "Right now the sound and zoom feel disconnected"; owner picks S1, P1 and A0 on the page
// zoom-sound.html): the ring has marks at round numbers (1, 1.5, 2, 3, 5, 7, 10 …). The caps, the keys and a drag go to the marks,
// the ring clicks at each mark (ticks.ts). The plate counts the zoom with one decimal (owner pick A = P2 of the page, 2026-12-01).
import type { Box, Circle } from './map';

/**
 * The zoom is this many times as slow as before (owner request, 2026-11-29: "maybe twice as slow or 1.5x as slow"; the owner
 * tried 1, 1.5 and 2 in the zoom lab and picked 2; live, 2 was too slow on desktops, so 1.5). A wheel notch zooms less. A step of the ring, a cap or a group tap zooms as much as before, in
 * more time. A pinch stays with the fingers. The lab build changes this value while the map runs, so read it
 * where it is used.
 */
export const ZOOM_SLOW = 1.5;
/** The held frames of one move of the zoom, 12 each second, smaller at the end (quadOut): 4 at the old speed, more when slower. */
export const stopMotion = (slow = ZOOM_SLOW) => {
	const n = Math.round(4 * slow);
	return Array.from({ length: n }, (_, i) => 1 - (1 - (i + 1) / n) ** 2);
};
/** The time of one held frame (stopMotion), in ms. */
export const FRAME_MS = 1000 / 12;
/**
 * The zoom (steps) that the plate shows `ms` after the start of a move of `n` held frames from `from` to `to`. The plate counts on
 * each screen frame, not in the held frames of the map (owner, 2026-12-01: "I want the numbers to change very smoothly, not in
 * large chunks"). The curve (cubicOut) stays near the held frames. It stops one tenth of the factor short of `to`: the held frames
 * run late on their timers, so LensRing shows `to` in the frame where the map gets there, with its click.
 */
export function plateAt(from: number, to: number, ms: number, n: number) {
	const k = n > 1 ? Math.min(1, Math.max(0, ms) / ((n - 1) * FRAME_MS)) : 1;
	const v = from + (to - from) * (1 - (1 - k) ** 3);
	const short = stepOf(STEP ** to - 0.1 * Math.sign(to - from));
	return to > from ? Math.min(v, Math.max(from, short)) : Math.max(v, Math.min(from, short));
}

/** The triangle is at this screen angle (degrees, clockwise from the top). One step is NOTCH degrees of ring. */
export const INDEX = 225;
export const NOTCH = 30;
/** One step makes the globe this many times as large. */
export const STEP = 1.6;
/** A drag turns the ring this many degrees past each end, and then the ring stops hard. */
export const STOP = 8;

/** The text of the zoom factor of a step, with one decimal (owner, 2026-12-01: "I also want decimals above 10"). */
export const factorText = (s: number) => (STEP ** s).toFixed(1);
/** The step of the zoom factor `f`. */
export const stepOf = (f: number) => Math.log(f) / Math.log(STEP);

/** A mark of the ring: its step, its number, a wider mark on the ring (×10, ×100 …), and the end of the ring. */
export type Mark = { at: number; label: string; wide: boolean; end: boolean };
/** The round numbers of the marks (S1), times 1, 10, 100 … */
const ROUND = [1, 1.5, 2, 3, 5, 7];
/** The marks at the round numbers from ×1 up to the step `top`. */
function series(top: number): Mark[] {
	const out: Mark[] = [];
	// Up to ×7 000 000: a ring end that is NaN or Infinity must not stop the page.
	for (let p = 1; p <= 1e6; p *= 10)
		for (const n of ROUND) {
			const at = stepOf(n * p);
			if (!(at <= Math.max(0, top) + 1e-9) && out.length) return out;
			out.push({ at, label: String(n * p), wide: n === 1 && p > 1, end: false });
		}
	return out;
}
/**
 * The marks of a ring that ends at the step `max`, in order: the round numbers up to `max`, and the end of the ring, except when
 * a round number is less than 0.1 step below it. The play map ends at a step that changes with the latitude.
 */
export function marksOf(max: number): Mark[] {
	const marks = series(max);
	if (max - marks[marks.length - 1].at >= 0.1) marks.push({ at: max, label: factorText(max), wide: false, end: true });
	return marks;
}
/**
 * The next mark from the step `from` in the way `dir` (1 = in), also from between two marks. From the last mark, + goes to `max`.
 * A step up to 0.01 off a mark counts as that mark: the ring follows the map only to 0.002 (LensRing sync), so after a fold it
 * could stay a hair below the mark, and + went to that mark with no zoom (bug 2026-11-30).
 */
export function nextMark(from: number, dir: number, max: number) {
	const marks = marksOf(max);
	if (dir > 0) return marks.find((m) => m.at > from + 0.01)?.at ?? max;
	return marks.filter((m) => m.at < from - 0.01).at(-1)?.at ?? 0;
}
/** The marks that a move of the zoom from `from` to `to` passes, in the order of the move. A mark counts when the zoom reaches it. */
export function passedMarks(marks: Mark[], from: number, to: number): Mark[] {
	if (to > from) return marks.filter((m) => m.at > from + 1e-9 && m.at <= to + 1e-9);
	return marks.filter((m) => m.at < from - 1e-9 && m.at >= to - 1e-9).reverse();
}
/** The angle (degrees, clockwise from the top) of the point (x, y) from the middle of the ring, in screen pixels (y down). */
export const angleAt = (x: number, y: number) => (Math.atan2(x, -y) * 180) / Math.PI;
/** The turn (degrees) from the angle `from` to the angle `to`, from −180 to 180: a drag over the top is a small turn. */
export const turnOf = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;
/**
 * The ring after a drag move from the angle `from` to `to`: it follows the finger, so a full circle works, with a hard stop
 * STOP degrees past each end of the steps 0 to `max`. A turn of NOTCH degrees is one step.
 */
export const dragTo = (rot: number, from: number, to: number, max: number) => Math.max(-STOP, Math.min(NOTCH * max + STOP, rot + turnOf(from, to)));
/** The mark (its step) nearest the ring turned `rot` degrees, on a ring that ends at `max`: a drag snaps to it. */
export const markAt = (rot: number, max: number) =>
	marksOf(max).reduce((a, m) => (Math.abs(m.at - rot / NOTCH) < Math.abs(a.at - rot / NOTCH) ? m : a)).at;

/** A point at the screen angle `deg` and the distance `r` from the middle of the ring. */
const rp = (deg: number, r: number) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)];

/**
 * The ring set of a globe circle of radius r1 (CSS px), with the sizes of the page for a circle of 360 px scaled with the circle
 * (u = diameter / 360). The ring is the band from r0 to r1; the map shows inside r0. The band is at least 12 px, the caps at
 * least 38 px for a finger and the zoom number at least 14 px. The caps are at 126° and 144°, r1 + 21u, or further out and apart
 * when their least size needs it. The plate and the caps are round the middle of the circle.
 * `hit`: a pointer down from hit[0] to hit[1] turns the ring (R1).
 */
export function lensRing(r1: number) {
	const u = r1 / 180;
	const band = Math.max(12, 13 * u);
	const font = Math.max(14, 16 * u);
	const [w, h] = [3.25 * font, 1.625 * font];
	// On a small globe the number is larger than 16u: the plate moves out, so its nearest corner stays 2u clear of the ring.
	const k = (Math.abs(Math.sin((INDEX * Math.PI) / 180)) * w + Math.abs(Math.cos((INDEX * Math.PI) / 180)) * h) / 2;
	const clear = k + Math.sqrt(k * k - (w * w + h * h) / 4 + (r1 + 2 * u) ** 2);
	const [px, py] = rp(INDEX, Math.max(r1 + 31 * u, clear));
	const capR = Math.max(19, 15 * u);
	// On a small globe the caps are larger than 30u (38 px for a finger): they move out to stay 2u clear of the ring. Each cap
	// has a touch area of 44 px or more (item J), so the caps move apart round 135° until these areas are 2u clear of each other.
	const at = r1 + Math.max(21 * u, capR + 2 * u);
	const apart = Math.max(9, (Math.asin(Math.min(1, (Math.max(capR, 22) + u) / at)) * 180) / Math.PI);
	const caps = [135 - apart, 135 + apart].map((deg) => {
		const [x, y] = rp(deg, at);
		return { x, y, r: capR };
	});
	// The map circle is 1 px or more, also in the first layout, before the sizes come (a tiny circle gave a NaN zoom).
	return { u, band, r0: Math.max(1, r1 - band), font, plate: { x: px, y: py, w, h }, caps, hit: [r1 - band - 6, r1 + 14] };
}

/** The radius r1 of the ring around a map circle of radius r0: the inverse of r0 of lensRing. */
export const ringOf = (r0: number) => Math.max(r0 + 12, (180 * r0) / 167);

/** The parts of the ring set outside its circle (radius r1, round (0, 0)), for the fit: the caps as circles, the plate as a box. */
export function outside(r1: number): { round: Circle[]; boxes: Box[] } {
	const { caps, plate } = lensRing(r1);
	return { round: caps, boxes: [{ x: plate.x - plate.w / 2, y: plate.y - plate.h / 2, w: plate.w, h: plate.h }] };
}

export type DialColours = { ink: string; paper: string; sea: string; wax: string };

const f = (n: number) => Math.round(n * 100) / 100;
const mix = (a: string, b: string, t: number) => {
	const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
	const [x, y] = [p(a), p(b)];
	return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
/** A circle round (x, y) as a path, to cut a band out of a disc with fill-rule evenodd. */
const loop = (r: number, x = 0, y = 0) => `M${f(x + r)},${f(y)}A${f(r)},${f(r)} 0 1,0 ${f(x - r)},${f(y)}A${f(r)},${f(r)} 0 1,0 ${f(x + r)},${f(y)}Z`;
const circle = (r: number, stroke: string, w: number) => `<circle r="${f(r)}" fill="none" stroke="${stroke}" stroke-width="${f(w)}"/>`;
/** Lines across the ring at the angles `degs`, from the distance `a` to the distance `b(i)` of each line. */
const spokes = (degs: number[], a: number, b: (i: number) => number) =>
	degs
		.map((deg, i) => {
			const [[x0, y0], [x1, y1]] = [rp(deg, a), rp(deg, b(i))];
			return `M${f(x0)},${f(y0)}L${f(x1)},${f(y1)}`;
		})
		.join('');

/**
 * The SVG of the ring of a circle of radius r1, turned `rot` degrees, round (0, 0). The grooves and the marks are drawn at
 * 0° in a group of class "turn" with a rotate transform. To turn the ring, change only this transform (LensRing): a new drawing
 * on each frame of a zoom cost 3 to 4 ms on a slow phone.
 */
export function ringSvg(r1: number, rot: number, C: DialColours): string {
	const { u, band: B, r0 } = lensRing(r1);
	const grooves = spokes(
		Array.from({ length: 160 }, (_, i) => (i * 360) / 160),
		r0 + 0.5,
		() => r0 + 0.42 * B
	);
	// A long mark at each round number up to ×200 (338°) and a short mark half way between, in steps. ×1 is at the red mark at
	// 0° of turn. The marks go past the end of the ring: the end of the play map changes while the player pans, and a new
	// drawing costs 3 to 4 ms on a slow phone. The widths are of the page (seriesMarks). The page drew the short marks longer than
	// the long marks; here the long marks are longer, as on the dial before.
	const round = series(stepOf(200));
	const deg = (at: number) => INDEX - NOTCH * at;
	const long = (wide: boolean) => spokes(round.filter((m) => m.wide === wide).map((m) => deg(m.at)), r0 + 0.55 * B, () => r0 + 0.75 * B);
	const short = spokes(round.slice(1).map((m, i) => deg((round[i].at + m.at) / 2)), r0 + 0.55 * B, () => r0 + 0.65 * B);
	const w = Math.max(0.7, u);
	const ink = mix(C.ink, C.paper, 0.3);
	const marks = [[long(false), w], [long(true), 1.8 * w], [short, 0.7 * w]] as const;
	const da = ((5.5 * u) / (r1 + 10 * u)) * (180 / Math.PI);
	const [t, a, b] = [rp(INDEX, r1 + u), rp(INDEX - da, r1 + 10 * u), rp(INDEX + da, r1 + 10 * u)];
	return (
		// The shadow of the ring on the page: the disc moved (1u, 1.6u), but not on the map inside r0.
		`<path d="${loop(r1, u, 1.6 * u)}${loop(r0)}" fill="${C.ink}" fill-opacity=".18" fill-rule="evenodd"/>` +
		// The band that turns, and the fixed collar from r1 − 3u to r1.
		`<path d="${loop(r1)}${loop(r0)}" fill="${mix(C.paper, C.sea, 0.12)}" fill-rule="evenodd"/>` +
		`<path d="${loop(r1)}${loop(r1 - 3 * u)}" fill="${mix(C.paper, C.sea, 0.45)}" fill-rule="evenodd"/>` +
		`<g class="turn" transform="rotate(${f(rot)})">` +
		`<path d="${grooves}" stroke="${mix(C.paper, C.ink, 0.2)}" stroke-width="${f(Math.max(0.4, 0.55 * u))}"/>` +
		marks.map(([d, width]) => `<path d="${d}" stroke="${ink}" stroke-width="${f(width)}" stroke-linecap="round"/>`).join('') +
		`</g>` +
		circle(r0 + 0.47 * B, mix(C.ink, C.paper, 0.6), 0.5) +
		circle(r1, mix(C.ink, C.paper, 0.45), 0.8 * u + 0.2) +
		circle(r1 - 3 * u, mix(C.ink, C.paper, 0.55), 0.5) +
		circle(r0, mix(C.ink, C.paper, 0.4), 0.7) +
		// The red mark stays still, outside the ring at the bottom left, and points in.
		`<path d="M${f(t[0])},${f(t[1])}L${f(a[0])},${f(a[1])}L${f(b[0])},${f(b[1])}Z" fill="${C.wax}"/>`
	);
}
