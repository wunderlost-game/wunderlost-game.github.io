import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoArea, geoCentroid, geoContains } from 'd3-geo';
import { toFeatures, makeWorld, makeDetail } from './build.js';

/** @type {{ code: string }[]} */
const countries = JSON.parse(readFileSync('content/countries.json', 'utf8'));
const codes = new Set(countries.map((c) => c.code));
const read = (/** @type {string} */ name) =>
	JSON.parse(readFileSync(`node_modules/world-atlas/${name}`, 'utf8'));
/** @type {any} */
const topology50 = read('countries-50m.json');
/** @type {any[]} */
let features;

beforeAll(() => {
	features = toFeatures(topology50, codes);
});

/** The codes of the shapes that contain a place. @param {any[]} list @param {[number, number]} place */
const codesAt = (list, place) =>
	list.filter((f) => f.geometry && geoContains(f, place)).map((f) => f.properties.code);

describe('toFeatures', () => {
	it('keeps Antarctica as land that nobody can pick, with no label (owner decision, 2026-11-29)', () => {
		expect(codesAt(features, [0, -80])).toEqual([null]);
		expect(features.find((f) => geoContains(f, [0, -80]))?.properties).toEqual({ code: null });
	});

	it('counts Crimea as Ukraine', () => {
		expect(codesAt(features, [34.1, 44.95])).toEqual(['UKR']);
	});

	it('counts Northern Cyprus as Cyprus and Somaliland as Somalia', () => {
		expect(codesAt(features, [33.6, 35.25])).toEqual(['CYP']);
		expect(codesAt(features, [44.06, 9.56])).toEqual(['SOM']);
	});

	it('keeps a territory as its own shape with its name', () => {
		const greenland = features.find((f) => f.properties.name === 'Greenland');
		expect(greenland?.properties).toEqual({ code: 'DNK', name: 'Greenland' });
		expect(codesAt(features, [-42, 72])).toEqual(['DNK']);
	});

	it('gives each country one shape, except Tuvalu, which has none in the data', () => {
		const shapes = features.filter((f) => !f.properties.name).map((f) => f.properties.code);
		expect(shapes.length).toBe(new Set(shapes).size);
		expect(countries.filter((c) => !shapes.includes(c.code)).map((c) => c.code)).toEqual(['TUV']);
	});
});

describe('makeWorld', () => {
	/** @type {any} */
	let world;
	/** @type {any[]} */
	let shapes;
	beforeAll(() => {
		world = makeWorld(topology50, countries);
		shapes = feature(world, world.objects.land).features;
	});
	const country = (/** @type {string} */ code) =>
		shapes.find((s) => s.properties.code === code && !s.properties.name);

	it('is a small topology in longitude and latitude', () => {
		expect(world.type).toBe('Topology');
		expect(Object.keys(world.objects)).toEqual(['land']);
		expect(world.transform).toBeDefined();
		const points = shapes.flatMap((s) => (s.geometry ? s.geometry.coordinates.flat(2) : []));
		expect(points.length).toBeGreaterThan(30000);
		expect(points.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90)).toBe(true);
	});

	it('shows every country as a shape or a dot', () => {
		const shown = countries.filter((c) => {
			const s = country(c.code);
			return s && (s.geometry || s.properties.dot);
		});
		expect(shown.length).toBe(countries.length);
	});

	it('gives a dot to a small country and to a country with no shape', () => {
		expect(country('MLT')?.properties.dot).toHaveLength(2);
		expect(country('TUV')?.geometry).toBeNull();
		expect(country('TUV')?.properties.dot).toHaveLength(2);
		expect(country('RUS')?.properties.dot).toBeUndefined();
	});

	it('gives a pin to each of the 197 countries and to nothing else', () => {
		const pins = shapes.filter((s) => s.properties.pin);
		expect(pins.length).toBe(197);
		expect(pins.filter((s) => s.properties.name || !s.properties.code)).toEqual([]);
	});

	it('puts the pin of a small country on its dot', () => {
		expect(country('MLT')?.properties.pin).toEqual(country('MLT')?.properties.dot);
	});

	it('puts the pin of each other country inside the largest part of its shape', () => {
		const outside = shapes
			.filter((s) => s.properties.pin && !s.properties.dot)
			.filter((s) => {
				const parts = s.geometry.type === 'Polygon' ? [s.geometry.coordinates] : s.geometry.coordinates;
				const largest = parts
					.map((/** @type {any} */ coordinates) => ({ type: 'Polygon', coordinates }))
					.reduce((/** @type {any} */ a, /** @type {any} */ b) => (geoArea(a) >= geoArea(b) ? a : b));
				return !geoContains(largest, s.properties.pin);
			})
			.map((s) => s.properties.code);
		expect(outside).toEqual([]);
	});

	it('fails on a country with no shape and no dot place', () => {
		expect(() => makeWorld(topology50, [...countries, { code: 'ZZZ' }])).toThrow(
			'Country ZZZ has no shape'
		);
	});
});

describe('makeDetail', () => {
	/** @type {any} */
	let detail;
	/** @type {any[]} */
	let shapes;
	/** @type {any} */
	let topology10;
	beforeAll(() => {
		topology10 = read('countries-10m.json');
		detail = makeDetail(topology10, codes);
		shapes = feature(detail, detail.objects.land).features;
	});
	/** The centre of a feature of the source data. @param {string} name @returns {[number, number]} */
	const centre = (name) =>
		/** @type {[number, number]} */ (
			geoCentroid(
				feature(
					topology10,
					topology10.objects.countries.geometries.find((/** @type {any} */ g) => g.properties.name === name)
				)
			)
		);

	it('has Antarctica as land that nobody can pick, and counts Crimea as Ukraine', () => {
		expect(codesAt(shapes, [0, -80])).toEqual([null]);
		expect(codesAt(shapes, [34.1, 44.95])).toEqual(['UKR']);
	});

	it('has no part with no area (d3 reads one as the whole globe)', () => {
		const parts = shapes.flatMap((s) =>
			s.geometry.type === 'Polygon' ? [s.geometry.coordinates] : s.geometry.coordinates
		);
		expect(parts.filter((coordinates) => geoArea({ type: 'Polygon', coordinates }) >= 2 * Math.PI)).toEqual([]);
	});

	it('makes Akrotiri, Dhekelia and Baikonur part of their country, as on the base map', () => {
		expect(codesAt(shapes, centre('Akrotiri'))).toEqual(['CYP']);
		expect(codesAt(shapes, centre('Dhekelia'))).toEqual(['CYP']);
		expect(codesAt(shapes, centre('Baikonur'))).toEqual(['KAZ']);
		expect(shapes.filter((s) => s.properties.name === 'Akrotiri')).toEqual([]);
	});

	it('keeps the territories and the land that nobody can pick with their names', () => {
		const named = (/** @type {string} */ name) => shapes.find((s) => s.properties.name === name)?.properties;
		expect(named('Gibraltar')).toEqual({ code: 'GBR', name: 'Gibraltar' });
		expect(named('Spratly Islands')).toEqual({ code: null, name: 'Spratly Islands' });
	});

	it('has the shapes only: no dots and no pins', () => {
		expect(shapes.filter((s) => s.properties.dot || s.properties.pin)).toEqual([]);
	});
});
