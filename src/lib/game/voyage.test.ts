import { describe, it, expect } from 'vitest';
import { geoArea, geoDistance } from 'd3-geo';
import type { Puzzle, Reveal } from '../api/types';
import type { World } from './map';
import world from '../../../static/map/world.json';
import { capOf, clampZoom, lightLand, onShow, pinsOf, sphereLand, turnBy, voyageStops } from './voyage';

const land = sphereLand(world as unknown as World);
const pins = pinsOf(land);

describe('sphereLand', () => {
	it('turns a small ring in the wrong winding, so it stays small', () => {
		// A 10° square. One winding is small for d3-geo, the other is most of the sphere.
		const ring = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]];
		const area = (r: number[][]) => geoArea({ type: 'Polygon', coordinates: [r] } as never);
		const wrong = area(ring) > 2 * Math.PI ? ring : [...ring].reverse();
		expect(area(wrong)).toBeGreaterThan(2 * Math.PI);
		const small = {
			type: 'Topology',
			arcs: [wrong],
			objects: { land: { type: 'GeometryCollection', geometries: [{ type: 'Polygon', arcs: [[0]], properties: {} }] } }
		};
		const [f] = sphereLand(small as unknown as World);
		expect(geoArea(f)).toBeLessThan(2 * Math.PI);
	});

	it('turns the rings round for d3-geo, so a country is small and not the whole world without it', () => {
		const france = land.find((f) => f.properties.code === 'FRA' && f.properties.pin);
		expect(geoArea(france!)).toBeLessThan(0.1);
	});
});

describe('pinsOf', () => {
	it('takes the pin of the country, not of an overseas part with the same code', () => {
		expect(pins.get('FRA')).toEqual([1.71, 46.72]);
		expect(pins.get('GBR')).toEqual([-2.19, 54.33]);
	});
});

describe('voyageStops', () => {
	const reveal = (picks: [string, boolean][], answers: string[]): Reveal => ({
		question: 1, picks: picks.map(([code, correct]) => ({ code, correct })), multiplier: 1, score: 0,
		answers, note: '', source: '', asOf: null
	});
	const day = (reveals: (Reveal | null)[]): Puzzle => ({
		date: '2026-11-30',
		number: 3,
		questions: reveals.map((r, i) => ({ question: i + 1, category: 'food', difficulty: 1, prompt: '', reveal: r }))
	});

	it('colours the picks and the missed answers, and puts a seal on each pick', () => {
		const [stop] = voyageStops(day([reveal([['FRA', true], ['DEU', false]], ['FRA', 'ITA'])]), pins);
		expect([...stop.states]).toEqual([['FRA', 'ok'], ['DEU', 'bad'], ['ITA', 'miss']]);
		expect(stop.seals.map((s) => s.correct)).toEqual([true, false]);
	});

	it('zooms in on a question in one region, and not on a question around the world', () => {
		const [europe, spread] = voyageStops(
			day([reveal([['FRA', true], ['DEU', true]], ['FRA', 'DEU']), reveal([['BRA', true], ['JPN', true]], ['BRA', 'JPN'])]),
			pins
		);
		expect(europe.zoom).toBeGreaterThan(1.5);
		expect(europe.centre[1]).toBeGreaterThan(40);
		expect(europe.centre[1]).toBeLessThan(55);
		expect(spread.zoom).toBe(1);
	});

	it('centres a spread question on the region with most points, not on the first point', () => {
		const [stop] = voyageStops(
			day([reveal([['BRA', true], ['JPN', true]], ['BRA', 'JPN', 'NZL', 'FRA', 'DEU', 'SWE', 'NOR'])]),
			pins
		);
		expect(stop.zoom).toBe(1);
		const europe = ['FRA', 'DEU', 'SWE', 'NOR'].map((c) => pins.get(c)!);
		expect(europe).toContainEqual(stop.centre);
	});

	it('does not zoom in on empty sea when no answer has a pin', () => {
		const [stop] = voyageStops(day([reveal([['ZZZ', true]], ['ZZZ'])]), pins);
		expect(stop.zoom).toBe(1);
	});

	it('has no stop for a question with no answer yet', () => {
		expect(voyageStops(day([null, reveal([['FRA', true]], ['FRA'])]), pins)).toHaveLength(1);
	});
});

describe('turnBy and clampZoom', () => {
	it('turns the globe with the finger: a drag of one radius is one radian', () => {
		const [lon, lat] = turnBy([0, 0], 100, 0, 100);
		expect(lon).toBeCloseTo(-57.2958, 3);
		expect(lat).toBe(0);
		expect(turnBy([0, 0], 0, 100, 100)[1]).toBeCloseTo(57.2958, 3);
		expect(turnBy([0, 0], 0, 200, 100)[1]).toBe(85);
	});

	it('keeps the longitude between −180 and 180 and the latitude between −85 and 85', () => {
		expect(turnBy([170, 0], -100, 0, 100)[0]).toBeCloseTo(-132.7042, 3);
		expect(turnBy([0, -80], 0, -50, 100)[1]).toBe(-85);
	});

	it('follows the finger along a parallel away from the equator, but turns at most 4 times faster near a pole', () => {
		// At 60° a parallel is half as long, so the same drag turns twice as many degrees.
		expect(turnBy([0, 60], 100, 0, 100)[0]).toBeCloseTo(-114.5916, 3);
		expect(turnBy([0, 85], 100, 0, 100)[0]).toBeCloseTo(-229.1831 + 360, 3);
	});

	it('zooms from the whole globe (1) to 8 times', () => {
		expect([clampZoom(0.5), clampZoom(2.5), clampZoom(20)]).toEqual([1, 2.5, 8]);
	});
});

describe('lightLand', () => {
	const deg = Math.PI / 180;
	const points = (f: (typeof land)[number]) => f.geometry.coordinates.flat(2).length;

	it('keeps every country and closes every ring', () => {
		const light = lightLand(land, 0.3 * deg);
		expect(light).toHaveLength(land.length);
		for (const f of light) for (const rings of f.geometry.coordinates) for (const r of rings) expect(r[r.length - 1]).toEqual(r[0]);
	});

	it('keeps the area of each polygon, so no thin ring turns inside out', () => {
		const light = lightLand(land, 0.3 * deg);
		land.forEach((f, i) =>
			f.geometry.coordinates.forEach((rings, j) => {
				const area = (c: number[][][]) => geoArea({ type: 'Polygon', coordinates: c } as never);
				const a = area(rings);
				expect(Math.abs(area(light[i].geometry.coordinates[j]) - a), `${f.properties.code} polygon ${j}`).toBeLessThanOrEqual(0.25 * a + 1e-6);
			})
		);
	});

	it('keeps at least 4 points in a ring that had 4 or more', () => {
		const light = lightLand(land, 0.3 * deg);
		land.forEach((f, i) =>
			f.geometry.coordinates.forEach((rings, j) =>
				rings.forEach((r, k) => {
					if (r.length >= 4) expect(light[i].geometry.coordinates[j][k].length).toBeGreaterThanOrEqual(4);
				})
			)
		);
	});

	it('has no two kept points closer than the step, but the last one', () => {
		const light = lightLand(land, 0.3 * deg);
		const ring = light.flatMap((f) => f.geometry.coordinates.flat()).sort((a, b) => b.length - a.length)[0];
		for (let i = 1; i < ring.length - 1; i++) expect(geoDistance(ring[i - 1] as [number, number], ring[i] as [number, number])).toBeGreaterThanOrEqual(0.3 * deg);
	});

	it('removes many points of the whole world', () => {
		const all = land.reduce((n, f) => n + points(f), 0);
		const some = lightLand(land, 0.3 * deg).reduce((n, f) => n + points(f), 0);
		expect(some).toBeLessThan(all * 0.7);
	});
});

describe('capOf and onShow', () => {
	it('holds every point of a country in its cap', () => {
		for (const f of land) {
			const cap = capOf(f);
			for (const p of f.geometry.coordinates.flat(2)) expect(geoDistance(cap.centre, p as [number, number])).toBeLessThanOrEqual(cap.radius + 1e-9);
		}
	});

	it('shows a country in the view, and not one on the other side', () => {
		const malta = capOf(land.find((f) => f.properties.code === 'MLT')!);
		expect(onShow(malta, [14, 36], 1)).toBe(true);
		expect(onShow(malta, [14, 36], 8)).toBe(true);
		expect(onShow(malta, [-120, -30], 8)).toBe(false);
		expect(onShow(malta, [-166, -36], 1)).toBe(false);
	});

	it('cuts a country by its angle: a cap of 0.1 rad at zoom 8 (view angle 0.1253 rad)', () => {
		const cap = { centre: [0, 0] as [number, number], radius: 0.1 };
		expect(onShow(cap, [12.5, 0], 8)).toBe(true);
		expect(onShow(cap, [13.5, 0], 8)).toBe(false);
	});
});
