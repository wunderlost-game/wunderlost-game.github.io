// Builds static/map/sea.json: the wave crests of the old-map sea art (owner pick, 2026-11-29: waves B of the chooser page
// sea-art.html). The crests are points spread evenly over the sphere, as on the chooser page. Each crest is at least WAVE_SEA
// degrees from all coasts and from the town mark of each small country. WorldMap.svelte draws a small double wave at each point.
// The output is one GeoJSON MultiPoint in [longitude, latitude].
// Usage: node scripts/map/sea.js
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { mesh } from 'topojson-client';
import { landTester } from './features.js';

/** The points on the sphere before the sea test (the chooser page used 5200). */
const WAVE_POINTS = 5200;
/** A crest is at least this far from land and from a town mark, in degrees (as on the chooser page). */
export const WAVE_SEA = 2.2;
/** MapLibre shows no point nearer the poles than 85.05°. */
const MAX_LATITUDE = 85;

const RAD = Math.PI / 180;
/** @typedef {[number, number, number]} Vector */
const vector = (/** @type {number[]} */ [x, y]) => /** @type {Vector} */ ([Math.cos(y * RAD) * Math.cos(x * RAD), Math.cos(y * RAD) * Math.sin(x * RAD), Math.sin(y * RAD)]);
const dot = (/** @type {Vector} */ a, /** @type {Vector} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (/** @type {Vector} */ a, /** @type {Vector} */ b) => /** @type {Vector} */ ([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
/** The angle between two unit vectors, in radians. */
const angle = (/** @type {Vector} */ a, /** @type {Vector} */ b) => Math.atan2(Math.hypot(...cross(a, b)), dot(a, b));

/** The angle in radians from the point p to the great-circle arc from a to b. */
function arcAngle(/** @type {Vector} */ p, /** @type {Vector} */ a, /** @type {Vector} */ b) {
	const n = cross(a, b);
	const length = Math.hypot(...n);
	// The point is nearest to the inside of the arc when it is on the inner side of the planes through a and b.
	if (length > 1e-12 && dot(cross(n, a), p) >= 0 && dot(cross(b, n), p) >= 0) return Math.asin(Math.min(1, Math.abs(dot(p, n)) / length));
	return Math.min(angle(p, a), angle(p, b));
}

/**
 * Returns a function that tells if a point [longitude, latitude] is in the sea of the base map, at least `degrees` from all
 * coasts (also of small islands) and from the town mark of each small country.
 * @param {any} world the content of static/map/world.json
 * @returns {(point: [number, number], degrees: number) => boolean}
 */
export function openSeaTester(world) {
	const isOnLand = landTester(world);
	// The coasts: the lines with land on one side only.
	const coasts = mesh(world, world.objects.land, (a, b) => a === b).coordinates.flatMap((line) =>
		line.slice(1).map((b, i) => ({ a: vector(line[i]), b: vector(b), south: Math.min(line[i][1], b[1]), north: Math.max(line[i][1], b[1]) }))
	);
	const towns = world.objects.land.geometries.flatMap((/** @type {any} */ { properties: { dot } }) => (dot ? [vector(dot)] : []));
	return (point, degrees) => {
		if (isOnLand(point)) return false;
		const [p, limit] = [vector(point), degrees * RAD];
		// A coast line whose latitudes are all more than `degrees` away cannot be nearer.
		const near = (/** @type {{ south: number, north: number }} */ c) => point[1] >= c.south - degrees && point[1] <= c.north + degrees;
		return towns.every((t) => angle(p, t) >= limit) && coasts.every((c) => !near(c) || arcAngle(p, c.a, c.b) >= limit);
	};
}

/** `n` points spread evenly over the sphere (a Fibonacci spiral), the same as on the chooser page. */
function spherePoints(/** @type {number} */ n) {
	return Array.from({ length: n }, (_, i) => {
		const y = 1 - (2 * (i + 0.5)) / n;
		return /** @type {[number, number]} */ ([((i * 137.50776) % 360) - 180, (Math.asin(y) * 180) / Math.PI]);
	});
}

const round = (/** @type {number} */ n) => Math.round(n * 100) / 100;

/**
 * Builds the content of static/map/sea.json.
 * @param {any} world the content of static/map/world.json
 */
export function buildCrests(world) {
	const isOpenSea = openSeaTester(world);
	const coordinates = spherePoints(WAVE_POINTS)
		.filter((p) => Math.abs(p[1]) <= MAX_LATITUDE && isOpenSea(p, WAVE_SEA))
		.map(([x, y]) => [round(x), round(y)]);
	return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates } }] };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const json = JSON.stringify(buildCrests(JSON.parse(readFileSync('static/map/world.json', 'utf8'))));
	writeFileSync('static/map/sea.json', json);
	console.log(`Wrote static/map/sea.json: ${json.length} bytes, ${gzipSync(json).length} after gzip.`);
}
