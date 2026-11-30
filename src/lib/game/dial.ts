// The zoom ring M "Bauhaus" with large numbers and the + and − caps (owner picks, 2026-11-29, on the page zoom-dial.html).
// The ring turns as a camera zoom ring: one step of the zoom (×1.6) is 30° of ring, and clockwise zooms in. A fixed red
// triangle at the bottom left points at the zoom. The drawing is copied from the page: rp, circle, ringLabels (large
// numbers), ringTicks, radial, indexMark, ringDefs (only the dish), shadow, pairCaps and RINGS.M.

/**
 * The zoom is this many times as slow as before (owner request, 2026-11-29: "maybe twice as slow or 1.5x as slow"; the owner
 * tried 1, 1.5 and 2 in the zoom lab and picked 2; live, 2 was too slow on desktops, so 1.5). A wheel notch zooms less. A step of the ring, a cap or a group tap zooms as much as before, in
 * more time. A pinch stays with the fingers. The lab build changes this value while the map runs, so read it
 * where it is used.
 */
export const ZOOM_SLOW = 1.5;
/** The next notch from the step `from` in the way `dir` (1 = in): never more than one step, also from between two notches. */
export const nextNotch = (from: number, dir: number) => (dir > 0 ? Math.floor(from + 1e-6) + 1 : Math.ceil(from - 1e-6) - 1);
/** The held frames of one move of the zoom, 12 each second, smaller at the end (quadOut): 4 at the old speed, more when slower. */
export const stopMotion = (slow = ZOOM_SLOW) => {
	const n = Math.round(4 * slow);
	return Array.from({ length: n }, (_, i) => 1 - (1 - (i + 1) / n) ** 2);
};

/** The ring is RW × RH units (1 unit is 1 CSS pixel), with its middle at (RX, RY). The caps go in a column of 26 units at the right. */
export const RX = 42;
export const RY = 42;
export const RW = 84;
export const RH = 84;
export const DIAL_W = RW + 26;
/** The dial with the tap areas of its caps (each 44 × 44, ZoomDial.svelte), from the top left of the dial. */
export const DIAL_BOX = { x: 0, y: -2, w: 119, h: 88 };
/** The outer radius of the ring, and the + and − caps (circles in the column at the right), from the top left of the dial. */
export const RING_R = 37.2;
export const CAPS = [
	{ x: RW + 13, y: 22, r: 9 },
	{ x: RW + 13, y: 62, r: 9 }
] as const;
/** The triangle is at this screen angle (degrees, clockwise from the top). One step is NOTCH degrees of ring. */
export const INDEX = 225;
export const NOTCH = 30;
/** One step makes the globe this many times as large. */
export const STEP = 1.6;
/** The values on the ring: fewer, larger and upright, so they read at the real size. */
const BIG_LABELS = [1, 4, 16, 64];
/** The ticks go to this step: the deepest zoom of the page (approximately ×110). */
const MAX_TICK = 10;

/** The step of a zoom factor. */
export const stepOf = (v: number) => Math.log(v) / Math.log(STEP);
/** The text of the zoom factor of a step: one decimal below 10. */
export const factorText = (s: number) => {
	const v = STEP ** s;
	return v < 10 ? (Math.round(v * 10) / 10).toString() : Math.round(v).toString();
};
/** The screen angle of the value `v` when the ring has turned `rot` degrees. */
export const valueAngle = (v: number, rot: number) => INDEX + rot - NOTCH * stepOf(v);

/**
 * The step at the screen angle `deg` (a tap on the ring) when the ring has turned `rot` degrees, or null when the tap is
 * outside the values (more than half a step before the first or after `max`).
 */
export function tapStep(rot: number, deg: number, max: number): number | null {
	const raw = (((INDEX + rot - deg) % 360) + 360) % 360;
	const s = raw > 330 ? raw - 360 : raw;
	return s >= -15 && s <= NOTCH * max + 15 ? s / NOTCH : null;
}

export type DialColours = { ink: string; paper: string; sea: string; wax: string };

const f = (n: number) => Math.round(n * 100) / 100;
const mix = (a: string, b: string, t: number) => {
	const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
	const [x, y] = [p(a), p(b)];
	return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const rp = (deg: number, r: number) => [RX + r * Math.sin((deg * Math.PI) / 180), RY - r * Math.cos((deg * Math.PI) / 180)];
const circle = (r: number, attrs: string) => `<circle cx="${RX}" cy="${RY}" r="${r}" ${attrs}/>`;

/**
 * The SVG of the ring turned `rot` degrees, with the caps (`pressed`: the cap that is down now). `id` keeps the gradient of
 * each ring apart on the page. The parts that turn are drawn at 0° in groups of class "turn" with a rotate transform, and each
 * value (class "up") turns back, so it stays upright. To turn the ring, change only these transforms (ZoomDial): a new
 * drawing on each frame of a zoom cost 3 to 4 ms on a slow phone.
 */
export function ringSvg(id: number | string, rot: number, pressed: 'in' | 'out' | null, C: DialColours): string {
	/** The values on the ring, upright. */
	const ringLabels = (
		r: number,
		{ size = 4.4, fill = C.ink, family = 'IM Fell English SC, Georgia, serif', weight = 400, first = fill }: { size?: number; fill?: string; family?: string; weight?: number; first?: string } = {}
	) =>
		BIG_LABELS.map((v) => {
			const [x, y] = rp(valueAngle(v, 0), r);
			return `<text class="up" x="${f(x)}" y="${f(y)}" transform="rotate(${f(-rot)} ${f(x)} ${f(y)})" text-anchor="middle" dominant-baseline="central" font-family="${family}" font-weight="${weight}" font-size="${f(size * 1.6)}" fill="${v === 1 ? first : fill}">${v}</text>`;
		}).join('');
	/** A mark for each step on the ring, and a short one for each half step. */
	const ringTicks = (r1: number, r2: number, stroke: string, w = 0.45) => {
		let d = '';
		for (let s = 0; s <= MAX_TICK * 2; s++) {
			const deg = INDEX - (NOTCH * s) / 2;
			const [x0, y0] = rp(deg, r1);
			const [x1, y1] = rp(deg, s % 2 ? r1 + (r2 - r1) * 0.5 : r2);
			d += `M${f(x0)},${f(y0)}L${f(x1)},${f(y1)}`;
		}
		return `<path d="${d}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"/>`;
	};
	/** Lines across a band, all the way round: the grooves. */
	const radial = (n: number, r1: number, r2: number, stroke: string, w: number, skew = 0) => {
		let d = '';
		for (let i = 0; i < n; i++) {
			const a = (i * 360) / n;
			const [x0, y0] = rp(a, r1);
			const [x1, y1] = rp(a + skew, r2);
			d += `M${f(x0)},${f(y0)}L${f(x1)},${f(y1)}`;
		}
		return `<path d="${d}" stroke="${stroke}" stroke-width="${w}"/>`;
	};
	/** The fixed triangle at the bottom left, with its tip at rTip. */
	const indexMark = (fill: string, rTip: number, rBase: number, half: number, stroke = 'none') => {
		const da = (half / rBase) * 57.3;
		const [t, a, b] = [rp(INDEX, rTip), rp(INDEX - da, rBase), rp(INDEX + da, rBase)];
		return `<path d="M${f(t[0])},${f(t[1])}L${f(a[0])},${f(a[1])}L${f(b[0])},${f(b[1])}Z" fill="${fill}" stroke="${stroke}" stroke-width=".35" stroke-linejoin="round"/>`;
	};
	const ringDefs = `<defs><radialGradient id="dish-${id}" cx="62%" cy="66%" r="70%"><stop offset="0" stop-color="${C.paper}"/><stop offset="1" stop-color="${mix(C.paper, C.sea, 0.5)}"/></radialGradient></defs>`;
	const shadow = (r: number) => `<circle cx="${RX + 0.9}" cy="${RY + 1.3}" r="${r}" fill="${C.ink}" opacity=".16"/>`;
	/** The + and − caps beside the ring. */
	const pairCaps = CAPS.map(({ x, y: cy, r }, i) => {
		const [sign, key] = i ? ['−', 'out'] : ['+', 'in'];
		const dy = pressed === key ? 0.8 : 0;
		return `<circle cx="${x + 0.7}" cy="${cy + 1.1}" r="${r}" fill="${C.ink}" opacity=".16"/><circle cx="${x}" cy="${cy + dy}" r="${r}" fill="${C.paper}" stroke="${C.ink}" stroke-width=".6"/><path d="M${x - 3},${cy + dy}H${x + 3}${sign === '+' ? `M${x},${cy + dy - 3}V${cy + dy + 3}` : ''}" stroke="${C.ink}" stroke-width="1.2" stroke-linecap="round"/>`;
	}).join('');
	const turn = (parts: string) => `<g class="turn" transform="rotate(${f(rot)} ${RX} ${RY})">${parts}</g>`;
	// RINGS.M "Bauhaus": a white ring with fine grooves, a pale dish, a light grey fixed collar and one red triangle.
	return (
		ringDefs +
		shadow(RING_R) +
		circle(RING_R, `fill="${mix(C.paper, C.sea, 0.45)}" stroke="${mix(C.ink, C.paper, 0.5)}" stroke-width=".5"`) +
		circle(34, `fill="${C.paper}" stroke="${mix(C.ink, C.paper, 0.55)}" stroke-width=".4"`) +
		turn(
			ringTicks(29, 30.1, mix(C.ink, C.paper, 0.3), 0.35) +
				ringLabels(31.8, { size: 4, fill: C.ink, family: 'Alegreya Sans, system-ui, sans-serif', weight: 500 })
		) +
		circle(28.6, `fill="${mix(C.paper, C.sea, 0.15)}" stroke="${mix(C.ink, C.paper, 0.6)}" stroke-width=".3"`) +
		turn(radial(120, 21.3, 28.3, mix(C.paper, C.ink, 0.17), 0.3)) +
		circle(21, `fill="url(#dish-${id})" stroke="${mix(C.ink, C.paper, 0.6)}" stroke-width=".3"`) +
		indexMark(C.wax, 34.5, 37.1, 2.1) +
		pairCaps
	);
}
