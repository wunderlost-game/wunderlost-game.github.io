// The old-map art of the sea (owner picks, 2026-11-29, on the chooser page sea-art.html): wave crests, sea creatures, ships,
// and compass roses with rhumb lines. scripts/map/sea.js puts the crests on the globe (static/map/sea.json). WorldMap.svelte
// draws all of it. The art is copied from the chooser page: each function gives SVG for a piece at (x, y), the middle of the
// water line under it (the middle of a rose). 1 unit is 1 screen pixel. Each creature faces left, and each ship sails to the left.

/** The sea creatures of the chooser page (Bestiary, "more"), in turn: [longitude, latitude]. */
const CREATURE_SPOTS = [[-40, 33], [-18, -34], [-150, 28], [-122, -34], [80, -26], [165, 30], [-132, 2], [102, -42], [28, -46], [-95, -48], [-165, 45], [-28, 52], [60, 0]];
const CREATURES = ['serpent', 'whale', 'kraken', 'fish'];
/**
 * The ships of the chooser page (both kinds, "more"), in turn. The chooser page had the second ship at [-140, -12]: on the
 * game map, the islands of French Polynesia are only 2° from there, so it is at the nearest place with more open sea.
 */
const SHIP_SPOTS = [[-50, 22], [-145, -11], [68, -12], [178, -32], [-30, -18], [172, 12], [92, -32], [-120, 18], [-170, -50]];
const SHIPS = ['galleon', 'caravel'];
/** A compass rose in each big ocean: the Atlantic, the Pacific and the Indian Ocean. */
const ROSE_SPOTS = [[-36, 10], [-148, 12], [76, -32]];

/** The pieces in turn, as on the chooser page: every second piece faces the other way (`-r`: to the right). */
const inTurn = (/** @type {number[][]} */ spots, /** @type {string[]} */ kinds) =>
	spots.map((point, i) => ({ point, art: kinds[i % kinds.length] + (i % 2 ? '-r' : ''), edge: 0.2 }));

/**
 * The roses, the creatures and the ships, in drawing order. Each hides when it is less than `edge` (in radians of the
 * globe) from the edge of the globe, so it does not stick out of the globe (as on the chooser page).
 */
export const SEA_ART = [
	...ROSE_SPOTS.map((point) => ({ point, art: 'rose', edge: 0.15 })),
	...inTurn(CREATURE_SPOTS, CREATURES),
	...inTurn(SHIP_SPOTS, SHIPS)
];

/**
 * The half width and half height of each art around its point, in units. Its image is twice that size.
 * @type {Record<string, [number, number]>}
 */
export const ART_BOX = {
	crest: [5, 2],
	serpent: [26, 13],
	whale: [22, 17],
	kraken: [18, 21],
	fish: [13, 12],
	galleon: [18, 23],
	caravel: [11, 21],
	rose: [14, 14]
};

/** The 16 rhumb lines of each rose (chooser page): great circles 63° long, as points 3° apart. */
const RHUMBS = 16;
const RHUMB_LENGTH = 63;
const RHUMB_STEP = 3;
/** MapLibre shows no point nearer the poles than 85.05°: a line stops there. */
const MAX_LATITUDE = 85;

/** The point at `distance` degrees from `point` in the direction `bearing` (degrees from north), as on the chooser page. */
function destination(/** @type {number[]} */ [lon, lat], /** @type {number} */ bearing, /** @type {number} */ distance) {
	const [φ1, λ1, θ, δ] = [lat, lon, bearing, distance].map((v) => (v * Math.PI) / 180);
	const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
	const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
	return [(((λ2 * 180) / Math.PI + 540) % 360) - 180, (φ2 * 180) / Math.PI];
}

/**
 * The rhumb lines of the roses, each from its rose. A line that crosses the 180° line keeps going past ±180, so that MapLibre
 * draws it the short way.
 * @param {number[][]} roses
 * @returns {number[][][]}
 */
export function rhumbLines(roses) {
	return roses.flatMap((rose) =>
		Array.from({ length: RHUMBS }, (_, i) => {
			const line = [rose];
			for (let d = RHUMB_STEP; d <= RHUMB_LENGTH; d += RHUMB_STEP) {
				const [x, y] = destination(rose, (i * 360) / RHUMBS, d);
				if (Math.abs(y) > MAX_LATITUDE) break;
				const last = line[line.length - 1][0];
				line.push([x + 360 * Math.round((last - x) / 360), y]);
			}
			return line;
		})
	);
}

/**
 * The art of the chooser page in the colours `C` (app.css): the functions `crest`, `ART`, `SHIP` and `rose`, copied.
 * @param {{ ink: string, vellum: string, sea: string, sepia: string, blue: string, wax: string, paper: string, gilt: string }} C
 * @returns {Record<string, (x: number, y: number) => string>}
 */
export function seaArt(C) {
	const mix = (/** @type {string} */ a, /** @type {string} */ b, /** @type {number} */ t) => {
		const p = (/** @type {string} */ h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
		const [x, y] = [p(a), p(b)];
		return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('');
	};
	const SHADE = mix(C.vellum, C.sepia, 0.55);
	const LIGHT = mix(C.vellum, C.sepia, 0.3);
	const WAVE = mix(C.sea, C.ink, 0.5);
	const f = (/** @type {number} */ n) => Math.round(n * 100) / 100;
	/** A line with an ink edge: a wide ink line under a narrower light line. */
	const tube = (/** @type {string} */ d, /** @type {number} */ w, fill = LIGHT) => `<path d="${d}" fill="none" stroke="${C.ink}" stroke-width="${f(w + 1.3)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${fill}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
	/** Short ink strokes of water at the foot of a piece. */
	const splash = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number[]} */ xs) => `<path d="${xs.map((dx) => `M${f(x + dx - 2)},${f(y + 0.6)} q2,-1.6 4,0`).join(' ')}" fill="none" stroke="${C.ink}" stroke-width=".55" stroke-linecap="round"/>`;

	const crest = (/** @type {number} */ x, /** @type {number} */ y) => `<path d="M${f(x - 4)},${f(y)} q2,-2.6 4,0 q2,-2.6 4,0" fill="none" stroke="${WAVE}" stroke-width=".6" stroke-linecap="round"/>`;

	/** @type {Record<string, (x: number, y: number) => string>} */
	const ART = {
		serpent: (x, y) => {
			const body = `M${f(x - 9)},${f(y)} C${f(x - 9.5)},${f(y - 5)} ${f(x - 12)},${f(y - 8.5)} ${f(x - 15.5)},${f(y - 9)}`;
			const humps = `M${f(x - 3)},${f(y)} C${f(x - 3)},${f(y - 7.5)} ${f(x + 5)},${f(y - 7.5)} ${f(x + 5)},${f(y)} M${f(x + 9)},${f(y)} C${f(x + 9)},${f(y - 5.5)} ${f(x + 15)},${f(y - 5.5)} ${f(x + 15)},${f(y)} M${f(x + 18.5)},${f(y)} C${f(x + 19)},${f(y - 3.5)} ${f(x + 22)},${f(y - 5)} ${f(x + 23)},${f(y - 3.2)}`;
			const head = `<path d="M${f(x - 14)},${f(y - 11.2)} L${f(x - 22.5)},${f(y - 10.6)} L${f(x - 17)},${f(y - 9)} L${f(x - 21.5)},${f(y - 7)} L${f(x - 14.5)},${f(y - 7.2)} Z" fill="${LIGHT}" stroke="${C.ink}" stroke-width=".65" stroke-linejoin="round"/><circle cx="${f(x - 16.2)}" cy="${f(y - 10)}" r=".55" fill="${C.ink}"/>`;
			const fins = `<path d="M${f(x + 1)},${f(y - 6.6)} l-1,-1.8 M${f(x + 2.8)},${f(y - 6.2)} l-0.6,-1.8 M${f(x + 12)},${f(y - 4.7)} l-0.8,-1.6 M${f(x - 12.6)},${f(y - 8.8)} l0.4,-2.2" stroke="${C.ink}" stroke-width=".6" stroke-linecap="round"/>`;
			return tube(body, 2.4) + tube(humps, 2.2) + head + fins + splash(x, y, [-9, -3, 5, 9, 15, 19]);
		},
		whale: (x, y) => {
			const d = `M${f(x - 15)},${f(y - 1.5)} C${f(x - 15)},${f(y - 8.5)} ${f(x - 4)},${f(y - 10.5)} ${f(x + 4)},${f(y - 7.5)} C${f(x + 9)},${f(y - 5.5)} ${f(x + 11)},${f(y - 4)} ${f(x + 13)},${f(y - 5.5)} L${f(x + 16.5)},${f(y - 10)} L${f(x + 15.6)},${f(y - 5)} L${f(x + 20)},${f(y - 4.2)} L${f(x + 13.6)},${f(y - 2.6)} C${f(x + 8)},${f(y + 0.3)} ${f(x - 8)},${f(y + 0.6)} ${f(x - 15)},${f(y - 1.5)} Z`;
			const spout = `<path d="M${f(x - 8)},${f(y - 9.6)} q-0.8,-3 -3.2,-4.6 M${f(x - 8)},${f(y - 9.6)} q0.8,-3 3.2,-4.6 M${f(x - 8)},${f(y - 9.6)} v-5.4" fill="none" stroke="${C.blue}" stroke-width=".6" stroke-linecap="round"/><circle cx="${f(x - 12)}" cy="${f(y - 14.8)}" r=".5" fill="${C.blue}"/><circle cx="${f(x - 4)}" cy="${f(y - 14.8)}" r=".5" fill="${C.blue}"/>`;
			const face = `<circle cx="${f(x - 10.5)}" cy="${f(y - 4.6)}" r=".6" fill="${C.ink}"/><path d="M${f(x - 14.8)},${f(y - 2.2)} q4,1.4 7.5,0.2 M${f(x - 6)},${f(y - 1.4)} q5,1 10,-0.6" fill="none" stroke="${C.ink}" stroke-width=".45" stroke-linecap="round"/>`;
			return `<path d="${d}" fill="${LIGHT}" stroke="${C.ink}" stroke-width=".75" stroke-linejoin="round"/>` + face + spout + splash(x, y, [-13, -6, 7, 14]);
		},
		kraken: (x, y) => {
			const arms = [
				`M${f(x - 9)},${f(y)} C${f(x - 10)},${f(y - 5)} ${f(x - 14)},${f(y - 8)} ${f(x - 11.5)},${f(y - 12)} C${f(x - 10)},${f(y - 14.2)} ${f(x - 7)},${f(y - 13)} ${f(x - 8)},${f(y - 11)}`,
				`M${f(x)},${f(y)} C${f(x + 1)},${f(y - 6)} ${f(x - 2.5)},${f(y - 11)} ${f(x + 0.5)},${f(y - 15.5)} C${f(x + 2.5)},${f(y - 18)} ${f(x + 6)},${f(y - 16)} ${f(x + 4)},${f(y - 13.5)}`,
				`M${f(x + 9)},${f(y)} C${f(x + 11)},${f(y - 4)} ${f(x + 14)},${f(y - 7)} ${f(x + 12)},${f(y - 10.5)} C${f(x + 10.5)},${f(y - 12.5)} ${f(x + 7.5)},${f(y - 11.2)} ${f(x + 8.6)},${f(y - 9)}`
			];
			const dots = [[-11.2, -7], [-12.2, -9.6], [-0.6, -8], [-0.8, -11], [11.6, -5.4], [12.6, -8]].map(([dx, dy]) => `<circle cx="${f(x + dx)}" cy="${f(y + dy)}" r=".42" fill="${C.ink}"/>`).join('');
			return arms.map((d, i) => tube(d, i === 1 ? 2.4 : 2)).join('') + dots + splash(x, y, [-9, -4, 0, 5, 9]);
		},
		fish: (x, y) => {
			const body = `M${f(x - 9)},${f(y - 1)} C${f(x - 7)},${f(y - 9)} ${f(x + 3)},${f(y - 10)} ${f(x + 8)},${f(y - 3)}`;
			const tail = `<path d="M${f(x + 8)},${f(y - 3)} l3.4,-1.4 l-1.6,3.4 Z" fill="${LIGHT}" stroke="${C.ink}" stroke-width=".6" stroke-linejoin="round"/>`;
			const fin = `<path d="M${f(x - 1.5)},${f(y - 7.6)} l1.2,-3 l2.2,2.6" fill="${LIGHT}" stroke="${C.ink}" stroke-width=".6" stroke-linejoin="round"/>`;
			const snout = `<path d="M${f(x - 9)},${f(y - 1)} l-2.4,1.2" stroke="${C.ink}" stroke-width=".9" stroke-linecap="round"/><circle cx="${f(x - 6.3)}" cy="${f(y - 4.4)}" r=".5" fill="${C.ink}"/>`;
			return tube(body, 3) + fin + tail + snout + splash(x, y, [-10, -6, 10]);
		}
	};

	/** @type {Record<string, (x: number, y: number) => string>} */
	const SHIP = {
		galleon: (x, y) => {
			const hull = `<path d="M${f(x - 12)},${f(y - 6.5)} L${f(x - 8)},${f(y - 4.2)} L${f(x + 8)},${f(y - 4.2)} L${f(x + 11.5)},${f(y - 7.5)} L${f(x + 10)},${f(y - 0.8)} Q${f(x)},${f(y + 1)} ${f(x - 9)},${f(y - 0.8)} Z" fill="${SHADE}" stroke="${C.ink}" stroke-width=".7" stroke-linejoin="round"/><path d="M${f(x - 9.6)},${f(y - 2.6)} H${f(x + 10.2)}" stroke="${C.ink}" stroke-width=".4"/>`;
			const masts = [[-5, 12.5], [1, 16], [6.5, 11.5]];
			let s = `<path d="M${f(x - 12)},${f(y - 6.5)} L${f(x - 16)},${f(y - 9)}" stroke="${C.ink}" stroke-width=".6" stroke-linecap="round"/>`;
			for (const [dx, h] of masts) {
				const [mx, top] = [x + dx, y - 4.2 - h];
				s += `<path d="M${f(mx)},${f(y - 4.2)} V${f(top - 1.5)}" stroke="${C.ink}" stroke-width=".6"/>`;
				for (const [a, b, w] of [[0.5, 4.6, 3], [5.6, 10, 3.6]]) {
					if (b > h) continue;
					s += `<path d="M${f(mx - w)},${f(top + a)} Q${f(mx)},${f(top + a - 0.6)} ${f(mx + w)},${f(top + a)} L${f(mx + w + 0.4)},${f(top + b)} Q${f(mx)},${f(top + b + 1.4)} ${f(mx - w - 0.4)},${f(top + b)} Z" fill="${C.paper}" stroke="${C.ink}" stroke-width=".55" stroke-linejoin="round"/>`;
				}
				s += `<path d="M${f(mx)},${f(top - 1.5)} l3.4,0.8 l-3.4,0.8 Z" fill="${C.wax}"/>`;
			}
			return s + hull + splash(x, y, [-12, -4, 4, 12]);
		},
		caravel: (x, y) => {
			const hull = `<path d="M${f(x - 8.5)},${f(y - 4.5)} L${f(x + 7.5)},${f(y - 4.5)} L${f(x + 8.5)},${f(y - 6.5)} L${f(x + 7)},${f(y - 0.8)} Q${f(x)},${f(y + 0.8)} ${f(x - 6.5)},${f(y - 0.8)} Z" fill="${SHADE}" stroke="${C.ink}" stroke-width=".7" stroke-linejoin="round"/>`;
			let s = '';
			for (const [dx, h, w] of [[-2.5, 13, 6.5], [4, 9.5, 4.8]]) {
				const [mx, top] = [x + dx, y - 4.5 - h];
				s += `<path d="M${f(mx)},${f(y - 4.5)} V${f(top)}" stroke="${C.ink}" stroke-width=".6"/>`;
				s += `<path d="M${f(mx + 1.6)},${f(top + 0.4)} L${f(mx - w)},${f(y - 6)} Q${f(mx - 1)},${f(y - 6.8)} ${f(mx + 1.4)},${f(y - 5.6)} Q${f(mx + 0.8)},${f(top + h * 0.45)} ${f(mx + 1.6)},${f(top + 0.4)} Z" fill="${C.paper}" stroke="${C.ink}" stroke-width=".55" stroke-linejoin="round"/>`;
			}
			s += `<path d="M${f(x - 2.5)},${f(y - 18.5)} l3,0.7 l-3,0.7 Z" fill="${C.wax}"/>`;
			return s + hull + splash(x, y, [-8, 0, 8]);
		}
	};

	function rose(/** @type {number} */ x, /** @type {number} */ y, r = 13) {
		let s = `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.62)}" fill="${C.paper}" fill-opacity=".55" stroke="${C.ink}" stroke-width=".55"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 0.52)}" fill="none" stroke="${C.ink}" stroke-width=".35"/>`;
		for (let i = 0; i < 8; i++) {
			const a = (i * Math.PI) / 4 - Math.PI / 2;
			const len = i % 2 ? r * 0.68 : r;
			const w = i % 2 ? r * 0.13 : r * 0.17;
			const [tx, ty] = [x + len * Math.cos(a), y + len * Math.sin(a)];
			const [lx, ly] = [x + w * Math.cos(a - Math.PI / 2), y + w * Math.sin(a - Math.PI / 2)];
			const [rx, ry] = [x + w * Math.cos(a + Math.PI / 2), y + w * Math.sin(a + Math.PI / 2)];
			s += `<path d="M${f(x)},${f(y)} L${f(lx)},${f(ly)} L${f(tx)},${f(ty)} Z" fill="${i === 0 ? C.wax : C.ink}" stroke="${C.ink}" stroke-width=".35" stroke-linejoin="round"/><path d="M${f(x)},${f(y)} L${f(rx)},${f(ry)} L${f(tx)},${f(ty)} Z" fill="${C.paper}" stroke="${C.ink}" stroke-width=".35" stroke-linejoin="round"/>`;
		}
		return s + `<circle cx="${f(x)}" cy="${f(y)}" r=".9" fill="${C.gilt}"/>`;
	}

	return { crest, ...ART, ...SHIP, rose };
}

/**
 * The shapes of a piece of art: each `<path>` and `<circle>` tag with its attributes.
 * @param {string} svg
 * @returns {{ tag: string, attrs: Record<string, string> }[]}
 */
export function svgShapes(svg) {
	return [...svg.matchAll(/<(\w+)\s([^>]*?)\/>/g)].map(([, tag, attrs]) => ({
		tag,
		attrs: Object.fromEntries([...attrs.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key, value]) => [key, value]))
	}));
}

/**
 * Draws the shapes of a piece of art (svgShapes) on a canvas, as a browser draws the SVG: the fill (black when the shape
 * has no fill), then the stroke.
 * @param {CanvasRenderingContext2D} g
 * @param {string} svg
 */
export function drawSvg(g, svg) {
	for (const { tag, attrs: a } of svgShapes(svg)) {
		let shape;
		if (tag === 'circle') {
			shape = new Path2D();
			shape.arc(+a.cx, +a.cy, +a.r, 0, 2 * Math.PI);
		} else shape = new Path2D(a.d);
		if (a.fill !== 'none') {
			g.globalAlpha = +(a['fill-opacity'] ?? 1);
			g.fillStyle = a.fill ?? '#000';
			g.fill(shape);
		}
		if (a.stroke && a.stroke !== 'none') {
			g.globalAlpha = +(a['stroke-opacity'] ?? 1);
			g.strokeStyle = a.stroke;
			g.lineWidth = +(a['stroke-width'] ?? 1);
			g.lineCap = /** @type {CanvasLineCap} */ (a['stroke-linecap'] ?? 'butt');
			g.lineJoin = /** @type {CanvasLineJoin} */ (a['stroke-linejoin'] ?? 'miter');
			g.stroke(shape);
		}
	}
	g.globalAlpha = 1;
}
