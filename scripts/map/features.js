// Builds static/map/features.json: rivers, lakes, cities, mountains and forests for the zoomed globe.
// The game draws them as symbols. The data has no names.
// Usage: node scripts/map/features.js <folder of the Natural Earth files>
// The folder must hold these public domain files from Natural Earth (version 5, 50 m scale):
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_rivers_lake_centerlines.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_lakes.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_populated_places_simple.geojson
// The output is GeoJSON in [longitude, latitude]. The mountains and the forests are hand lists of points.
// Each feature has k (its kind) and z: the zoom, as a factor of the start zoom, from which the feature shows.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { feature } from 'topojson-client';
import { geoBounds, geoContains, geoDistance } from 'd3-geo';

/** A river or a lake whose box is smaller than this, in degrees, shows nothing. */
const MIN_RIVER = 1;
const MIN_LAKE = 0.5;
/** A line point goes away when it is nearer than this to the line of its neighbours, in degrees. */
const TOLERANCE = 0.02;
/** The smallest city rank (rank_max) that shows at z4. Rank 12 is approximately 1 million people. */
const MIN_CITY_RANK = 12;
/** Two marks of one layer must stay this far apart, in degrees, so that they do not overlap. */
const MIN_GAP = { peaks: 2, forests: 1.5 };
/** A city on the coast can fall in the sea of the simplified map. It moves to land up to this far, in degrees. */
const CITY_MOVE = 0.75;

/** Mountain ranges: points along each range, [longitude, latitude]. They show from zoom 2. */
// prettier-ignore
const PEAKS = [
	// Himalaya, Karakoram, Hindu Kush, Pamir
	[78, 32.5], [81.5, 30.4], [85, 28.3], [88.5, 27.9], [92, 28.1], [95.5, 28.6],
	[76.5, 35.9], [73.3, 36.6], [70.5, 35.4], [72.8, 38.9],
	// Tien Shan, Kunlun, Altai, Sayan, Khangai
	[74.5, 41.6], [79, 42.2], [83.5, 42.9], [87.5, 43.6],
	[82, 36.2], [88, 35.8], [94, 35.6], [99.5, 35.4],
	[86.5, 49.4], [91, 49.4], [96, 52.3], [99.5, 47.6],
	// China, Southeast Asia
	[98.5, 38.8], [99, 28.3], [102.5, 30.5], [108, 33.8], [113.5, 37.4], [121, 48.3], [106, 17.2],
	[94, 21.8], [101, -1.2], [98.5, 3.2], [114, 1.2], [137.5, -4.2], [143, -6], [147, -6.4],
	[120, -2], [121.2, 17], [110.5, -7.6], [121, 23.5],
	// Siberia and the Far East
	[59, 54.4], [59.5, 59.8], [60, 64.4], [65, 67.3], [95, 69], [101, 74.8],
	[113, 52.4], [128, 56.3], [136, 46.5], [137, 58.5], [129, 66.5], [143, 66.2], [153, 62.5], [165, 62],
	[158, 55.5], [165, 68.5],
	// Japan, Korea
	[137.8, 36.2], [141.3, 39.5], [143, 43.5], [128.5, 37.5],
	// Middle East
	[50, 31.8], [46.5, 34.3], [52, 36.2], [59, 37.4], [43.5, 42.8], [47.5, 41.8], [34, 37.2], [38.7, 40.6],
	[42.5, 19], [58.3, 23.5], [44.2, 14.4], [69.3, 30.2], [40.5, 38.2],
	// Europe
	[7.5, 46.2], [11, 46.6], [14, 47], [0.5, 42.7], [-4, 43], [-3.3, 37.1], [-5.4, 40.3], [13.4, 42.4],
	[17.7, 43.8], [24, 42.3], [20.5, 49.2], [25, 48.2], [25.4, 45.7],
	[7.7, 61.5], [13.2, 65.6], [17.5, 68.3], [-4.8, 57], [-18.5, 64.8], [9.2, 40.1], [8.8, 42.2],
	[-30, 70.5], [-62, 66.5],
	// Africa
	[-6.5, 31.5], [-2.5, 33.7], [4.5, 35.5], [8.5, 36.2], [5.5, 23.3], [17.5, 21], [38.5, 10.3],
	[37.5, 13.2], [40.6, 7], [37.3, -0.1], [37.35, -3.1], [29.9, 0.4], [34.5, -9.5], [29.5, -29.5],
	[20, -33.4], [16, -22.5], [9.2, 4.2], [8.5, 18.2], [24.3, 12.9], [12.5, 7], [47, -19],
	[36.5, 21.2], [33, -15], [30.5, -19.3], [28, -4], [17, -13], [-12, 11],
	// North America
	[-106, 39.5], [-109.5, 43], [-113, 46.5], [-117.5, 51.5], [-123, 55], [-128.5, 58.5], [-131, 63.5],
	[-152, 68.2], [-151, 63], [-141, 61], [-121.5, 46], [-119, 37.2], [-107, 27.2], [-104, 23],
	[-100.5, 24.8], [-103, 19.5], [-99.5, 17.5], [-91, 15.2], [-83.5, 9.6],
	[-80, 37.3], [-76, 41.5], [-83, 35.6], [-71.3, 44.3], [-63, 58.8], [-72, 67.5], [-78, 79.5],
	[-110.5, 38.7], [-114, 34.2],
	// South America
	[-75.5, 5.5], [-78.5, -1], [-77, -9], [-72, -15], [-68.5, -21], [-69.5, -28], [-70.2, -33],
	[-71, -40], [-72.8, -47], [-73.2, -51.5], [-71, 8.8], [-73.6, 10.8], [-62, 5.5], [-44, -21.5],
	[-50, -28.5], [-41.5, -12.5], [-66, -28], [-64.5, -37],
	// Oceania
	[146.2, -36.7], [151.2, -30.2], [145, -17.6], [148, -22.5], [146.5, -42], [138.8, -31.6],
	[117.5, -22.8], [127, -16.5], [133, -23.7], [170.5, -43.5], [175.5, -39.4], [168, -45.2]
];

/** Large forest regions: points inside them, [longitude, latitude]. They show from zoom 3. */
// prettier-ignore
const FORESTS = [
	// West Siberian and central Siberian taiga
	[62, 60.5], [69, 60.5], [77, 60.5], [85, 59.5], [66, 56.8], [90.5, 57], [105, 58.2],
	[95, 62.5], [109, 62.5],
	[92, 66.2], [108, 66.5], [123, 62.5],
	[121, 58.5], [128, 58.7], [135, 58.2], [120, 54.2], [134, 51.5], [134.5, 45.5],
	[143, 62.2], [158, 56.5], [143, 51],
	// European Russia, Finland, Sweden, Norway, Baltic states
	[42, 58.5], [37, 60.5], [34, 63.5], [50, 64.5], [56, 62], [64, 63.5],
	[53, 57], [38, 56.5], [27.5, 58.2], [24.5, 57.2], [23.5, 55], [28.5, 54.7],
	[26, 63.5], [25, 66], [23, 61.3], [16, 63.5], [14, 60.5],
	[18, 66.2], [20.5, 64.8], [15.5, 57.7], [10.5, 60.8], [7, 58.8], [11.5, 64.2],
	[28, 51.5], [23.8, 52.7], [30.5, 53],
	// Central and western Europe
	[8.2, 48.2], [13, 49.2], [11, 50.6], [-1, 44.2], [5.2, 49.8], [-2.6, 55.2], [-5.5, 43.1], [-4.4, 56.9],
	[24, 48.2], [25.5, 46.2], [20.5, 49.3], [17.7, 44.1], [24.6, 41.8], [21, 45], [13, 46.3], [35, 41.3],
	[42.5, 42.2], [53.5, 36.8],
	// Canada boreal forest and Alaska
	[-125, 55], [-120.5, 57.5], [-115, 56.5], [-105.5, 55.2], [-101.5, 54.5],
	[-95, 52], [-86, 49.7], [-84, 52.2], [-80, 49.2], [-73, 49.8],
	[-62, 53.8], [-66, 46.5], [-117, 61.5], [-134, 62.5], [-139, 64.5],
	[-150, 65], [-146.5, 63.5], [-133, 57.5], [-91, 56.5],
	[-117.5, 53.5],
	// United States and Mexico
	[-123.4, 47.3], [-123, 44.5], [-121.5, 48.6], [-114, 47.7], [-110.5, 44.5], [-94, 47.4],
	[-90, 46.4], [-86, 45], [-69, 45.5], [-74.2, 44], [-80.5, 38.6], [-83.5, 35.7], [-85, 31.8], [-89, 32.5],
	[-92.5, 31], [-92, 37], [-93.5, 34.7], [-120, 38.5], [-122.8, 40.8], [-111, 34.6], [-95, 31.2],
	[-83.5, 43.5], [-123.5, 43],
	[-106.5, 26.3], [-104, 23.7], [-98.5, 20.5], [-96, 17.2], [-92, 16.7], [-89.6, 17.2], [-87.2, 21],
	// Central America and the Caribbean
	[-85, 14.8], [-83.5, 9.6], [-80.5, 8.3], [-77.8, 7.8], [-72, 19],
	// Amazon basin and Guiana
	[-74, -0.5], [-70, 0.5], [-66, 1.5], [-62, 2.5], [-72, -4], [-68, -3.5], [-64, -3.5], [-60, -3], [-56, -3],
	[-52, -3.5], [-71, -8], [-67, -8], [-63, -8], [-59, -8], [-55, -8], [-51, -7], [-48.5, -4], [-47, -2],
	[-70, -11.5], [-65, -11], [-61, -11.5], [-57, -12], [-53, -11.5], [-67, -14.5], [-77, 5.5], [-75.5, 3],
	[-73, 3], [-78, -1.5], [-76, -5.5], [-74, -8], [-58.7, 5.2], [-55, 4], [-52.7, 3.7], [-62, 6],
	// Atlantic Forest, Chile and the Chaco
	[-40.5, -18], [-39.5, -14.5], [-43.5, -21.2], [-44.5, -22.8], [-48.2, -24.8], [-51, -27], [-54.5, -26.6],
	[-72.5, -39.5], [-72.2, -43], [-72.5, -45.5], [-71.5, -41], [-61, -24], [-60, -20.5], [-64.5, -23.5],
	[-58, -17], [-45, -18],
	// Congo Basin and Central Africa
	[16, 2.5], [20, 2.5], [24, 2.5], [28, 1.5], [17, -1.5], [21, -1.5], [25, -1.5], [29, -2.5], [19, -4.5],
	[23, -4.5], [26.5, -5.5], [14.5, 3.8], [12, 3.5], [11.5, -0.5], [15, 5.5], [19, 5.2], [23, 4.8], [27, 4.3],
	[12.5, 1.5],
	// West Africa and East Africa
	[-9.3, 8.4], [-9.4, 6.2], [-7.3, 5.9], [-1.8, 6.4], [8.7, 6.1], [5.5, 6.2], [-11.5, 8.5], [39.7, 6.7],
	[36, 7.4], [34.8, 0.3], [37, -6], [32, -9], [27, -11], [24.5, -13], [35, -15], [34.3, -18.6],
	[49, -17], [48.6, -14], [-5, 9], [3, 7.5], [30.5, 3], [31.5, -2.5], [37, -3.2],
	// Southern Asia
	[96.5, 26.5], [93.5, 22.8], [98.8, 14.5], [99.5, 18.5], [102.7, 19.7], [106.5, 16.5], [103.6, 12.2],
	[102, 5.3], [103.2, 14], [108, 12.5], [97.3, 3.6], [102.5, -2.2], [101.3, 0.3], [105, -3.8],
	[109.8, 1.3], [113, 0.5], [116, 2.2], [115.3, -1.5], [112, -1.5], [117.5, 0.6], [114.5, 3.5], [119.8, -1.3],
	[121, -2.6], [122.2, -4], [107, -7], [122.2, 16.8], [125.5, 8], [133.5, -1.4], [136.5, -4.1],
	[139, -5.2], [141.5, -4.5], [144.5, -6.3], [147.5, -6.5], [141.8, -7.4], [80.4, 6.4],
	[75.7, 12.3], [76.8, 10], [93.5, 25.7], [94.2, 27.3], [91.7, 26.3], [78.7, 22.5], [84.5, 20.7], [83, 18.5],
	[84, 28.2], [90.4, 27.4], [86.5, 24],
	// China, Korea, Japan
	[101.3, 22], [99.5, 26], [103.3, 30.5], [104.5, 32.8], [109.5, 19.2], [117.5, 26.5], [114, 25.5],
	[111, 27.6], [108, 33.7], [122, 51.5], [128, 42.8], [129, 48], [130.5, 45.5], [106, 26], [119, 29],
	[122, 46.5], [106.5, 23], [138, 36.5], [142.5, 44.7], [140.8, 40], [133, 33.8], [131, 32.4],
	[128.3, 37.6], [127.5, 35.5],
	// Australia, New Zealand and the Pacific
	[145.5, -42.5], [148.3, -36.6], [153, -28.2], [145.3, -16.4], [146.5, -19.2], [116, -34.5], [172, -43],
	[169.5, -43.7], [173.8, -41.2], [175.5, -39.8], [150, -33.5], [177.5, -38.5], [147, -38.5],
	[166, -21.5], [178, -17.8]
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
		const points = big ? simplify(outer).map(([x, y]) => [round(x), round(y)]) : [];
		const closed = geometry.type.includes('Polygon');
		return points.length >= (closed ? 4 : 2) ? [[points]] : [];
	});
}

/**
 * Checks that the marks of a layer are apart. Returns the pairs that are too near.
 * @param {[number, number][]} marks
 * @param {number} gap in degrees
 */
function nearPairs(marks, gap) {
	return marks.flatMap((a, i) =>
		marks
			.slice(i + 1)
			.filter((b) => (geoDistance(a, b) * 180) / Math.PI < gap)
			.map((b) => [a, b])
	);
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
	// The hand lists must be right: stop when a point is in the sea or two marks are too near.
	for (const [layer, list, k, z] of /** @type {const} */ ([
		['peaks', PEAKS, 'peak', 2],
		['forests', FORESTS, 'forest', 3]
	])) {
		const marks = /** @type {[number, number][]} */ (list);
		const sea = marks.filter((p) => !isOnLand(p));
		const near = nearPairs(marks, MIN_GAP[layer]);
		if (sea.length || near.length)
			throw new Error(
				`${layer}: ${sea.length} in the sea ${JSON.stringify(sea)}; ${near.length} too near ${JSON.stringify(near)}`
			);
		for (const p of marks) add(k, z, { type: 'Point', coordinates: p });
	}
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
