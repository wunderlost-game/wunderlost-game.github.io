import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { geoDistance } from 'd3-geo';
import { fillMarks, landTester } from './features.js';
import { MARK_SPACING } from '../../src/lib/game/marks.js';

const FILE = 'static/map/features.json';
const text = readFileSync(FILE, 'utf8');
/** @type {{ type: string, features: { type: string, properties: { k: string, z: number, l?: number }, geometry: any }[] }} */
const data = JSON.parse(text);
const isOnLand = landTester(JSON.parse(readFileSync('static/map/world.json', 'utf8')));

/** The zoom (a factor of the start zoom) from which each kind shows (owner rules). */
const ZOOMS = { river: [2, 3], lake: [2, 3], peak: [2], forest: [3], city: [4] };
const POINTS = ['city', 'peak', 'forest'];
const GROUPS = /** @type {const} */ (['peak', 'forest']);
const degrees = (/** @type {number[]} */ a, /** @type {number[]} */ b) => (geoDistance(/** @type {[number, number]} */ (a), /** @type {[number, number]} */ (b)) * 180) / Math.PI;

/** The marks of a kind, each with its level. */
const marksOf = (/** @type {string} */ k) =>
	data.features
		.filter((f) => f.properties.k === k)
		.flatMap((f) => (f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => ({ p, l: f.properties.l ?? 0 })));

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
		for (let dx = -2; dx <= 2; dx++)
			for (let dy = -1; dy <= 1; dy++) for (const q of grid.get(`${cx + dx},${cy + dy}`) ?? []) best = Math.min(best, degrees(p, q));
		const key = `${cx},${cy}`;
		grid.set(key, [...(grid.get(key) ?? []), p]);
	}
	return best;
}

describe(FILE, () => {
	it('is a GeoJSON collection with the five kinds', () => {
		expect(data.type).toBe('FeatureCollection');
		expect(new Set(data.features.map((f) => f.properties.k))).toEqual(new Set(Object.keys(ZOOMS)));
	});

	it('has no name or text label', () => {
		for (const f of data.features)
			expect(Object.keys(f.properties).sort()).toEqual(GROUPS.includes(/** @type {any} */ (f.properties.k)) ? ['k', 'l', 'z'] : ['k', 'z']);
		expect(text).not.toMatch(/"(name|label|code)"/);
	});

	it('shows each kind from its zoom', () => {
		for (const { properties: p } of data.features)
			expect(ZOOMS[/** @type {keyof ZOOMS} */ (p.k)]).toContain(p.z);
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

	it('has every mountain, forest and city on land', () => {
		const off = POINTS.flatMap((k) => marksOf(k).filter(({ p }) => !isOnLand(/** @type {[number, number]} */ (p))).map(({ p }) => [k, p]));
		expect(off).toEqual([]);
	});

	it('fills each mountain range and each large forest with a group of marks (owner request, 2026-11-29)', () => {
		const [peaks, forests] = [marksOf('peak'), marksOf('forest')];
		// [west, south, east, north] and the least number of marks at the finest level.
		expect(inBox(peaks, [5.5, 43.8, 16.5, 48.5]).length, 'Alps').toBeGreaterThanOrEqual(25);
		expect(inBox(peaks, [72, 26, 97, 36.5]).length, 'Himalayas').toBeGreaterThanOrEqual(60);
		expect(inBox(peaks, [-81, -56, -62, 11]).length, 'Andes').toBeGreaterThanOrEqual(300);
		expect(inBox(forests, [-75, -12, -50, 2]).length, 'Amazon').toBeGreaterThanOrEqual(500);
		expect(inBox(forests, [60, 55, 120, 66]).length, 'Siberian taiga').toBeGreaterThanOrEqual(500);
		expect(inBox(forests, [12, -5, 30, 4]).length, 'Congo').toBeGreaterThanOrEqual(150);
	});

	it('keeps the marks of each level apart, so that they do not overlap where the level shows', () => {
		for (const k of GROUPS) {
			const marks = marksOf(k);
			const spacing = MARK_SPACING[k];
			expect(new Set(marks.map((m) => m.l))).toEqual(new Set(spacing.map((_, l) => l)));
			spacing.forEach((d, level) => {
				const points = marks.filter((m) => m.l <= level).map((m) => m.p);
				expect(nearest(points, d), `${k} level ${level}`).toBeGreaterThanOrEqual(0.75 * d);
			});
		}
	});

	it('puts no tree in a mountain range', () => {
		const peaks = marksOf('peak').map((m) => m.p);
		const forests = marksOf('forest').map((m) => m.p);
		const near = forests.filter((f) => peaks.some((p) => Math.abs(p[0] - f[0]) < 1 && Math.abs(p[1] - f[1]) < 1 && degrees(p, f) < 0.4));
		expect(near).toEqual([]);
	});

	it('is smaller than 150 KB after gzip', () => {
		expect(gzipSync(text).length).toBeLessThan(150 * 1024);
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

	it('gives each point one level, and keeps every point inside the shape', () => {
		expect(new Set(marks.map((m) => m.point.join())).size).toBe(marks.length);
		expect(marks.every(({ point: [x, y] }) => x >= 10 && x <= 14 && y >= -2 && y <= 2)).toBe(true);
	});

	it('uses the same grid for every shape, so two shapes side by side do not put marks too near', () => {
		const left = [[[10, -2], [12, -2], [12, 2], [10, 2], [10, -2]]];
		const right = [[[12, -2], [14, -2], [14, 2], [12, 2], [12, -2]]];
		const two = fillMarks([left, right], SPACING, () => true);
		const d = SPACING[SPACING.length - 1];
		expect(nearest(two.map((m) => m.point), d)).toBeGreaterThanOrEqual(0.75 * d);
	});

	it('leaves out the points that the test rejects', () => {
		const north = fillMarks([square], SPACING, ([, y]) => y > 0);
		expect(north.length).toBeGreaterThan(0);
		expect(north.every(({ point: [, y] }) => y > 0)).toBe(true);
	});
});
