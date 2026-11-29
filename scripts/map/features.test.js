import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { landTester } from './features.js';

const FILE = 'static/map/features.json';
const text = readFileSync(FILE, 'utf8');
/** @type {{ type: string, features: { type: string, properties: { k: string, z: number }, geometry: any }[] }} */
const data = JSON.parse(text);
const isOnLand = landTester(JSON.parse(readFileSync('static/map/world.json', 'utf8')));

/** The zoom (a factor of the start zoom) from which each kind shows (owner rules). */
const ZOOMS = { river: [2, 3], lake: [2, 3], peak: [2], forest: [3], city: [4] };
const POINTS = ['city', 'peak', 'forest'];

describe(FILE, () => {
	it('is a GeoJSON collection with the five kinds', () => {
		expect(data.type).toBe('FeatureCollection');
		expect(new Set(data.features.map((f) => f.properties.k))).toEqual(new Set(Object.keys(ZOOMS)));
	});

	it('has no name or text label', () => {
		for (const f of data.features) expect(Object.keys(f.properties).sort()).toEqual(['k', 'z']);
		expect(text).not.toMatch(/"(name|label|code)"/);
	});

	it('shows each kind from its zoom', () => {
		for (const { properties: p } of data.features)
			expect(ZOOMS[/** @type {keyof ZOOMS} */ (p.k)]).toContain(p.z);
	});

	it('has every point in longitude and latitude', () => {
		const points = data.features.flatMap((f) =>
			f.geometry.type === 'Point' ? [f.geometry.coordinates] : f.geometry.coordinates.flat(f.geometry.type === 'MultiPolygon' ? 2 : 1)
		);
		expect(points.length).toBeGreaterThan(1000);
		expect(points.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90)).toBe(true);
	});

	it('has every mountain, forest and city on land', () => {
		const off = data.features
			.filter((f) => POINTS.includes(f.properties.k) && !isOnLand(f.geometry.coordinates))
			.map((f) => [f.properties.k, f.geometry.coordinates]);
		expect(off).toEqual([]);
	});

	it('is smaller than 150 KB after gzip', () => {
		expect(gzipSync(text).length).toBeLessThan(150 * 1024);
	});
});
