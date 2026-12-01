import { beforeAll, describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { geoDistance } from 'd3-geo';
import { MIN_GROUP, START_GAP, START_GROUP, fillMarks, groupSpacing, groupZoom, landTester, tierLevel, tiered } from './features.js';
import { MARK_FILE_FROM, MARK_FINE, MARK_JITTER, MARK_MIN, MARK_SPACING, MARK_STEPS, MARK_THIN_FROM, RIPPLE_FACTORS } from '../../src/lib/game/marks.js';

const FILE = 'static/map/features.json';
const FINE = 'static/map/features-fine.json';
const DETAIL = 'static/map/features-10m.json';
const START = 'static/map/start.json';
const text = readFileSync(FILE, 'utf8');
/** @type {{ type: string, features: { type: string, properties: { k: string, z: number, l?: number }, geometry: any }[] }} */
const data = JSON.parse(text);
/** @type {typeof data} */
const fine = JSON.parse(readFileSync(FINE, 'utf8'));
const isOnLand = landTester(JSON.parse(readFileSync('static/map/world.json', 'utf8')));

/** The zoom (a factor of the start zoom) from which each kind shows (owner rules). A smaller group of marks shows from 4× or 16× (D2). */
const ZOOMS = { river: [2, 3], lake: [2, 3], peak: [2, 4, 16], forest: [3, 4, 16], dune: [3, 4, 16], city: [4] };
const POINTS = ['city', 'peak', 'forest', 'dune'];
const GROUPS = /** @type {const} */ (['peak', 'forest', 'dune']);
const degrees = (/** @type {number[]} */ a, /** @type {number[]} */ b) => (geoDistance(/** @type {[number, number]} */ (a), /** @type {[number, number]} */ (b)) * 180) / Math.PI;

/** The marks of a kind in one file, each with its level and its zoom. */
const marksIn = (/** @type {typeof data} */ file, /** @type {string} */ k) =>
	file.features
		.filter((f) => f.properties.k === k)
		.flatMap((f) => (f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => ({ p, l: f.properties.l ?? 0, z: f.properties.z })));
/** The marks of a kind in features.json and features-fine.json. */
const marksOf = (/** @type {string} */ k) => [...marksIn(data, k), ...marksIn(fine, k)];
/**
 * The marks of the formations in features.json: the marks that show below 4×, as in 0.7. The smaller groups show only from 4×
 * and the finest levels only at deep zoom (item K, D2).
 */
const formationsOf = (/** @type {'peak' | 'forest' | 'dune'} */ k) => marksIn(data, k).filter((m) => m.z === ZOOMS[k][0]);

/** The marks inside a box [west, south, east, north]. */
const inBox = (/** @type {{ p: number[] }[]} */ marks, [w, s, e, n]) => marks.filter(({ p: [x, y] }) => x >= w && x <= e && y >= s && y <= n);

/**
 * The smallest distance in degrees between two points of the list. A grid of cells keeps the test fast.
 * @param {number[][]} points
 * @param {number} cell the cell size in degrees. Only pairs nearer than this count.
 */
function nearest(points, cell) {
	const grid = new Map();
	let best = Infinity;
	for (const p of points) {
		const [cx, cy] = [Math.floor(p[0] / cell), Math.floor(p[1] / cell)];
		// Near the poles, one cell of distance covers more cells of longitude.
		const wide = Math.ceil(1 / Math.cos((Math.min(89, Math.abs(p[1]) + cell) * Math.PI) / 180));
		for (let dx = -wide; dx <= wide; dx++)
			for (let dy = -1; dy <= 1; dy++) for (const q of grid.get(`${cx + dx},${cy + dy}`) ?? []) best = Math.min(best, degrees(p, q));
		const key = `${cx},${cy}`;
		grid.set(key, [...(grid.get(key) ?? []), p]);
	}
	return best;
}

/** True when the point is inside the ring (ray casting on longitude and latitude). */
function inRing(/** @type {number[]} */ [x, y], /** @type {number[][]} */ ring) {
	let yes = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
		if (ring[i][1] > y !== ring[j][1] > y && x < ((ring[j][0] - ring[i][0]) * (y - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) yes = !yes;
	return yes;
}

/** The distance in degrees from a point to a line (flat, on longitude and latitude: good enough for short distances). */
function toLine(/** @type {number[]} */ [x, y], /** @type {number[][]} */ line) {
	let best = Infinity;
	for (let i = 0; i < line.length; i++) {
		const [ax, ay] = line[i];
		const [bx, by] = line[Math.min(i + 1, line.length - 1)];
		const length = (bx - ax) ** 2 + (by - ay) ** 2;
		const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
		best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
	}
	return best;
}

/** The river lines of a file, each with its zoom. */
const riversOf = (/** @type {{ features: any[] }} */ file) =>
	file.features.filter((f) => f.properties.k === 'river').flatMap((f) => f.geometry.coordinates.map((/** @type {number[][]} */ line) => ({ line, z: f.properties.z })));
/** The outer rings of the lakes of a file, each with its zoom. */
const lakesOf = (/** @type {{ features: any[] }} */ file) =>
	file.features.filter((f) => f.properties.k === 'lake').flatMap((f) => f.geometry.coordinates.map((/** @type {number[][][]} */ [ring]) => ({ ring, z: f.properties.z })));
const lengthOf = (/** @type {number[][]} */ line) => line.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);

/**
 * The short river lines that join nothing at either end: no other river, no lake and no coast that shows with them.
 * @param {{ features: any[] }} file
 * @param {number} short a line at least this long, in degrees, can stand alone
 */
function floatingRivers(file, short) {
	const [rivers, lakes] = [riversOf(file), lakesOf(file)];
	const near = 0.05;
	const atCoast = (/** @type {number[]} */ [x, y]) =>
		[[0, 0], ...Array.from({ length: 8 }, (_, i) => [0.1 * Math.cos((i * Math.PI) / 4), 0.1 * Math.sin((i * Math.PI) / 4)])].some(
			([dx, dy]) => !isOnLand(/** @type {[number, number]} */ ([x + dx, y + dy]))
		);
	const joins = (/** @type {number[]} */ end, /** @type {{ line: number[][], z: number }} */ self) =>
		rivers.some((r) => r !== self && r.z <= self.z && toLine(end, r.line) < near) ||
		lakes.some((l) => l.z <= self.z && (inRing(end, l.ring) || toLine(end, l.ring) < near)) ||
		atCoast(end);
	return rivers.filter((r) => lengthOf(r.line) < short && !joins(r.line[0], r) && !joins(r.line[r.line.length - 1], r)).map((r) => [r.z, r.line[0], Math.round(lengthOf(r.line) * 100) / 100]);
}

/** The river points (not the ends) inside a lake of the map, at any zoom: a river line must not cross a lake when the lake shows. */
const riversInLakes = (/** @type {{ features: any[] }} */ file) => {
	const lakes = lakesOf(file);
	return riversOf(file).flatMap((r) => r.line.slice(1, -1).filter((p) => lakes.some((l) => inRing(p, l.ring) && toLine(p, l.ring) > 0.05)).map((p) => [r.z, p]));
};

/** The short river pieces that leave a lake and go back into it: hairs on the lake edge (review, 2026-11-29). */
const lakeHairs = (/** @type {{ features: any[] }} */ file, /** @type {number} */ short) => {
	const lakes = lakesOf(file);
	const edgeOf = (/** @type {number[]} */ p) => lakes.findIndex((l) => toLine(p, l.ring) < 0.01);
	return riversOf(file)
		.filter((r) => lengthOf(r.line) < short && edgeOf(r.line[0]) >= 0 && edgeOf(r.line[0]) === edgeOf(r.line[r.line.length - 1]))
		.map((r) => [r.z, r.line[0], Math.round(lengthOf(r.line) * 100) / 100]);
};

/**
 * The least distance between two marks of one level: the grid minimum, less the random offset of two marks and the rounding.
 * The levels before MARK_FILE_FROM move as in 0.7 (MARK_JITTER of their finest spacing), the others by MARK_JITTER of the finest
 * spacing (D2 option B).
 */
const levelGap = (/** @type {number[]} */ spacing, /** @type {number} */ level) =>
	MARK_MIN * spacing[level] - 2 * Math.SQRT2 * MARK_JITTER * spacing[level < MARK_FILE_FROM ? MARK_FILE_FROM - 1 : spacing.length - 1] - 0.015;
/** The least distance between the marks of a level and the levels before it: the least levelGap of these levels. */
const leastGap = (/** @type {number[]} */ spacing, /** @type {number} */ level) => Math.min(...spacing.slice(0, level + 1).map((_, l) => levelGap(spacing, l)));

describe(FILE, () => {
	it('is a GeoJSON collection with the six kinds', () => {
		expect(data.type).toBe('FeatureCollection');
		expect(new Set(data.features.map((f) => f.properties.k))).toEqual(new Set(Object.keys(ZOOMS)));
	});

	it('has no name or text label', () => {
		for (const f of data.features)
			expect(Object.keys(f.properties).sort()).toEqual(
				f.properties.k === 'forest' ? ['b', 'k', 'l', 't', 'z'] : f.properties.k === 'peak' || f.properties.k === 'dune' ? ['b', 'k', 'l', 'z'] : f.properties.k === 'lake' ? ['k', 'r', 'z'] : ['k', 'z']
			);
		expect(text).not.toMatch(/"(name|label|code)"/);
	});

	it('shows each kind from its zoom', () => {
		for (const { properties: p } of [...data.features, ...fine.features])
			expect(ZOOMS[/** @type {keyof ZOOMS} */ (p.k)]).toContain(p.z);
	});

	it('shows the smaller groups of marks only from 4× or 16×, on a level that starts to show there (owner picks D2, 2026-12-01)', () => {
		for (const k of GROUPS) {
			const marks = marksOf(k);
			for (const zoom of [4, 16]) {
				const tier = marks.filter((m) => m.z === zoom);
				expect(tier.length, `${k} ${zoom}×`).toBeGreaterThan(0);
				expect(tier.filter((m) => m.l < tierLevel(k, zoom, 0)), `${k} ${zoom}×`).toEqual([]);
			}
		}
	});

	it('puts the finest two levels in features-fine.json, which loads only after a zoom-in, and the others in features.json', () => {
		expect(data.features.filter((f) => (f.properties.l ?? 0) >= MARK_FILE_FROM)).toEqual([]);
		expect(fine.features.every((f) => /** @type {number} */ (f.properties.l) >= MARK_FILE_FROM)).toBe(true);
		expect(new Set(fine.features.map((f) => f.properties.k))).toEqual(new Set(GROUPS));
	});

	it('has every point in longitude and latitude', () => {
		const points = data.features.flatMap((f) =>
			f.geometry.type === 'Point'
				? [f.geometry.coordinates]
				: f.geometry.type === 'MultiPoint'
					? f.geometry.coordinates
					: f.geometry.coordinates.flat(f.geometry.type === 'MultiPolygon' ? 2 : 1)
		);
		expect(points.length).toBeGreaterThan(1000);
		expect(points.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90)).toBe(true);
	});

	// The fine levels have 16 times as many marks: the test takes approximately 20 s.
	it('has every mountain, forest, dune and city on land', () => {
		const off = POINTS.flatMap((k) => marksOf(k).filter(({ p }) => !isOnLand(/** @type {[number, number]} */ (p))).map(({ p }) => [k, p]));
		expect(off).toEqual([]);
	}, 120000);

	it('fills each mountain range and each large forest with a group of marks, all over the world (owner requests, 2026-11-29)', () => {
		const [peaks, forests] = [formationsOf('peak'), formationsOf('forest')];
		// The terrain data, not a list of shapes, decides: Japan and Taiwan had no marks.
		// 70 before the owner asked for marks only in the ranges (2026-11-29): the Japanese Alps and the high ranges stay.
		expect(inBox(peaks, [129, 30, 146, 46]).length, 'mountains of Japan').toBeGreaterThanOrEqual(15);
		expect(inBox(peaks, [120, 21.8, 122.1, 25.4]).length, 'mountains of Taiwan').toBeGreaterThanOrEqual(4);
		// [west, south, east, north] and the least number of marks at the finest level.
		expect(inBox(peaks, [5.5, 43.8, 16.5, 48.5]).length, 'Alps').toBeGreaterThanOrEqual(25);
		expect(inBox(peaks, [72, 26, 97, 36.5]).length, 'Himalayas').toBeGreaterThanOrEqual(60);
		expect(inBox(peaks, [-81, -56, -62, 11]).length, 'Andes').toBeGreaterThanOrEqual(300);
		expect(inBox(forests, [-75, -12, -50, 2]).length, 'Amazon').toBeGreaterThanOrEqual(500);
		expect(inBox(forests, [60, 55, 120, 66]).length, 'Siberian taiga').toBeGreaterThanOrEqual(500);
		expect(inBox(forests, [12, -5, 30, 4]).length, 'Congo').toBeGreaterThanOrEqual(150);
	});

	it('puts mountain marks only on mountain terrain, not on the plains (owner request, 2026-11-29)', () => {
		const peaks = formationsOf('peak');
		expect(inBox(peaks, [-90, 31, -86, 34]).length, 'plain of Alabama and Mississippi').toBeLessThanOrEqual(1);
		// The plain itself: the hills around it (Zhangguangcai, Greater Khingan) have marks.
		expect(inBox(peaks, [123.5, 45, 127.5, 48]).length, 'Songnen Plain').toBeLessThanOrEqual(3);
	});

	it('puts mountain marks only in the ranges, not on the scattered hills between them (owner request, 2026-11-29)', () => {
		const peaks = formationsOf('peak');
		// The numbers before the owner asked for marks only where the formation is.
		expect(inBox(peaks, [-50, -25, -38, -12]).length, 'Brazilian Highlands (106 before)').toBeLessThanOrEqual(15);
		expect(inBox(peaks, [90, 60, 115, 70]).length, 'Central Siberian Plateau (66 before)').toBeLessThanOrEqual(5);
		expect(inBox(peaks, [105, 22, 120, 30]).length, 'hills of South China (158 before)').toBeLessThanOrEqual(45);
	});

	it('puts few marks on the high plateaus: the marks show the ranges (owner review, 2026-11-29)', () => {
		const peaks = formationsOf('peak');
		expect(inBox(peaks, [80, 30, 96, 36]).length, 'Tibetan Plateau (approximately 330 before)').toBeLessThanOrEqual(60);
		expect(inBox(peaks, [-69.5, -21, -66, -15.5]).length, 'Altiplano (approximately 75 before)').toBeLessThanOrEqual(45);
		// 80 of 102 before MARK_FINE kept a third of the finest level (owner request, 2026-11-29: lighter marks); 54 now.
		expect(inBox(peaks, [76, 27, 92, 30.5]).length, 'Himalayas').toBeGreaterThanOrEqual(42);
	});

	it('puts tree marks only on forest land, not on the farms (owner request, 2026-11-29)', () => {
		const trees = formationsOf('forest');
		expect(inBox(trees, [-92, 38, -84, 43]).length, 'Corn Belt').toBeLessThanOrEqual(15);
		expect(inBox(trees, [101, 14, 105, 17]).length, 'farms of the Khorat Plateau').toBeLessThanOrEqual(3);
		expect(inBox(trees, [-45, -22, -39, -17]).length, 'farms of the Atlantic coast of Brazil').toBeLessThanOrEqual(6);
		// The open northern taiga stays: MODIS calls it savanna.
		expect(inBox(trees, [-78, 48, -66, 54]).length, 'Quebec').toBeGreaterThanOrEqual(120);
		expect(inBox(trees, [22, 60, 30, 66]).length, 'Finland').toBeGreaterThanOrEqual(45);
	});

	it('fills the large deserts with dune marks (owner request, 2026-11-29)', () => {
		const dunes = formationsOf('dune');
		expect(inBox(dunes, [-10, 18, 30, 30]).length, 'Sahara').toBeGreaterThanOrEqual(150);
		expect(inBox(dunes, [45, 17, 56, 23]).length, 'Rub al Khali').toBeGreaterThanOrEqual(20);
		expect(inBox(dunes, [77, 37, 88, 40.5]).length, 'Taklamakan').toBeGreaterThanOrEqual(10);
		// MODIS calls the rock of the Arctic islands and the high cold plateau of Tibet barren too: no dunes there.
		expect(dunes.filter(({ p }) => p[1] > 55).length, 'Arctic').toBe(0);
		expect(inBox(dunes, [80, 30, 96, 36]).length, 'Tibetan Plateau').toBeLessThanOrEqual(3);
		expect(inBox(dunes, [-75, -12, -50, 2]).length, 'Amazon').toBe(0);
	});

	it('keeps MARK_FINE of the marks of the levels from MARK_THIN_FROM, so the map is lighter at deep zoom (owner request, 2026-11-29)', () => {
		// On the full grid each level has three times as many points as the levels before it together: level 2 has 3 times the
		// points of levels 0 and 1, level 3 has 12 times and level 4 has 48 times. The levels before MARK_THIN_FROM keep all their
		// marks (as in 0.7, D2 option B). Only the formations count: the marks of the smaller groups move to finer levels (tierLevel).
		for (const k of GROUPS) {
			const marks = marksOf(k).filter((m) => m.z === ZOOMS[k][0]);
			const before = marks.filter((m) => m.l < MARK_THIN_FROM).length;
			for (let l = MARK_THIN_FROM; l < MARK_SPACING[k].length; l++) {
				const ratio = marks.filter((m) => m.l === l).length / before;
				const full = 3 * 4 ** (l - MARK_THIN_FROM);
				expect(ratio, `${k} level ${l}`).toBeGreaterThan(0.6 * full * MARK_FINE[k]);
				expect(ratio, `${k} level ${l}`).toBeLessThan(1.4 * full * MARK_FINE[k]);
			}
		}
	});

	it('puts no dune where a mountain or a tree mark is: all use one grid', () => {
		const taken = new Set([...marksOf('peak'), ...marksOf('forest')].map((m) => m.p.join()));
		expect(marksOf('dune').filter((m) => taken.has(m.p.join()))).toEqual([]);
	});

	it('keeps the marks of each level apart, so that they do not overlap where the level shows', () => {
		for (const k of GROUPS) {
			const marks = marksOf(k);
			const spacing = MARK_SPACING[k];
			expect(new Set(marks.map((m) => m.l))).toEqual(new Set(spacing.map((_, l) => l)));
			spacing.forEach((d, level) => {
				const points = marks.filter((m) => m.l <= level).map((m) => m.p);
				const gap = nearest(points, d);
				expect(gap, `${k} level ${level}`).toBeLessThan(d);
				expect(gap, `${k} level ${level}`).toBeGreaterThanOrEqual(leastGap(spacing, level));
			});
		}
	});

	it('draws the big rivers through the reservoirs that the map does not draw, so they do not break (owner review, 2026-11-29)', () => {
		const shows = (/** @type {number[]} */ point, /** @type {number} */ z) => riversOf(data).some((r) => r.z <= z && toLine(point, r.line) < 0.05);
		expect(shows([32.42, 22.67], 2), 'Nile in Lake Nasser').toBe(true);
		expect(shows([-99.31, 43.51], 2), 'Missouri in Lake Francis Case').toBe(true);
		expect(shows([-118.2, 48.4], 3), 'Columbia in Lake Roosevelt').toBe(true);
	});

	it('draws no river across a lake of the map, and no short hair out of a lake and back', () => {
		expect(riversInLakes(data)).toEqual([]);
		expect(lakeHairs(data, 3)).toEqual([]);
	});

	it('keeps no short piece of river that joins nothing: each piece meets a river, a lake or the coast (owner review, 2026-11-29)', () => {
		expect(floatingRivers(data, 3)).toEqual([]);
	});

	it('shows the ripple line of a lake only when the lake is wide enough, so the line stays inside the lake', () => {
		/** @param {number[]} point a point in the lake */
		const rippleAt = (/** @type {number[]} */ point) => {
			const lake = data.features.find((f) => f.properties.k === 'lake' && f.geometry.coordinates.some((/** @type {number[][][]} */ [ring]) => inRing(point, ring)));
			return /** @type {any} */ (lake?.properties).r;
		};
		for (const { properties: p } of data.features.filter((f) => f.properties.k === 'lake')) {
			expect(RIPPLE_FACTORS).toContain(/** @type {any} */ (p).r);
			expect(/** @type {any} */ (p).r).toBeGreaterThanOrEqual(p.z);
		}
		expect(rippleAt([33, -1]), 'Lake Victoria: wide').toBeLessThanOrEqual(4);
		expect(rippleAt([29.6, -6.5]), 'Lake Tanganyika: long and narrow').toBeGreaterThanOrEqual(6);
		expect(rippleAt([28.5, 61.5]), 'Lake Saimaa: many narrow arms').toBeGreaterThanOrEqual(16);
	});

	it('puts no mark in a lake of this file or of the 10m file (the country shapes include the lakes)', () => {
		const detail = JSON.parse(readFileSync(DETAIL, 'utf8'));
		const lakes = [...data.features, ...detail.features]
			.filter((f) => f.properties.k === 'lake')
			.flatMap((f) => f.geometry.coordinates.map((/** @type {number[][][]} */ p) => p[0]));
		const wet = GROUPS.flatMap((k) => marksOf(k)).filter(({ p }) => lakes.some((ring) => inRing(p, ring)));
		expect(wet.map(({ p }) => p)).toEqual([]);
	}, 120000);

	it('shows each level of marks in MARK_STEPS steps of approximately the same size, so the density changes smoothly (owner request, 2026-11-29)', () => {
		for (const k of GROUPS)
			MARK_SPACING[k].forEach((_, level) => {
				const features = [...data.features, ...fine.features].filter((f) => f.properties.k === k && f.properties.l === level);
				const count = (/** @type {number} */ b) => features.filter((f) => /** @type {any} */ (f.properties).b === b).reduce((n, f) => n + f.geometry.coordinates.length, 0);
				const total = features.reduce((n, f) => n + f.geometry.coordinates.length, 0);
				expect(new Set(features.map((f) => /** @type {any} */ (f.properties).b)), `${k} level ${level}`).toEqual(new Set(Array.from({ length: MARK_STEPS }, (_, b) => b)));
				for (let b = 0; b < MARK_STEPS; b++) {
					expect(count(b), `${k} level ${level} step ${b}`).toBeGreaterThan((0.6 * total) / MARK_STEPS);
					expect(count(b), `${k} level ${level} step ${b}`).toBeLessThan((1.4 * total) / MARK_STEPS);
				}
			});
	});

	it('puts no mark south of 60° S: Antarctica is plain land (owner decision, 2026-11-29)', () => {
		expect(GROUPS.flatMap((k) => marksOf(k)).filter(({ p }) => p[1] < -60)).toEqual([]);
	});

	it('moves the marks enough that their grid does not show at deep zoom (owner review, 2026-11-29)', () => {
		// The distance from each mark to the nearest mark of its kind varies by at least 15 % (coefficient of variation): the
		// trees in the Congo and the Amazon, the dunes in the Sahara.
		for (const [k, box] of /** @type {const} */ ([['forest', [12, -5, 30, 4]], ['forest', [-75, -12, -50, 2]], ['dune', [-5, 18, 25, 28]]])) {
			const points = inBox(marksOf(k), [...box]).map((m) => m.p);
			const ground = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]);
			// A grid of cells keeps the test fast. Level 1 keeps all its marks (1.125° apart), so each mark has a neighbour within 2 cells.
			const cell = MARK_SPACING[k][MARK_THIN_FROM - 1];
			/** @type {Map<string, number[][]>} */
			const cells = new Map();
			for (const p of points) {
				const key = `${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)}`;
				cells.set(key, [...(cells.get(key) ?? []), p]);
			}
			const near = (/** @type {number[]} */ a) =>
				[-2, -1, 0, 1, 2].flatMap((dx) => [-2, -1, 0, 1, 2].flatMap((dy) => cells.get(`${Math.floor(a[0] / cell) + dx},${Math.floor(a[1] / cell) + dy}`) ?? []));
			const nearest = points.map((a) => Math.min(...near(a).filter((b) => b !== a).map((b) => ground(a, b))));
			const mean = nearest.reduce((n, d) => n + d, 0) / nearest.length;
			const spread = Math.sqrt(nearest.reduce((n, d) => n + (d - mean) ** 2, 0) / nearest.length) / mean;
			expect(spread, `${k} in ${box}`).toBeGreaterThan(0.15);
		}
	});

	it('gives each tree point one tree kind', () => {
		const trees = marksOf('forest').map((m) => m.p.join());
		expect(new Set(trees).size).toBe(trees.length);
	});

	it('puts no tree where a mountain mark is: both use one grid, so the ranges keep their marks', () => {
		const peaks = new Set(marksOf('peak').map((m) => m.p.join()));
		expect(marksOf('forest').filter((m) => peaks.has(m.p.join()))).toEqual([]);
	});

	it('gives each tree its kind from the forest type: pine for needleleaf, jungle trees for tropical evergreen forest, round trees for deciduous and mixed forest (owner pick, 2026-11-29)', () => {
		const forests = data.features.filter((f) => f.properties.k === 'forest');
		/** The part of the trees in a box [west, south, east, north] that are of the kind t. */
		const share = (/** @type {string} */ t, /** @type {number[]} */ box) => {
			const count = (/** @type {any[]} */ list) => list.reduce((n, f) => n + inBox(f.geometry.coordinates.map((/** @type {number[]} */ p) => ({ p })), box).length, 0);
			return count(forests.filter((f) => f.properties.t === t)) / count(forests);
		};
		expect(new Set(forests.map((f) => f.properties.t))).toEqual(new Set(['pine', 'broadleaf', 'jungle']));
		// The birch and mixed forests of the southern taiga have round trees now.
		expect(share('pine', [60, 55, 120, 66]), 'Siberian taiga').toBeGreaterThan(0.6);
		expect(share('pine', [-110, 52, -80, 58]), 'Canada').toBeGreaterThan(0.6);
		expect(share('jungle', [-75, -12, -50, 2]), 'Amazon').toBeGreaterThan(0.9);
		expect(share('jungle', [12, -5, 30, 4]), 'Congo').toBeGreaterThan(0.8);
		expect(share('jungle', [110, -3, 118, 6]), 'Borneo').toBeGreaterThan(0.9);
		expect(share('broadleaf', [-90, 33, -75, 42]), 'eastern United States').toBeGreaterThan(0.6);
		const jungle = forests.filter((f) => f.properties.t === 'jungle').flatMap((f) => f.geometry.coordinates);
		expect(jungle.filter(([, y]) => Math.abs(y) >= 30), 'no jungle trees far from the tropics').toEqual([]);
	});

	it('shows no group of fewer than MIN_GROUP marks at any level, so single marks do not show (owner request, 2026-11-29)', () => {
		for (const k of GROUPS)
			groupSpacing(k).forEach((d, level) => {
				// Two marks are in one group when they are nearer than 1.5 grid steps of this level (of its kept marks at the finest level).
				const points = marksOf(k).filter((m) => m.l <= level).map((m) => m.p);
				const cells = new Map();
				points.forEach((p, i) => {
					const key = `${Math.floor(p[0] / d)},${Math.floor(p[1] / d)}`;
					cells.set(key, [...(cells.get(key) ?? []), i]);
				});
				const group = points.map((_, i) => i);
				const find = (/** @type {number} */ i) => (group[i] === i ? i : (group[i] = find(group[i])));
				points.forEach((p, i) => {
					const [cx, cy] = [Math.floor(p[0] / d), Math.floor(p[1] / d)];
					const reach = Math.ceil(1.5 / Math.cos((p[1] * Math.PI) / 180)) + 1;
					for (let dx = -reach; dx <= reach; dx++)
						for (let dy = -2; dy <= 2; dy++)
							for (const j of cells.get(`${cx + dx},${cy + dy}`) ?? [])
								if (j > i && degrees(p, points[j]) < 1.5 * d) group[find(j)] = find(i);
				});
				const sizes = new Map();
				points.forEach((_, i) => sizes.set(find(i), (sizes.get(find(i)) ?? 0) + 1));
				const small = [...sizes].filter(([, n]) => n < MIN_GROUP).map(([i, n]) => [points[i], n]);
				expect(small, `${k} level ${level}`).toEqual([]);
			});
	});

	// 150 KB before the marks went all over the world (owner request, 2026-11-29). Approximately 14 500 marks now, 3300 of them mountains.
	it('is smaller than 200 KB after gzip', () => {
		expect(gzipSync(text).length).toBeLessThan(200 * 1024);
	});
});

describe('the levels of marks (item K, owner picks D2, 2026-12-01)', () => {
	it('has five levels, each with half the spacing of the level before it', () => {
		for (const k of GROUPS) expect(MARK_SPACING[k], k).toEqual([2.25, 1.125, 0.5625, 0.28125, 0.140625]);
	});

	it('thins the marks from level 2, as in 0.7 (the D2 check, option B, 2026-12-01), and puts levels 3 and 4 in features-fine.json', () => {
		expect([MARK_THIN_FROM, MARK_FILE_FROM]).toEqual([2, 3]);
		for (const k of GROUPS) expect(groupSpacing(k), k).toEqual(MARK_SPACING[k].map((d, l) => (l >= 2 ? d / Math.sqrt(MARK_FINE[k]) : d)));
	});
});

describe('groupZoom', () => {
	// The sizes count on the finest grid: 16 grid points for each mark at the density of the 0.5625° level.
	it('shows a formation at every zoom, a group of 8 or more marks from 4×, a group of 3 or more from 16×, and no smaller group', () => {
		expect(groupZoom(20 * 16, 20)).toBe(0);
		expect(groupZoom(20 * 16 - 1, 20)).toBe(4);
		expect(groupZoom(8 * 16, 20)).toBe(4);
		expect(groupZoom(8 * 16 - 1, 20)).toBe(16);
		expect(groupZoom(MIN_GROUP * 16, 20)).toBe(16);
		expect(groupZoom(MIN_GROUP * 16 - 1, 20)).toBeNull();
	});

	it('shows a small group with a mark on high land at every zoom, as before (Taiwan)', () => {
		expect(groupZoom(1, 20, true)).toBe(0);
	});
});

describe('tierLevel', () => {
	it('puts each mark of a smaller group on the first level that shows from the zoom of the group', () => {
		expect(tierLevel('peak', 0, 1)).toBe(1);
		expect(tierLevel('peak', 4, 0)).toBe(2);
		expect(tierLevel('peak', 16, 1)).toBe(4);
		expect(tierLevel('forest', 4, 3)).toBe(3);
		expect(tierLevel('dune', 4, 0)).toBe(2);
		expect(tierLevel('dune', 16, 0)).toBe(4);
	});
});

describe('fillMarks', () => {
	// A square of 4° by 4° on the equator.
	const square = [[[10, -2], [14, -2], [14, 2], [10, 2], [10, -2]]];
	const SPACING = MARK_SPACING.peak;
	const marks = fillMarks([square], SPACING, () => true);

	it('fills a shape with marks on a grid: more marks at each finer level', () => {
		// A triangle grid with spacing d has 1 / (0.866 d²) points in each square degree.
		SPACING.forEach((d, level) => {
			const count = marks.filter((m) => m.level <= level).length;
			expect(count, `level ${level}`).toBeGreaterThan(0.6 * (16 / (0.866 * d * d)));
			expect(count, `level ${level}`).toBeLessThan(1.5 * (16 / (0.866 * d * d)));
		});
	});

	it('gives each point once, and keeps every point inside the shape', () => {
		expect(new Set(marks.map((m) => m.point.join())).size).toBe(marks.length);
		expect(marks.every(({ point: [x, y] }) => x >= 10 && x <= 14 && y >= -2 && y <= 2)).toBe(true);
	});

	it('uses the same grid for every shape, so two shapes side by side do not put marks too near', () => {
		const left = [[[10, -2], [12, -2], [12, 2], [10, 2], [10, -2]]];
		const right = [[[12, -2], [14, -2], [14, 2], [12, 2], [12, -2]]];
		const two = fillMarks([left, right], SPACING, () => true);
		const d = SPACING[SPACING.length - 1];
		expect(nearest(two.map((m) => m.point), d)).toBeGreaterThanOrEqual(MARK_MIN * d - 0.015);
	});

	it('moves each mark a little off the grid, the same way each time (owner pick: a little random offset)', () => {
		// A moved point can leave the square, so the grid points come from a larger square.
		const still = fillMarks([[[[9, -3], [15, -3], [15, 3], [9, 3], [9, -3]]]], SPACING, () => true);
		const moved = fillMarks([square], SPACING, () => true, MARK_JITTER);
		expect(fillMarks([square], SPACING, () => true, MARK_JITTER)).toEqual(moved);
		const d = SPACING[SPACING.length - 1];
		const shifts = moved.map((m) => Math.min(...still.map((g) => degrees(m.point, g.point))));
		expect(shifts.filter((x) => x > 0.01).length).toBeGreaterThan(0.8 * shifts.length);
		expect(Math.max(...shifts)).toBeLessThanOrEqual(Math.SQRT2 * MARK_JITTER * d + 0.015);
	});

	it('moves the levels before `coarse` by the jitter of their own finest spacing, and leaves out a finer mark that comes too near one of them (D2 option B)', () => {
		const still = fillMarks([[[[9, -3], [15, -3], [15, 3], [9, 3], [9, -3]]]], SPACING, () => true);
		const moved = fillMarks([square], SPACING, () => true, MARK_JITTER, 3);
		const d = SPACING[SPACING.length - 1];
		const coarse = moved.filter((m) => m.level < 3);
		const shifts = coarse.map((m) => Math.min(...still.map((g) => degrees(m.point, g.point))));
		expect(Math.max(...shifts)).toBeGreaterThan(Math.SQRT2 * MARK_JITTER * d + 0.015);
		expect(Math.max(...shifts)).toBeLessThanOrEqual(Math.SQRT2 * MARK_JITTER * SPACING[2] + 0.015);
		const finer = moved.filter((m) => m.level >= 3);
		expect(finer.length).toBeGreaterThan(0.6 * still.filter((m) => m.level >= 3).length * (16 / 36));
		for (const m of finer) {
			const gap = Math.min(...coarse.map((c) => degrees(c.point, m.point)));
			expect(gap, `${m.point}`).toBeGreaterThanOrEqual(MARK_MIN * SPACING[m.level] - 2 * Math.SQRT2 * MARK_JITTER * d - 0.015);
		}
	});

	it('stops when the spacing does not match the grid', () => {
		expect(() => fillMarks([square], [2, 1, 0.5], () => true)).toThrow(/spacing/);
	});

	it('leaves out the points that the test rejects', () => {
		const north = fillMarks([square], SPACING, ([, y]) => y > 0);
		expect(north.length).toBeGreaterThan(0);
		expect(north.every(({ point: [, y] }) => y > 0)).toBe(true);
	});
});

describe('tiered', () => {
	/** n marks in a row from [x, y] to the east, `step` degrees apart. The group sizes count on the finest grid (16 for each mark of level 2). */
	const row = (/** @type {number} */ x, /** @type {number} */ n, step = 0.5, y = 0) => Array.from({ length: n }, (_, i) => ({ point: [x + i * step, y], level: 0 }));
	const zooms = (/** @type {{ point: number[], zoom: number }[]} */ marks) => [...new Set(marks.map((m) => `${m.point[1]}:${m.zoom}`))];

	it('keeps the formations at every zoom, shows the smaller groups from 4× or 16×, and drops the smallest (owner requests, 2026-11-29 and D2)', () => {
		const [range, patch, small, hills] = [row(10, 20 * 16), row(10, 8 * 16, 0.5, 10), row(10, MIN_GROUP * 16, 0.5, 20), row(10, MIN_GROUP * 16 - 1, 0.5, 30)];
		const out = tiered([...range, ...patch, ...small, ...hills], 0.5, 20);
		expect(zooms(out)).toEqual(['0:0', '10:4', '20:16']);
		expect(out).toHaveLength(range.length + patch.length + small.length);
	});

	it('links two marks when they are nearer than 1.5 grid steps', () => {
		expect(tiered(row(10, MIN_GROUP * 16, 0.7), 0.5, 20)).toHaveLength(MIN_GROUP * 16);
		expect(tiered(row(10, MIN_GROUP * 16, 0.8), 0.5, 20)).toEqual([]);
	});

	it('keeps a small group when one of its marks passes the test, so a small high range stays (Taiwan)', () => {
		const [range, island] = [row(10, 2), row(30, 2)];
		expect(tiered([...range, ...island], 0.5, 20, ([x]) => x === 30.5)).toEqual(island.map((m) => ({ ...m, zoom: 0 })));
	});
});

describe(START, () => {
	const text = readFileSync(START, 'utf8');
	const start = JSON.parse(text);
	/** @type {number[][]} */
	const points = start.features.flatMap((/** @type {any} */ f) => f.geometry.coordinates);
	const marks = points.map((p) => ({ p }));

	it('shows faint mountain marks of the highest and biggest ranges at the start zoom (owner request, 2026-11-29)', () => {
		expect(start.features.map((/** @type {any} */ f) => f.properties)).toEqual([{ k: 'peak' }]);
		expect(inBox(marks, [72, 26, 97, 36.5]).length, 'Himalayas').toBeGreaterThanOrEqual(4);
		expect(inBox(marks, [-81, -56, -62, 11]).length, 'Andes').toBeGreaterThanOrEqual(8);
		expect(inBox(marks, [-125, 35, -100, 60]).length, 'Rockies').toBeGreaterThanOrEqual(5);
		// The lower ranges wait for their marks of features.json.
		expect(inBox(marks, [55, 50, 62, 68]).length, 'Urals').toBe(0);
		expect(inBox(marks, [-85, 33, -70, 47]).length, 'Appalachians').toBe(0);
		expect(inBox(marks, [5, 58, 20, 70]).length, 'Scandes').toBe(0);
		expect(points.length).toBeLessThanOrEqual(100);
	});

	it('puts each start mark on a mountain mark of features.json, at least START_GAP degrees from the others', () => {
		const peaks = new Set(marksIn(data, 'peak').map((m) => m.p.join()));
		expect(points.filter((p) => !peaks.has(p.join()))).toEqual([]);
		expect(nearest(points, START_GAP)).toBeGreaterThanOrEqual(START_GAP - 0.01);
	});

	it('shows no group of fewer than START_GROUP start marks: only the biggest ranges', () => {
		const group = points.map((_, i) => i);
		const find = (/** @type {number} */ i) => (group[i] === i ? i : (group[i] = find(group[i])));
		points.forEach((p, i) => points.forEach((q, j) => j > i && degrees(p, q) < 1.5 * START_GAP && (group[find(j)] = find(i))));
		const sizes = new Map();
		points.forEach((_, i) => sizes.set(find(i), (sizes.get(find(i)) ?? 0) + 1));
		expect([...sizes.values()].filter((n) => n < START_GROUP)).toEqual([]);
	});

	it('is small, because it loads with the start view: less than 4 KB', () => {
		expect(text.length).toBeLessThan(4 * 1024);
	});
});

describe(DETAIL, () => {
	/** @type {{ features: { properties: { k: string, z: number }, geometry: any }[] }} */
	let detail = { features: [] };
	beforeAll(() => {
		detail = JSON.parse(readFileSync(DETAIL, 'utf8'));
	});
	const vertices = (/** @type {{ features: any[] }} */ file, /** @type {string} */ k, /** @type {number} */ z) =>
		file.features.filter((f) => f.properties.k === k && f.properties.z === z).reduce((n, f) => n + f.geometry.coordinates.flat(f.geometry.type === 'MultiPolygon' ? 2 : 1).length, 0);

	it('has only rivers and lakes, with no names, from the same zooms', () => {
		expect(new Set(detail.features.map((f) => f.properties.k))).toEqual(new Set(['river', 'lake']));
		for (const { properties: p } of detail.features) {
			expect(Object.keys(p).sort()).toEqual(p.k === 'lake' ? ['k', 'r', 'z'] : ['k', 'z']);
			expect(ZOOMS[/** @type {keyof ZOOMS} */ (p.k)]).toContain(p.z);
		}
	});

	it('keeps the rivers in one piece too: through the reservoirs, not across the lakes, with no short piece that joins nothing (owner review, 2026-11-29)', () => {
		const shows = (/** @type {number[]} */ point) => riversOf(detail).some((r) => toLine(point, r.line) < 0.05);
		expect(shows([32.42, 22.67]), 'Nile in Lake Nasser').toBe(true);
		expect(riversInLakes(detail)).toEqual([]);
		expect(lakeHairs(detail, 1)).toEqual([]);
		expect(floatingRivers(detail, 1)).toEqual([]);
	});

	it('has more detailed lines than the base file (owner request: more accurate rivers)', () => {
		for (const [k, z] of /** @type {const} */ ([['river', 2], ['river', 3], ['lake', 2], ['lake', 3]]))
			expect(vertices(detail, k, z), `${k} ${z}`).toBeGreaterThan(2 * vertices(data, k, z));
	});

	it('is smaller than 600 KB after gzip', () => {
		expect(gzipSync(readFileSync(DETAIL)).length).toBeLessThan(600 * 1024);
	});
});
