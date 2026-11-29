// Builds static/map/features.json: rivers, lakes, cities, mountains and forests for the zoomed globe.
// The game draws them as symbols. The data has no names.
// Usage: node scripts/map/features.js <folder of the Natural Earth files>
// The folder must hold these public domain files from Natural Earth (version 5, 50 m scale):
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_rivers_lake_centerlines.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_lakes.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_populated_places_simple.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_geography_regions_polys.geojson
// The output is GeoJSON in [longitude, latitude]. Each feature has k (its kind) and z: the zoom, as a factor of the start zoom,
// from which the feature shows. Groups of marks fill the mountain ranges (Natural Earth) and the large forests (a hand list of
// shapes). Each group feature also has l: its level. The marks of level l are MARK_SPACING[k][l] degrees apart.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { feature } from 'topojson-client';
import { geoBounds, geoContains } from 'd3-geo';
import { MARK_SPACING } from '../../src/lib/game/marks.js';

/** A river or a lake whose box is smaller than this, in degrees, shows nothing. */
const MIN_RIVER = 1;
const MIN_LAKE = 0.5;
/** A line point goes away when it is nearer than this to the line of its neighbours, in degrees. */
const TOLERANCE = 0.02;
/** The smallest city rank (rank_max) that shows at z4. Rank 12 is approximately 1 million people. */
const MIN_CITY_RANK = 12;
/** A city on the coast can fall in the sea of the simplified map. It moves to land up to this far, in degrees. */
const CITY_MOVE = 0.75;

/**
 * The large forests: rough shapes [longitude, latitude]. Natural Earth has no forest shapes.
 * The marks go only on land, and not in a mountain range, so a shape can cover some sea and some mountains.
 */
// prettier-ignore
const FOREST_REGIONS = [
	// Amazon basin and the Guiana Shield
	[[-79, -2], [-77, 2], [-73, 4], [-67, 5], [-60, 6.5], [-53, 5.5], [-50, 1], [-48, -2], [-46, -5], [-50, -9], [-55, -12], [-61, -13.5], [-66, -14], [-70, -13], [-74, -10], [-76, -7], [-78, -4]],
	// Atlantic Forest
	[[-35, -6], [-35.5, -9], [-38.5, -13], [-39.5, -18], [-41, -22], [-44, -23.5], [-48.5, -26], [-49, -29], [-52, -28], [-54.5, -26], [-50, -23], [-46, -21], [-42, -17], [-40, -12], [-37, -8]],
	// Central America
	[[-92.5, 18], [-89, 18.5], [-87.5, 16], [-83.5, 15], [-83.5, 11], [-80, 8.5], [-77, 8], [-77.5, 7], [-80.5, 7.2], [-83, 8.5], [-85.5, 10.5], [-87.5, 13], [-90, 14.5], [-92, 15.5]],
	// Valdivian forest (Chile)
	[[-74, -38], [-71.5, -38], [-71.5, -44], [-72.5, -48], [-74.5, -48], [-74, -44]],
	// Canadian boreal forest
	[[-141, 62], [-135, 66], [-125, 67], [-115, 64], [-105, 61], [-95, 58], [-90, 55], [-82, 53], [-78, 55], [-70, 54], [-62, 53], [-57, 51], [-60, 48], [-66, 48], [-72, 47], [-80, 47], [-88, 48], [-95, 49], [-105, 53], [-115, 55], [-122, 57], [-128, 59], [-135, 60]],
	// Alaska
	[[-162, 64], [-156, 67], [-148, 67], [-141, 66], [-141, 61], [-148, 61], [-155, 60], [-160, 61]],
	// Pacific Northwest
	[[-131, 58], [-128, 55], [-124, 52], [-122, 49], [-121, 46], [-121, 42], [-123.5, 40], [-124.3, 42], [-124.2, 46], [-125, 49], [-130, 54], [-133, 57]],
	// Eastern forests of the United States
	[[-95, 30], [-95, 36], [-92, 40], [-88, 43], [-84, 46], [-76, 45], [-70, 47], [-67, 45], [-70, 42], [-74, 40], [-76, 37], [-77, 34], [-81, 31], [-82, 29], [-85, 30], [-89, 30.5]],
	// Scandinavia, Finland and the taiga of European Russia
	[[10, 59], [12, 63], [16, 66], [22, 68], [28, 69], [35, 67], [45, 66], [55, 66], [60, 64], [60, 57], [50, 56], [40, 56], [32, 57], [27, 59], [22, 60], [17, 59], [13, 57]],
	// West and Central Siberian taiga
	[[60, 57], [60, 64], [70, 66], [85, 67], [100, 68], [110, 66], [120, 64], [125, 60], [118, 56], [110, 54], [100, 53], [90, 53], [80, 55], [70, 56]],
	// East Siberian taiga and the Far East
	[[125, 60], [120, 64], [125, 66], [140, 67], [155, 65], [160, 62], [158, 58], [150, 59], [140, 57], [138, 52], [135, 48], [132, 44], [128, 44], [126, 48], [122, 52], [118, 56]],
	// Congo Basin
	[[9, 4.5], [14, 5.5], [19, 5], [24, 5], [28, 4.5], [30.5, 2], [30, -2], [28, -5], [24, -6], [19, -5.5], [15, -5], [12, -3], [9, -1]],
	// West African forest
	[[-13, 9], [-8, 8.5], [-3, 7.5], [2, 7.2], [6, 6.5], [9, 6], [9, 4.5], [5, 4.5], [-1, 5], [-5, 4.5], [-8, 4.5], [-11.5, 6.5]],
	// Eastern Madagascar
	[[48.5, -12.5], [50.3, -15], [49.8, -17.5], [48.5, -21], [47.3, -24.8], [46.6, -24], [47.8, -21], [48.3, -17.5], [48.6, -14.5]],
	// Myanmar, Thailand and Indochina
	[[94, 27], [97, 28], [100, 22], [105, 22], [108, 16], [107, 11], [104, 10.5], [100, 14], [99, 10], [98, 16], [95, 17], [93, 20], [92, 24]],
	// Sumatra
	[[95.3, 5.5], [98, 4], [100.5, 2], [104, -1], [106, -3], [105.5, -5.8], [103.5, -4.5], [101, -2], [99, 0], [97, 2], [95.5, 4]],
	// Borneo
	[[109, 1.5], [111, 3], [114, 4.5], [117, 7], [119, 5], [118, 1], [117, -1.5], [116, -4], [112, -3.5], [110, -2.5]],
	// New Guinea
	[[131, -1], [134, -0.8], [138, -1.6], [141, -2.6], [145, -4], [147.5, -6], [150, -10], [147, -10], [143, -9], [141, -9], [139, -8], [137.5, -5], [135, -4], [132, -2.5]]
];

/**
 * Returns a function that tells if a point [longitude, latitude] is on the land of the base map.
 * @param {any} world the content of static/map/world.json
 * @returns {(point: [number, number]) => boolean}
 */
export function landTester(world) {
	const shapes = feature(world, world.objects.land)
		.features.filter((f) => f.geometry)
		.map((f) => ({ f, box: geoBounds(f) }));
	return ([x, y]) =>
		shapes.some(({ f, box: [[x0, y0], [x1, y1]] }) => {
			// A box that crosses the 180° line has x0 > x1.
			const inX = x0 <= x1 ? x >= x0 && x <= x1 : x >= x0 || x <= x1;
			return inX && y >= y0 && y <= y1 && geoContains(f, [x, y]);
		});
}

/**
 * Removes the points that are nearer than TOLERANCE to the line of their neighbours (Douglas-Peucker).
 * @param {number[][]} points
 * @returns {number[][]}
 */
function simplify(points) {
	if (points.length < 3) return points;
	const [a, b] = [points[0], points[points.length - 1]];
	const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
	let far = 0;
	let index = 0;
	for (let i = 1; i < points.length - 1; i++) {
		const [x, y] = points[i];
		const d =
			length === 0
				? Math.hypot(x - a[0], y - a[1])
				: Math.abs((b[0] - a[0]) * (a[1] - y) - (a[0] - x) * (b[1] - a[1])) / length;
		if (d > far) [far, index] = [d, i];
	}
	if (far <= TOLERANCE) return [a, b];
	return [...simplify(points.slice(0, index + 1)).slice(0, -1), ...simplify(points.slice(index))];
}

const round = (/** @type {number} */ n, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits;

/**
 * The lines of a geometry, simplified and rounded. A line with a box smaller than `minSize` goes away.
 * A polygon keeps only its outer rings: it gives an empty list when its outer ring goes away.
 * @param {any} geometry a LineString, MultiLineString, Polygon or MultiPolygon
 * @param {number} minSize
 * @returns {number[][][][]} polygons (or lines) as lists of rings
 */
function shrink(geometry, minSize) {
	const groups =
		geometry.type === 'LineString'
			? [[geometry.coordinates]]
			: geometry.type === 'MultiLineString' || geometry.type === 'Polygon'
				? geometry.type === 'Polygon'
					? [geometry.coordinates]
					: geometry.coordinates.map((/** @type {any} */ line) => [line])
				: geometry.coordinates;
	return groups.flatMap((/** @type {number[][][]} */ rings) => {
		const [outer] = rings;
		const xs = outer.map(([x]) => x);
		const ys = outer.map(([, y]) => y);
		const big = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) >= minSize;
		const points = big ? simplify(outer).map(([x, y]) => [round(x, 2), round(y, 2)]) : [];
		const closed = geometry.type.includes('Polygon');
		return points.length >= (closed ? 4 : 2) ? [[points]] : [];
	});
}

/**
 * The points of a subdivided icosahedron on the globe, [longitude, latitude], with the step that made each one.
 * Each step keeps the old points and adds a point in the middle of each edge, so the spacing halves.
 * @param {number} steps
 */
function icosahedronGrid(steps) {
	const t = (1 + Math.sqrt(5)) / 2;
	const unit = (/** @type {number[]} */ p) => p.map((x) => x / Math.hypot(...p));
	// prettier-ignore
	const points = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
	const made = points.map(() => 0);
	// prettier-ignore
	let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
	for (let step = 1; step <= steps; step++) {
		/** @type {Map<string, number>} */
		const middles = new Map();
		const middle = (/** @type {number} */ a, /** @type {number} */ b) => {
			const key = a < b ? `${a},${b}` : `${b},${a}`;
			if (!middles.has(key)) {
				points.push(unit(points[a].map((x, i) => x + points[b][i])));
				made.push(step);
				middles.set(key, points.length - 1);
			}
			return /** @type {number} */ (middles.get(key));
		};
		faces = faces.flatMap(([a, b, c]) => {
			const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
			return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
		});
	}
	return points.map(([x, y, z], i) => ({
		point: /** @type {[number, number]} */ ([(Math.atan2(y, x) * 180) / Math.PI, (Math.asin(z) * 180) / Math.PI]),
		step: made[i]
	}));
}

/** True when the point is inside the ring (ray casting on longitude and latitude). */
function inRing(/** @type {number[]} */ [px, py], /** @type {number[][]} */ ring) {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [[xi, yi], [xj, yj]] = [ring[i], ring[j]];
		if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

/**
 * Fills shapes with marks on one grid for the whole globe (a subdivided icosahedron), so that shapes side by side
 * do not put marks too near. The marks of level l and the levels before it are approximately spacing[l] degrees apart.
 * @param {number[][][][]} shapes polygons as lists of rings [longitude, latitude]: the outer ring first, then the holes
 * @param {number[]} spacing the spacing of each level in degrees, coarse to fine. Each spacing is half of the one before.
 * @param {(point: [number, number]) => boolean} keep a test for each point inside a shape
 * @returns {{ point: [number, number], level: number }[]}
 */
export function fillMarks(shapes, spacing, keep) {
	// The edges of the grid after s steps are 36 / 2^(s - 1) degrees long (median).
	const steps = Math.round(1 + Math.log2(36 / spacing[spacing.length - 1]));
	const boxes = shapes.map((rings) => {
		const xs = rings[0].map(([x]) => x);
		const ys = rings[0].map(([, y]) => y);
		return { rings, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
	});
	return icosahedronGrid(steps).flatMap(({ point, step }) => {
		const [x, y] = point;
		const inside = boxes.some(
			({ rings, box: [x0, y0, x1, y1] }) =>
				x >= x0 && x <= x1 && y >= y0 && y <= y1 && inRing(point, rings[0]) && !rings.slice(1).some((hole) => inRing(point, hole))
		);
		const rounded = /** @type {[number, number]} */ ([round(x, 2), round(y, 2)]);
		if (!inside || !keep(rounded)) return [];
		return [{ point: rounded, level: Math.max(0, step - (steps - spacing.length + 1)) }];
	});
}

/**
 * Builds the content of static/map/features.json.
 * @param {string} folder the folder with the Natural Earth files
 */
export function buildFeatures(folder) {
	const read = (/** @type {string} */ name) =>
		JSON.parse(readFileSync(`${folder}/${name}.geojson`, 'utf8')).features;
	const isOnLand = landTester(JSON.parse(readFileSync('static/map/world.json', 'utf8')));
	/** @type {any[]} */
	const out = [];
	const add = (/** @type {string} */ k, /** @type {number} */ z, /** @type {any} */ geometry) =>
		out.push({ type: 'Feature', properties: { k, z }, geometry });

	// Rivers: scalerank 1 and 2 are the big rivers (z2). Rank 3 and 4 are smaller rivers (z3).
	for (const f of read('ne_50m_rivers_lake_centerlines')) {
		const z = f.properties.scalerank <= 2 ? 2 : f.properties.scalerank <= 4 ? 3 : 0;
		if (f.properties.featurecla !== 'River' || !z) continue;
		const lines = shrink(f.geometry, MIN_RIVER).map(([line]) => line);
		if (lines.length) add('river', z, { type: 'MultiLineString', coordinates: lines });
	}
	// Lakes: min_zoom 2 or less is a big lake (z2). Up to 4 is a smaller lake (z3).
	for (const f of read('ne_50m_lakes')) {
		const z = f.properties.min_zoom <= 2 ? 2 : f.properties.min_zoom <= 4 ? 3 : 0;
		const polygons = z ? shrink(f.geometry, MIN_LAKE) : [];
		if (polygons.length) add('lake', z, { type: 'MultiPolygon', coordinates: polygons });
	}
	// Cities: the large ones (z4). A city that falls in the sea moves to the nearest land, or goes away.
	for (const f of read('ne_50m_populated_places_simple')) {
		if (f.properties.featurecla === 'Scientific station' || f.properties.rank_max < MIN_CITY_RANK) continue;
		const [x, y] = f.geometry.coordinates;
		search: for (let r = 0; r <= CITY_MOVE; r += CITY_MOVE / 4) {
			for (let i = 0; i < (r ? 16 : 1); i++) {
				// The test uses the rounded point, because the file holds the rounded point.
				const point = /** @type {[number, number]} */ ([
					round(x + r * Math.cos((i * Math.PI) / 8), 2),
					round(y + r * Math.sin((i * Math.PI) / 8), 2)
				]);
				if (isOnLand(point)) {
					add('city', 4, { type: 'Point', coordinates: point });
					break search;
				}
			}
		}
	}
	// Groups of marks: the mountain ranges of Natural Earth, then the forests outside the ranges.
	const ranges = read('ne_50m_geography_regions_polys')
		.filter((f) => f.properties.FEATURECLA === 'Range/mtn')
		.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates));
	const peaks = fillMarks(ranges, MARK_SPACING.peak, isOnLand);
	const taken = new Set(peaks.map(({ point }) => point.join()));
	const forests = fillMarks(
		FOREST_REGIONS.map((ring) => [[...ring, ring[0]]]),
		MARK_SPACING.forest,
		(point) => !taken.has(point.join()) && isOnLand(point)
	);
	for (const [k, z, marks] of /** @type {const} */ ([
		['peak', 2, peaks],
		['forest', 3, forests]
	]))
		MARK_SPACING[k].forEach((_, l) => {
			const coordinates = marks.filter((m) => m.level === l).map((m) => m.point);
			out.push({ type: 'Feature', properties: { k, z, l }, geometry: { type: 'MultiPoint', coordinates } });
		});
	return { type: 'FeatureCollection', features: out };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const folder = process.argv[2];
	if (!folder) throw new Error('Give the folder of the Natural Earth files as the first argument.');
	const json = JSON.stringify(buildFeatures(folder));
	mkdirSync('static/map', { recursive: true });
	writeFileSync('static/map/features.json', json);
	console.log(
		`Wrote static/map/features.json: ${json.length} bytes, ${gzipSync(json).length} after gzip.`
	);
}
