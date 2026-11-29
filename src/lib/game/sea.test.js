import { describe, it, expect, vi } from 'vitest';
import { ART_BOX, SEA_ART, drawSvg, rhumbLines, seaArt, svgShapes } from './sea.js';

/** The colours of app.css. */
const C = { ink: '#2b1f16', vellum: '#f2e8cf', sea: '#cbbe9a', sepia: '#6a4c33', blue: '#24476b', wax: '#8c1d18', paper: '#fbf6ea', gilt: '#a57c2c' };
const art = seaArt(C);
const RAD = Math.PI / 180;
/** The great-circle distance between two points, in degrees. */
const degrees = (/** @type {number[]} */ [x1, y1], /** @type {number[]} */ [x2, y2]) =>
	Math.acos(Math.min(1, Math.sin(y1 * RAD) * Math.sin(y2 * RAD) + Math.cos(y1 * RAD) * Math.cos(y2 * RAD) * Math.cos((x2 - x1) * RAD))) / RAD;

describe('seaArt', () => {
	it('has the art of the owner picks', () => {
		expect(Object.keys(art).sort()).toEqual(['caravel', 'crest', 'fish', 'galleon', 'kraken', 'rose', 'serpent', 'whale']);
	});

	it('copies the art of the chooser page (sea-art.html)', () => {
		// The wave colour is the sea mixed with half of the ink.
		expect(art.crest(0, 0)).toBe('<path d="M-4,0 q2,-2.6 4,0 q2,-2.6 4,0" fill="none" stroke="#7b6f58" stroke-width=".6" stroke-linecap="round"/>');
	});

	it('gives the same SVG as the chooser page for each piece', () => {
		// The FNV-1a hash (32 bits) of the output of the chooser page (sea-art.html) at (37.3, 51.7), with these colours.
		const PAGE = {
			caravel: '133de1fd',
			crest: 'b9be4099',
			fish: '677575fc',
			galleon: 'ccc75dab',
			kraken: '3364103d',
			rose: '41a17a62',
			serpent: 'dea14c01',
			whale: 'e2e856c1'
		};
		const fnv = (/** @type {string} */ text) => {
			let h = 0x811c9dc5;
			for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
			return h.toString(16).padStart(8, '0');
		};
		const hashes = Object.fromEntries(Object.entries(art).map(([name, draw]) => [name, fnv(draw(37.3, 51.7))]));
		expect(hashes).toEqual(PAGE);
	});

	it('has a box for each art of SEA_ART and for the crest', () => {
		for (const name of ['crest', ...SEA_ART.map((/** @type {{ art: string }} */ s) => s.art.replace(/-r$/, ''))]) expect(ART_BOX[name], name).toBeDefined();
	});
});

describe('svgShapes', () => {
	/** The attributes that drawSvg uses. */
	const KNOWN = ['d', 'cx', 'cy', 'r', 'fill', 'fill-opacity', 'stroke', 'stroke-opacity', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'];

	it('reads each shape of each art, with only the attributes that drawSvg uses', () => {
		for (const [name, draw] of Object.entries(art)) {
			const svg = draw(0, 0);
			const shapes = svgShapes(svg);
			expect(shapes.length, name).toBe(svg.split('<').length - 1);
			for (const { tag, attrs } of shapes) {
				expect(['path', 'circle'], name).toContain(tag);
				for (const key of Object.keys(attrs)) expect(KNOWN, `${name} ${key}`).toContain(key);
			}
		}
	});

	it('gives the attributes of a shape', () => {
		expect(svgShapes('<circle cx="1.5" cy="-2" r=".5" fill="#2b1f16"/><path d="M0,0 l1,1" stroke="#000" stroke-width=".6"/>')).toEqual([
			{ tag: 'circle', attrs: { cx: '1.5', cy: '-2', r: '.5', fill: '#2b1f16' } },
			{ tag: 'path', attrs: { d: 'M0,0 l1,1', stroke: '#000', 'stroke-width': '.6' } }
		]);
	});
});

describe('drawSvg', () => {
	/** A canvas that writes down each fill and stroke with the state of the pen at that time. */
	function fakeCanvas() {
		/** @type {unknown[]} */
		const calls = [];
		const g = {
			fillStyle: '',
			strokeStyle: '',
			globalAlpha: 1,
			lineWidth: 1,
			lineCap: 'butt',
			lineJoin: 'miter',
			fill: (/** @type {any} */ shape) => calls.push(['fill', shape.d, g.fillStyle, g.globalAlpha]),
			stroke: (/** @type {any} */ shape) => calls.push(['stroke', shape.d, g.strokeStyle, g.globalAlpha, g.lineWidth, g.lineCap, g.lineJoin])
		};
		return { g, calls };
	}
	class FakePath {
		/** @param {string} [d] */
		constructor(d) {
			this.d = d ?? '';
		}
		/** @param {number[]} a */
		arc(...a) {
			this.d = `arc ${a.slice(0, 3).join(' ')}`;
		}
	}

	it('draws as a browser draws the SVG: the fill (black by default), then the stroke', () => {
		vi.stubGlobal('Path2D', FakePath);
		const { g, calls } = fakeCanvas();
		drawSvg(
			/** @type {any} */ (g),
			'<path d="M0,0 l1,1"/><circle cx="1" cy="2" r="3" fill="#fbf6ea" fill-opacity=".55" stroke="#2b1f16" stroke-width=".55"/>' +
				'<path d="M0,0 L4,0" fill="none" stroke="#7b6f58" stroke-width=".6" stroke-linecap="round" stroke-linejoin="round"/>'
		);
		vi.unstubAllGlobals();
		expect(calls).toEqual([
			['fill', 'M0,0 l1,1', '#000', 1],
			['fill', 'arc 1 2 3', '#fbf6ea', 0.55],
			['stroke', 'arc 1 2 3', '#2b1f16', 1, 0.55, 'butt', 'miter'],
			['stroke', 'M0,0 L4,0', '#7b6f58', 1, 0.6, 'round', 'round']
		]);
		expect(g.globalAlpha).toBe(1);
	});
});

describe('rhumbLines', () => {
	const roses = SEA_ART.filter((/** @type {{ art: string }} */ s) => s.art === 'rose').map((/** @type {{ point: number[] }} */ s) => s.point);
	const lines = rhumbLines(roses);

	it('has 16 lines that go out from each rose', () => {
		expect(lines.length).toBe(16 * roses.length);
		roses.forEach((/** @type {number[]} */ rose, /** @type {number} */ i) => {
			for (const line of lines.slice(16 * i, 16 * i + 16)) expect(line[0]).toEqual(rose);
		});
	});

	it('makes each line 63° long, as on the chooser page, or shorter near a pole', () => {
		for (const line of lines) {
			const length = line.slice(1).reduce((sum, p, i) => sum + degrees(line[i], p), 0);
			expect(length).toBeLessThan(63.01);
			if (line.every(([, y]) => Math.abs(y) < 80)) expect(length).toBeGreaterThan(62.99);
		}
	});

	it('goes out in 16 directions from each rose', () => {
		const first = lines.slice(0, 16).map((/** @type {number[][]} */ line) => line[1]);
		const apart = first.map((/** @type {number[]} */ p, /** @type {number} */ i) => degrees(p, first[(i + 1) % 16]));
		// The second points are 3° from the rose, 22.5° apart around it.
		for (const d of apart) expect(d).toBeCloseTo(2 * 3 * Math.sin((22.5 * Math.PI) / 360), 2);
	});

	it('gives continuous longitudes across the 180° line, so MapLibre draws each line the short way', () => {
		for (const line of lines) for (let i = 1; i < line.length; i++) expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(90);
		// The Pacific rose has lines across the 180° line.
		expect(lines.some((/** @type {number[][]} */ line) => line.some(([x]) => x < -180 || x > 180))).toBe(true);
	});

	it('stops each line before the latitude that MapLibre cannot show', () => {
		for (const line of lines) for (const [, y] of line) expect(Math.abs(y)).toBeLessThanOrEqual(85);
	});
});
