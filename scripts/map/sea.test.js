import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { geoDistance } from 'd3-geo';
import { landTester } from './features.js';
import { WAVE_SEA, buildCrests, openSeaTester } from './sea.js';
import { SEA_ART } from '../../src/lib/game/sea.js';

const FILE = 'static/map/sea.json';
const text = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '{"features":[{"geometry":{"coordinates":[]}}]}';
/** @type {{ features: { geometry: { coordinates: [number, number][] } }[] }} */
const data = JSON.parse(text);
const crests = data.features[0].geometry.coordinates;
const world = JSON.parse(readFileSync('static/map/world.json', 'utf8'));
const isOnLand = landTester(world);
const isOpenSea = openSeaTester(world);
/** The town marks of the small countries. */
const towns = world.objects.land.geometries.flatMap((/** @type {any} */ { properties: { dot } }) => (dot ? [dot] : []));
const degrees = (/** @type {number[]} */ a, /** @type {number[]} */ b) => (geoDistance(/** @type {[number, number]} */ (a), /** @type {[number, number]} */ (b)) * 180) / Math.PI;

/** The point at `distance` degrees from `point` in the direction `bearing` (degrees from north), as on the chooser page. */
function destination(/** @type {number[]} */ [lon, lat], /** @type {number} */ bearing, /** @type {number} */ distance) {
	const [φ1, λ1, θ, δ] = [lat, lon, bearing, distance].map((v) => (v * Math.PI) / 180);
	const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
	const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
	return /** @type {[number, number]} */ ([((((λ2 * 180) / Math.PI + 540) % 360) - 180), (φ2 * 180) / Math.PI]);
}
/** True when the point and the points on rings around it (`count` directions at each radius) are all in the sea. */
const ringsInSea = (/** @type {number[]} */ point, /** @type {number[]} */ radii, count = 16) =>
	!isOnLand(/** @type {[number, number]} */ (point)) && radii.every((r) => Array.from({ length: count }, (_, k) => destination(point, (k * 360) / count, r)).every((q) => !isOnLand(q)));

describe('openSeaTester', () => {
	it('is false on land', () => {
		expect(isOpenSea([10, 25], 1)).toBe(false); // the Sahara
		expect(isOpenSea([-60, -10], 0.1)).toBe(false); // the Amazon
	});

	it('is false near a coast and true farther out', () => {
		// The west coast of Ireland is at approximately 10° W, at 53.3° N.
		expect(isOpenSea([-11.5, 53.3], 2)).toBe(false);
		expect(isOpenSea([-11.5, 53.3], 0.5)).toBe(true);
		expect(isOpenSea([-140, -40], 7)).toBe(true); // the South Pacific
	});

	it('is false near a small island between the directions of a ring test', () => {
		// The Commander Islands: a ring test with 8 directions at 2.2° found no land here (sea-art.html).
		expect(isOpenSea([166.2, 54.6], WAVE_SEA)).toBe(false);
	});

	it('is false near the town mark of a small country', () => {
		// Tuvalu has no land shape on the base map, only a town mark.
		const tuvalu = world.objects.land.geometries.find((/** @type {any} */ g) => g.properties.code === 'TUV');
		expect(tuvalu.type).toBe(null);
		const [x, y] = tuvalu.properties.dot;
		expect(isOpenSea([x - 1, y], WAVE_SEA)).toBe(false);
		expect(isOpenSea([x - 3, y], WAVE_SEA)).toBe(true);
	});
});

describe('the wave crests (static/map/sea.json)', () => {
	it('are up to date with the build', () => {
		expect(buildCrests(world)).toEqual(data);
	}, 30000);

	it('spread approximately 3000 crests over the open sea, as the chooser page', () => {
		expect(crests.length).toBeGreaterThan(2700);
		expect(crests.length).toBeLessThan(3300);
	});

	it('keep each crest away from all land, also from small islands', () => {
		// An independent check of every fourth crest: 16 directions on 4 rings.
		const far = crests.filter((_, i) => i % 4 === 0).filter((p) => !ringsInSea(p, [0.5, 1, 1.5, 2]));
		expect(far).toEqual([]);
	}, 30000);

	it('keep each crest at least WAVE_SEA from each town mark of a small country', () => {
		const near = crests.filter((p) => towns.some((/** @type {number[]} */ t) => degrees(p, t) < WAVE_SEA - 0.01));
		expect(near).toEqual([]);
	});

	it('put no crest nearer the poles than MapLibre can show', () => {
		expect(crests.filter(([, y]) => Math.abs(y) > 85)).toEqual([]);
	});

	it('are small', () => {
		expect(gzipSync(text).length).toBeLessThan(20_000);
	});
});

describe('the creatures, ships and roses (SEA_ART)', () => {
	const of = (/** @type {RegExp} */ kind) => SEA_ART.filter((/** @type {{ art: string }} */ s) => kind.test(s.art));

	it('has the 13 creatures of the chooser page, the kinds in turn, every second one to the right', () => {
		expect(of(/^(serpent|whale|kraken|fish)/).map((/** @type {{ point: number[], art: string }} */ s) => `${s.point} ${s.art}`)).toEqual([
			'-40,33 serpent', '-18,-34 whale-r', '-150,28 kraken', '-122,-34 fish-r', '80,-26 serpent', '165,30 whale-r', '-132,2 kraken',
			'102,-42 fish-r', '28,-46 serpent', '-95,-48 whale-r', '-165,45 kraken', '-28,52 fish-r', '60,0 serpent'
		]);
	});

	it('has the 9 ships of the chooser page, galleons and caravels in turn (one moved away from the islands of French Polynesia)', () => {
		expect(of(/^(galleon|caravel)/).map((/** @type {{ point: number[], art: string }} */ s) => `${s.point} ${s.art}`)).toEqual([
			'-50,22 galleon', '-145,-11 caravel-r', '68,-12 galleon', '178,-32 caravel-r', '-30,-18 galleon', '172,12 caravel-r', '92,-32 galleon',
			'-120,18 caravel-r', '-170,-50 galleon'
		]);
	});

	it('has a compass rose in each big ocean', () => {
		expect(of(/^rose$/).map((/** @type {{ point: number[] }} */ s) => `${s.point}`)).toEqual(['-36,10', '-148,12', '76,-32']);
	});

	it('keeps each piece in the open sea of the chooser page: no land 7° away in 8 directions', () => {
		const near = SEA_ART.filter((/** @type {{ point: number[] }} */ s) => !ringsInSea(s.point, [7], 8));
		expect(near).toEqual([]);
	});

	it('keeps each piece at least 4° (approximately 12 pixels on a phone at the start zoom) from all land and town marks', () => {
		const near = SEA_ART.filter((/** @type {{ point: [number, number] }} */ s) => !isOpenSea(s.point, 4));
		expect(near).toEqual([]);
	});
});
