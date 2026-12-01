// Builds static/map/features.json: rivers, lakes, cities, mountains, forests and deserts for the zoomed globe.
// Also builds static/map/features-10m.json: more detailed rivers and lakes for the 10m country shapes (MapLibre zoom 4 and more),
// and static/map/start.json: the faint mountain marks of the start zoom (START_TOP).
// The game draws them as symbols. The data has no names.
// Usage: node scripts/map/features.js <folder of the Natural Earth files>
// The folder must hold these public domain files from Natural Earth (version 5, 50 m scale):
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_rivers_lake_centerlines.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_lakes.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_populated_places_simple.geojson
// and its subfolder "ten" must hold these files (10 m scale):
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_rivers_lake_centerlines.geojson
//   https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_lakes.geojson
// and its subfolder "terrain" must hold these public files (see terrain.js):
//   etopo/etopo1-0.1deg.asc: NOAA ETOPO1 elevation (public domain), every 0.1°:
//   https://coastwatch.pfeg.noaa.gov/erddap/griddap/etopo180.esriAscii?altitude%5B(-90):6:(90)%5D%5B(-180):6:(180)%5D
//   modis/igbp-2024-0.05deg.png: NASA MODIS land cover of 2024 (NASA GIBS), every 0.05°:
//   https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual&STYLES=&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=7200&HEIGHT=3600&FORMAT=image/png&TIME=2024-01-01
// The output is GeoJSON in [longitude, latitude]. Each feature has k (its kind) and z: the zoom, as a factor of the start zoom,
// from which the feature shows. Groups of marks show where the terrain data shows mountains, forest or desert, all over the world,
// but only in the large groups (FORMATION): the ranges, the large forests and the deserts. Each group feature also has l: its level. The marks of level l are MARK_SPACING[k][l] degrees apart. Each group feature
// also has b: the step in which its marks show (see MARK_STEPS). A forest feature also has t: its tree kind (pine,
// broadleaf or jungle). A lake also has r: the zoom factor from which its ripple line shows.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { feature } from 'topojson-client';
import { geoBounds, geoContains, geoDistance } from 'd3-geo';
import { MARK_FILE_FROM, MARK_FINE, MARK_GAP_PX, MARK_JITTER, MARK_MIN, MARK_SPACING, MARK_STEPS, MARK_THIN_FROM, RIPPLE_FACTORS } from '../../src/lib/game/marks.js';
import { desertTester, highTester, mountainTester, parseAsciiGrid, parseLandCover, treeTester } from './terrain.js';

/** On a phone, one degree is approximately this many pixels at the start zoom (zoom factor 1). */
const PHONE_PX = 3;
/** The ripple line of a lake shows when 2 × area / perimeter of the lake is at least this many pixels on a phone (see rippleFactor). */
const RIPPLE_WIDTH = 6;
/** A lake whose box is smaller than this, in degrees, shows nothing. A river piece this small stays only as a link between two others. */
const MIN_RIVER = 1;
const MIN_LAKE = 0.5;
/** A river piece shorter than this, in degrees, stays only when it joins a river, a lake or the coast. The same for the 10m rivers. */
const SHORT_RIVER = 3;
const SHORT_RIVER_10M = 1;
/** A line point goes away when it is nearer than this to the line of its neighbours, in degrees. */
const TOLERANCE = 0.02;
/** The same for the 10m rivers. */
const TOLERANCE_10M = 0.005;
/** The same for the 10m lakes. Shore detail smaller than this makes the ripple line zigzag across the edge of the lake. */
const TOLERANCE_10M_LAKE = 0.0125;
/** A group of marks with fewer marks than this does not show (owner request, 2026-11-29: no single marks). */
export const MIN_GROUP = 3;
/**
 * The start marks (owner request, 2026-11-29): faint mountain marks of the highest and biggest ranges at the start zoom,
 * from static/map/start.json. A start mark needs land at least START_TOP metres high near it.
 */
const START_TOP = 2500;
/** The start marks are at least this far apart, in degrees (approximately 12 pixels on a phone at the start zoom). */
export const START_GAP = 4;
/** A group of start marks smaller than this does not show, so only the biggest ranges show. */
export const START_GROUP = 6;
/**
 * A group of marks is a formation when it has at least this many marks of all levels (tiered). It shows with its levels (owner
 * request, 2026-11-29: marks only where the mountain range, the forest or the desert is). The smaller groups show only at deep
 * zoom (TIERS).
 */
export const FORMATION = { peak: 20, forest: 30, dune: 30 };
/**
 * FORMATION and the tiers count the marks at the density of the 0.5625° level. The groups count on the finest grid, which has
 * 16 times as many points (two more levels, item K).
 */
const GROUP_SCALE = 4 ** (MARK_SPACING.peak.length - 3);
/** The smaller groups (item K, owner picks D2, 2026-12-01): a group with at least `least` marks shows from the zoom factor `z`. */
const TIERS = [
	{ least: 8, z: 4 },
	{ least: MIN_GROUP, z: 16 }
];

/**
 * The zoom factor from which a group of marks shows: 0 for a formation (it shows with its levels, as before), 4 or 16 for a
 * smaller group (TIERS), null for a group too small to show.
 * @param {number} size the marks of the group on the finest grid
 * @param {number} formation the least size of a formation of the kind (FORMATION)
 * @param {boolean} [stays] the group has a mark on high land (FORMATION_TOP)
 * @returns {number | null}
 */
export function groupZoom(size, formation, stays = false) {
	if (stays || size >= formation * GROUP_SCALE) return 0;
	return TIERS.find((t) => size >= t.least * GROUP_SCALE)?.z ?? null;
}

/**
 * The level of a mark of a group that shows from the zoom factor `zoom` (groupZoom): its own level, or the first level that
 * starts to show at that zoom on a phone (MARK_GAP_PX), so the map needs no layers of its own for the smaller groups.
 * @param {'peak' | 'forest' | 'dune'} k
 * @param {number} zoom
 * @param {number} level the level of the mark on the grid
 */
export function tierLevel(k, zoom, level) {
	const spacing = MARK_SPACING[k];
	const from = spacing.findIndex((d) => MARK_GAP_PX[k] / (d * MARK_MIN * PHONE_PX) >= zoom);
	return Math.max(level, from < 0 ? spacing.length - 1 : from);
}

/** A smaller group of mountain marks stays when land near one of its marks is at least this high, in metres (Japan, Taiwan). */
const FORMATION_TOP = 2000;
/** No mark goes south of this latitude: Antarctica is plain land (owner decision, 2026-11-29). */
const PLAIN_SOUTH = -60;
/** The smallest city rank (rank_max) that shows at z4. Rank 12 is approximately 1 million people. */
const MIN_CITY_RANK = 12;
/** A city on the coast can fall in the sea of the simplified map. It moves to land up to this far, in degrees. */
const CITY_MOVE = 0.75;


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
 * Removes the points that are nearer than `tolerance` degrees to the line of their neighbours (Douglas-Peucker).
 * @param {number[][]} points
 * @param {number} tolerance
 * @returns {number[][]}
 */
export function simplify(points, tolerance) {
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
	if (far <= tolerance) return [a, b];
	return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

const round = (/** @type {number} */ n, digits = 3) => Math.round(n * 10 ** digits) / 10 ** digits;

/**
 * The lines of a geometry, simplified and rounded. A line with a box smaller than `minSize` goes away.
 * A polygon keeps only its outer rings: it gives an empty list when its outer ring goes away.
 * @param {any} geometry a LineString, MultiLineString, Polygon or MultiPolygon
 * @param {number} minSize
 * @param {number} tolerance see simplify
 * @param {number} digits the decimals of each coordinate
 * @returns {number[][][][]} polygons (or lines) as lists of rings
 */
function shrink(geometry, minSize, tolerance = TOLERANCE, digits = 2) {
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
		const points = big ? simplify(outer, tolerance).map(([x, y]) => [round(x, digits), round(y, digits)]) : [];
		const closed = geometry.type.includes('Polygon');
		return points.length >= (closed ? 4 : 2) ? [[points]] : [];
	});
}

/** The grids that icosahedronGrid made, by steps: the build and the tests use the same grid many times. */
const GRIDS = new Map();

/**
 * The points of a subdivided icosahedron on the globe, [longitude, latitude], with the step that made each one.
 * Each step keeps the old points and adds a point in the middle of each edge, so the spacing halves.
 * @param {number} steps
 * @returns {{ point: [number, number], step: number }[]}
 */
function icosahedronGrid(steps) {
	if (!GRIDS.has(steps)) GRIDS.set(steps, makeGrid(steps));
	return GRIDS.get(steps);
}

/** @param {number} steps */
function makeGrid(steps) {
	const t = (1 + Math.sqrt(5)) / 2;
	const unit = (/** @type {number[]} */ p) => p.map((x) => x / Math.hypot(...p));
	// prettier-ignore
	const points = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
	const made = points.map(() => 0);
	// prettier-ignore
	let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
	for (let step = 1; step <= steps; step++) {
		/** @type {Map<number, number>} */
		const middles = new Map();
		const middle = (/** @type {number} */ a, /** @type {number} */ b) => {
			// A number key: a grid of 9 steps has 2.6 million points, fewer than 2^22.
			const key = a < b ? a * 2 ** 22 + b : b * 2 ** 22 + a;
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

/** The box [west, south, east, north] of a ring. */
function boxOf(/** @type {number[][]} */ ring) {
	const xs = ring.map(([x]) => x);
	const ys = ring.map(([, y]) => y);
	return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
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

/** A fixed random number from 0 to 1 for each whole number (the end mix of MurmurHash3), so each build gives the same marks. */
function hash(/** @type {number} */ n) {
	let h = Math.imul(n ^ (n >>> 16), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/**
 * Fills shapes with marks on one grid for the whole globe (a subdivided icosahedron), so that shapes side by side
 * do not put marks too near. The marks of level l and the levels before it are approximately spacing[l] degrees apart.
 * @param {number[][][][]} shapes polygons as lists of rings [longitude, latitude]: the outer ring first, then the holes
 * @param {number[]} spacing the spacing of each level in degrees, coarse to fine: 36 / 2^n degrees, each half of the one before.
 * @param {(point: [number, number]) => boolean} keep a test for each point inside a shape
 * @param {number} jitter each point moves off the grid by up to this part of the finest spacing, north-south and east-west.
 *   The move of a grid point is the same in each call, so two calls still put their marks on the same points.
 * @param {number} [coarse] the levels before this one move by up to `jitter` of spacing[coarse - 1] (D2 option B: as in 0.7,
 *   where level 2 was the finest). A mark of a finer level that comes too near one of them goes away: nearer than two marks
 *   of its own level can come.
 * @returns {{ point: [number, number], level: number, seed: number }[]} seed: a fixed random number from 0 to 1 for each grid point
 */
export function fillMarks(shapes, spacing, keep, jitter = 0, coarse = spacing.length) {
	// The edges of the grid after s steps are 36 / 2^(s - 1) degrees long (median).
	const steps = Math.round(1 + Math.log2(36 / spacing[spacing.length - 1]));
	if (spacing.some((d, i) => Math.abs(d - 36 / 2 ** (steps - spacing.length + i)) > 1e-9))
		throw new Error(`The spacing ${spacing.join(', ')} does not match the grid: use 36 / 2^n degrees, each half of the one before.`);
	const boxes = shapes.map((rings) => ({ rings, box: boxOf(rings[0]) }));
	const marks = icosahedronGrid(steps).flatMap(({ point: [gx, gy], step }, i) => {
		const level = Math.max(0, step - (steps - spacing.length + 1));
		const shift = jitter * spacing[level < coarse ? coarse - 1 : spacing.length - 1];
		// An east-west move of one degree is shorter near the poles, so it grows by 1 / cos(latitude).
		const x = gx + (shift * (2 * hash(2 * i) - 1)) / Math.max(0.05, Math.cos((gy * Math.PI) / 180));
		const y = gy + shift * (2 * hash(2 * i + 1) - 1);
		const point = [x, y];
		const inside = boxes.some(
			({ rings, box: [x0, y0, x1, y1] }) =>
				x >= x0 && x <= x1 && y >= y0 && y <= y1 && inRing(point, rings[0]) && !rings.slice(1).some((hole) => inRing(point, hole))
		);
		const rounded = /** @type {[number, number]} */ ([round(x, 2), round(y, 2)]);
		if (!inside || !keep(rounded)) return [];
		return [{ point: rounded, level, seed: hash(i + 1e6) }];
	});
	if (coarse >= spacing.length) return marks;
	// The coarse marks in cells of their spacing, so each finer mark looks only at the cells round it.
	const cell = spacing[coarse - 1];
	/** @type {Map<string, [number, number][]>} */
	const cells = new Map();
	for (const { point, level } of marks) {
		if (level >= coarse) continue;
		const key = `${Math.floor(point[0] / cell)},${Math.floor(point[1] / cell)}`;
		cells.set(key, [...(cells.get(key) ?? []), point]);
	}
	return marks.filter(({ point, level }) => {
		if (level < coarse) return true;
		const least = (((MARK_MIN * spacing[level] - 2 * Math.SQRT2 * jitter * spacing[spacing.length - 1]) * Math.PI) / 180);
		const [cx, cy] = [Math.floor(point[0] / cell), Math.floor(point[1] / cell)];
		// Near the poles, one cell of distance covers more cells of longitude.
		const wide = Math.ceil(1 / Math.cos((Math.min(89, Math.abs(point[1]) + cell) * Math.PI) / 180));
		for (let dx = -wide; dx <= wide; dx++)
			for (let dy = -1; dy <= 1; dy++) for (const other of cells.get(`${cx + dx},${cy + dy}`) ?? []) if (geoDistance(point, other) < least) return false;
		return true;
	});
}

/**
 * The spacing of each level of a group for its groups (grouped). The levels from MARK_THIN_FROM keep only MARK_FINE of their
 * marks, so their marks are further apart: d / √MARK_FINE.
 * @param {'peak' | 'forest' | 'dune'} k
 */
export function groupSpacing(k) {
	return MARK_SPACING[k].map((d, l) => (l >= MARK_THIN_FROM ? d / Math.sqrt(MARK_FINE[k]) : d));
}

/** The whole world as one shape for fillMarks. */
const WORLD = [[[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]]];

/**
 * The group of each point: two points are in one group when they are nearer than `near` degrees on the ground.
 * shortcut: two points on each side of the 180° line are not in one group; there are few marks there.
 * @param {number[][]} points [longitude, latitude]
 * @param {number} near
 * @returns {number[]} for each point, the index of one point of its group: the same for all points of a group
 */
function linked(points, near) {
	/** @type {Map<string, number[]>} */
	const cells = new Map();
	const cellOf = (/** @type {number[]} */ [x, y]) => [Math.floor(x / near), Math.floor(y / near)];
	points.forEach((p, i) => {
		const key = cellOf(p).join();
		cells.set(key, [...(cells.get(key) ?? []), i]);
	});
	const group = points.map((_, i) => i);
	const find = (/** @type {number} */ i) => {
		while (group[i] !== i) i = group[i] = group[group[i]];
		return i;
	};
	points.forEach(([x, y], i) => {
		const [cx, cy] = cellOf([x, y]);
		// A degree of longitude is shorter away from the equator, so the search goes over more cells east and west.
		const reach = Math.ceil(1 / Math.max(0.1, Math.cos((y * Math.PI) / 180)));
		for (let dx = -reach; dx <= reach; dx++)
			for (let dy = -1; dy <= 1; dy++)
				for (const j of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
					const [u, v] = points[j];
					if (j > i && Math.hypot((u - x) * Math.cos((((y + v) / 2) * Math.PI) / 180), v - y) < near) group[find(j)] = find(i);
				}
	});
	return group.map((_, i) => find(i));
}

/** The number of points in each group of linked(). */
function sizesOf(/** @type {number[]} */ group) {
	/** @type {Map<number, number>} */
	const sizes = new Map();
	for (const g of group) sizes.set(g, (sizes.get(g) ?? 0) + 1);
	return sizes;
}

/**
 * Leaves out the small groups of marks, so single marks do not show (owner request, 2026-11-29). At each level, the marks
 * that show there (this level and the coarser ones) make groups: two marks are in one group when they are nearer than 1.5
 * grid steps of the level. From the finest level to the coarsest, the marks of a group smaller than MIN_GROUP wait for the
 * next finer level, where finer marks join them. At the finest level they go. A mark that waits stays in the finer levels,
 * so their groups do not change.
 * @template {{ point: number[], level: number }} M
 * @param {M[]} marks
 * @param {number[]} spacing the spacing of each level in degrees
 * @param {number} least the smallest group that shows
 * @returns {M[]}
 */
export function grouped(marks, spacing, least = MIN_GROUP) {
	let out = marks;
	for (let level = spacing.length - 1; level >= 0; level--) {
		const shown = out.filter((m) => m.level <= level);
		const group = linked(
			shown.map((m) => m.point),
			1.5 * spacing[level]
		);
		const sizes = sizesOf(group);
		const small = new Set(shown.filter((_, i) => /** @type {number} */ (sizes.get(group[i])) < least));
		out = out.flatMap((m) => (!small.has(m) ? [m] : level + 1 < spacing.length ? [{ ...m, level: level + 1 }] : []));
	}
	return out;
}

/**
 * Gives each mark the zoom factor from which its group shows (groupZoom), and leaves out the groups that are too small. Two
 * marks are in one group when they are nearer than 1.5 grid steps of the finest level. So the large groups show where the
 * mountain range, the forest or the desert is (owner request, 2026-11-29), and the smaller groups show only at deep zoom (D2).
 * @template {{ point: number[] }} M
 * @param {M[]} marks
 * @param {number} spacing the finest spacing of the marks in degrees
 * @param {number} formation see groupZoom
 * @param {(point: [number, number]) => boolean} [stays] a group with a mark that passes this test is a formation
 * @returns {(M & { zoom: number })[]}
 */
export function tiered(marks, spacing, formation, stays = () => false) {
	const group = linked(
		marks.map((m) => m.point),
		1.5 * spacing
	);
	const sizes = sizesOf(group);
	const high = new Set(group.filter((_, i) => stays(/** @type {[number, number]} */ (marks[i].point))));
	return marks.flatMap((m, i) => {
		const zoom = groupZoom(/** @type {number} */ (sizes.get(group[i])), formation, high.has(group[i]));
		return zoom === null ? [] : [{ ...m, zoom }];
	});
}

/**
 * The zoom factor from which a lake shows its ripple line: the first of RIPPLE_FACTORS, and not less than z, at which
 * 2 × area / perimeter of the lake is RIPPLE_WIDTH pixels on a phone. This measure is half the width of a round lake and
 * the width of a long lake. Narrow arms and a jagged shore make the perimeter long, so they also give a later factor.
 * @param {number[][][][]} polygons the polygons of the lake, as lists of rings [longitude, latitude]
 * @param {number} z the zoom factor from which the lake shows
 */
function rippleFactor(polygons, z) {
	let [area, perimeter] = [0, 0];
	for (const [ring] of polygons) {
		// A degree of longitude is shorter away from the equator.
		const k = Math.cos((ring[0][1] * Math.PI) / 180);
		let twice = 0;
		ring.forEach(([x, y], i) => {
			const [u, v] = ring[(i + 1) % ring.length];
			twice += (x * v - u * y) * k;
			perimeter += Math.hypot((u - x) * k, v - y);
		});
		area += Math.abs(twice) / 2;
	}
	const need = RIPPLE_WIDTH / (PHONE_PX * ((2 * area) / perimeter));
	return RIPPLE_FACTORS.find((f) => f >= Math.max(z, need)) ?? RIPPLE_FACTORS[RIPPLE_FACTORS.length - 1];
}

/** The features of one Natural Earth folder, by file name. */
const reader = (/** @type {string} */ folder) => (/** @type {string} */ name) =>
	/** @type {any[]} */ (JSON.parse(readFileSync(`${folder}/${name}.geojson`, 'utf8')).features);

/** A feature of the output: k is its kind, z the zoom factor from which it shows. */
const entry = (/** @type {string} */ k, /** @type {number} */ z, /** @type {any} */ geometry) => ({ type: 'Feature', properties: { k, z }, geometry });

/** The length of a line in degrees (flat, on longitude and latitude). */
const lengthOf = (/** @type {number[][]} */ line) => line.slice(1).reduce((n, [x, y], i) => n + Math.hypot(x - line[i][0], y - line[i][1]), 0);

/** The distance in degrees from a point to a line (flat, on longitude and latitude: good enough for short distances). */
function toLine(/** @type {number[]} */ [x, y], /** @type {number[][]} */ line) {
	let best = Infinity;
	for (let i = 0; i < line.length; i++) {
		const [[ax, ay], [bx, by]] = [line[i], line[Math.min(i + 1, line.length - 1)]];
		const length = (bx - ax) ** 2 + (by - ay) ** 2;
		const t = length ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
		best = Math.min(best, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
	}
	return best;
}

/** A river end this near another river, a lake or the coast joins it, in degrees. */
const JOIN = 0.05;

/**
 * The rivers and the lakes of one scale of Natural Earth.
 * The rivers keep their lake centerlines where the map draws no lake (for example the Nile in Lake Nasser), so they do not
 * break, and they stop at the shore of each lake of the map. A small piece stays only as a link between two others, and a
 * short piece that joins nothing goes away (owner review, 2026-11-29). A piece joins a river or a lake that shows from the
 * same zoom or before, or the coast.
 * @param {(name: string) => any[]} read
 * @param {'50m' | '10m'} scale
 * @param {(point: [number, number]) => boolean} isOnLand
 * @param {{ small: number, short: number, tolerance: number, digits: number, lakeTolerance: number }} sizes small: a piece with
 *   a box smaller than this, in degrees, must link two others. short: a shorter piece must join something. tolerance and
 *   lakeTolerance: see simplify. digits: the decimals of each coordinate.
 */
function waters(read, scale, isOnLand, { small, short, tolerance, digits, lakeTolerance }) {
	const out = [];
	// Lakes: min_zoom 2 or less is a big lake (z2). Up to 4 is a smaller lake (z3).
	/** @type {{ polygons: number[][][][], z: number }[]} */
	const drawn = [];
	for (const f of read(`ne_${scale}_lakes`)) {
		const z = f.properties.min_zoom <= 2 ? 2 : f.properties.min_zoom <= 4 ? 3 : 0;
		const polygons = z ? shrink(f.geometry, MIN_LAKE, lakeTolerance, digits) : [];
		if (polygons.length) drawn.push({ polygons, z });
	}
	const lakes = drawn.flatMap((lake) => lake.polygons.map(([ring]) => ({ ring, lake, box: boxOf(ring) })));
	const inLake = (/** @type {number[]} */ point) =>
		lakes.find(({ ring, box: [x0, y0, x1, y1] }) => point[0] >= x0 && point[0] <= x1 && point[1] >= y0 && point[1] <= y1 && inRing(point, ring));
	/** The point where the line from a to b crosses the edge of a lake, nearest to a. */
	const crossing = (/** @type {number[]} */ a, /** @type {number[]} */ b) => {
		let [best, at] = [Infinity, /** @type {number[] | null} */ (null)];
		for (const { ring } of lakes)
			for (let i = 0; i < ring.length - 1; i++) {
				const [[cx, cy], [dx, dy]] = [ring[i], ring[i + 1]];
				const d = (b[0] - a[0]) * (dy - cy) - (b[1] - a[1]) * (dx - cx);
				if (!d) continue;
				const t = ((cx - a[0]) * (dy - cy) - (cy - a[1]) * (dx - cx)) / d;
				const u = ((cx - a[0]) * (b[1] - a[1]) - (cy - a[1]) * (b[0] - a[0])) / d;
				if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && t < best) [best, at] = [t, [round(a[0] + t * (b[0] - a[0]), digits), round(a[1] + t * (b[1] - a[1]), digits)]];
			}
		return at;
	};
	// Rivers: scalerank 1 and 2 are the big rivers (z2). Rank 3 and 4 are smaller rivers (z3). The lake centerlines join the
	// parts of a river where the map draws no lake (for example the Nile in Lake Nasser).
	/** @type {{ line: number[][], z: number, box: number[], from: number }[]} */
	let lines = [];
	read(`ne_${scale}_rivers_lake_centerlines`).forEach((f, from) => {
		const z = f.properties.scalerank <= 2 ? 2 : f.properties.scalerank <= 4 ? 3 : 0;
		if (!z || !['River', 'Lake Centerline'].includes(f.properties.featurecla)) return;
		for (const [line] of shrink(f.geometry, 0, tolerance, digits)) {
			// The river stops at the shore of each lake of the map, and the lake shows from the zoom of the river.
			/** @type {number[][]} */
			let piece = [];
			line.forEach((point, i) => {
				const lake = inLake(point);
				if (lake) lake.lake.z = Math.min(lake.lake.z, z);
				if (i && !lake !== !inLake(line[i - 1])) {
					const edge = crossing(line[i - 1], point) ?? (lake ? line[i - 1] : point);
					if (lake) {
						if (piece.length) lines.push({ line: [...piece, edge], z, box: boxOf([...piece, edge]), from });
						piece = [];
					} else piece = [edge];
				}
				if (!lake) piece.push(point);
			});
			if (piece.length >= 2) lines.push({ line: piece, z, box: boxOf(piece), from });
		}
	});
	for (const { polygons, z } of drawn) {
		const lake = entry('lake', z, { type: 'MultiPolygon', coordinates: polygons });
		out.push({ ...lake, properties: { ...lake.properties, r: rippleFactor(polygons, z) } });
	}
	/** @type {Map<string, boolean>} */
	const coast = new Map();
	const atCoast = (/** @type {number[]} */ [x, y]) => {
		const key = `${x},${y}`;
		if (!coast.has(key))
			coast.set(key, [[0, 0], ...Array.from({ length: 8 }, (_, i) => [0.1 * Math.cos((i * Math.PI) / 4), 0.1 * Math.sin((i * Math.PI) / 4)])].some(([dx, dy]) => !isOnLand([x + dx, y + dy])));
		return /** @type {boolean} */ (coast.get(key));
	};
	const near = (/** @type {number[]} */ [x, y], /** @type {number[]} */ [x0, y0, x1, y1]) => x >= x0 - JOIN && x <= x1 + JOIN && y >= y0 - JOIN && y <= y1 + JOIN;
	const lakeAt = (/** @type {number[]} */ end, /** @type {(typeof lines)[number]} */ self) =>
		lakes.find((l) => l.lake.z <= self.z && near(end, l.box) && (inRing(end, l.ring) || toLine(end, l.ring) < JOIN));
	const joins = (/** @type {number[]} */ end, /** @type {(typeof lines)[number]} */ self) =>
		lines.some((r) => r !== self && r.z <= self.z && near(end, r.box) && toLine(end, r.line) < JOIN) || !!lakeAt(end, self) || atCoast(end);
	// Each removal can leave another piece alone, so the test repeats until no piece goes away.
	for (let count = 0; count !== lines.length; ) {
		count = lines.length;
		lines = lines.filter((r) => {
			const [start, end] = [joins(r.line[0], r), joins(r.line[r.line.length - 1], r)];
			if (Math.max(r.box[2] - r.box[0], r.box[3] - r.box[1]) < small && !(start && end)) return false;
			// A short piece with both ends on the same lake is a hair on the lake edge (review, 2026-11-29).
			const lake = lengthOf(r.line) < short && lakeAt(r.line[0], r);
			if (lake && lake === lakeAt(r.line[r.line.length - 1], r)) return false;
			return lengthOf(r.line) >= short || start || end;
		});
	}
	// One feature for each river of Natural Earth, with the pieces that stay.
	/** @type {Map<number, (typeof lines)[number][]>} */
	const rivers = new Map();
	for (const r of lines) rivers.set(r.from, [...(rivers.get(r.from) ?? []), r]);
	for (const pieces of rivers.values()) out.push(entry('river', pieces[0].z, { type: 'MultiLineString', coordinates: pieces.map((r) => r.line) }));
	return out;
}

/**
 * Builds the content of static/map/features-10m.json: the rivers and lakes of the 10 m scale, for MapLibre zoom 4 and more.
 * The rivers keep all their parts, so that they join at this zoom.
 * @param {string} folder the folder with the Natural Earth files
 */
export function buildDetail(folder) {
	const isOnLand = landTester(JSON.parse(readFileSync('static/map/world.json', 'utf8')));
	const sizes = { small: 0, short: SHORT_RIVER_10M, tolerance: TOLERANCE_10M, digits: 3, lakeTolerance: TOLERANCE_10M_LAKE };
	return { type: 'FeatureCollection', features: waters(reader(`${folder}/ten`), '10m', isOnLand, sizes) };
}

/**
 * Builds the content of static/map/features.json (features) and of static/map/start.json (start).
 * @param {string} folder the folder with the Natural Earth files
 * @param {{ features: any[] }} detail the content of static/map/features-10m.json: no mark goes in its lakes either
 */
export function buildFeatures(folder, detail = buildDetail(folder)) {
	const read = reader(folder);
	const isOnLand = landTester(JSON.parse(readFileSync('static/map/world.json', 'utf8')));
	/** @type {any[]} */
	const out = waters(read, '50m', isOnLand, { small: MIN_RIVER, short: SHORT_RIVER, tolerance: TOLERANCE, digits: 2, lakeTolerance: TOLERANCE });
	const add = (/** @type {string} */ k, /** @type {number} */ z, /** @type {any} */ geometry) => out.push(entry(k, z, geometry));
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
	// Groups of marks: the mountains, then the forests and the deserts outside the mountain marks, on one grid over the whole world. A
	// mark goes only where the terrain data shows mountains, forest or desert. No mark goes in a lake of this file or of the 10m file, because the land of
	// the base map includes the lakes. Islands in these lakes and the smaller lakes can have marks.
	const elevation = parseAsciiGrid(readFileSync(`${folder}/terrain/etopo/etopo1-0.1deg.asc`, 'utf8'));
	const isMountain = mountainTester(elevation);
	const cover = parseLandCover(readFileSync(`${folder}/terrain/modis/igbp-2024-0.05deg.png`));
	const lakes = [...out, ...detail.features]
		.filter((f) => f.properties.k === 'lake')
		.flatMap((f) => f.geometry.coordinates.map((/** @type {number[][][]} */ [ring]) => ({ ring, box: boxOf(ring) })));
	const isDry = (/** @type {[number, number]} */ point) =>
		point[1] > PLAIN_SOUTH &&
		isOnLand(point) && !lakes.some(({ ring, box: [x0, y0, x1, y1] }) => point[0] >= x0 && point[0] <= x1 && point[1] >= y0 && point[1] <= y1 && inRing(point, ring));
	/**
	 * Keeps MARK_FINE of the marks of the grid levels from MARK_THIN_FROM of a group, at random. The seed below the step
	 * (MARK_STEPS) of a mark is a second random number. Then the groups that got too small go (grouped).
	 * @template {{ point: number[], level: number, grid: number, seed: number }} M
	 */
	const thinned = (/** @type {M[]} */ marks, /** @type {'peak' | 'forest' | 'dune'} */ k) =>
		grouped(
			marks.filter((m) => m.grid < MARK_THIN_FROM || (m.seed * MARK_STEPS) % 1 < MARK_FINE[k]),
			groupSpacing(k)
		);
	/**
	 * The marks of a kind that are in a group large enough to show, each with its zoom (tiered). A mark of a smaller group goes
	 * on the level that shows from that zoom (tierLevel) before the groups of each level form (grouped). grid: its level on the grid.
	 */
	const formed = (/** @type {'peak' | 'forest' | 'dune'} */ k, /** @type {(point: [number, number]) => boolean} */ keep, stays = () => false) =>
		tiered(fillMarks([WORLD], MARK_SPACING[k], keep, MARK_JITTER, MARK_FILE_FROM), MARK_SPACING[k][MARK_SPACING[k].length - 1], FORMATION[k], stays).map((m) => ({
			...m,
			grid: m.level,
			level: tierLevel(k, m.zoom, m.level)
		}));
	const mountains = grouped(
		formed('peak', (point) => isMountain(point) && isDry(point), highTester(elevation, FORMATION_TOP)),
		MARK_SPACING.peak
	);
	// All mountain points of the formations stay taken, also the ones that the thinning leaves out: no tree or dune goes
	// between the mountain marks.
	const taken = new Set(mountains.map(({ point }) => point.join()));
	const peaks = thinned(mountains, 'peak');
	/** The levels from MARK_FILE_FROM: they load only after a zoom-in (features-fine.json). */
	/** @type {any[]} */
	const fine = [];
	/** One feature for each zoom, level and step of the marks. The feature of a smaller group has the zoom of the group as z. */
	const addMarks = (/** @type {{ point: number[], level: number, seed: number, zoom: number }[]} */ marks, /** @type {{ k: 'peak' | 'forest' | 'dune', z: number, t?: string }} */ properties) =>
		[0, ...TIERS.map((t) => t.z)].forEach((zoom) =>
			MARK_SPACING[properties.k].forEach((_, l) => {
				for (let b = 0; b < MARK_STEPS; b++) {
					const coordinates = marks
						.filter((m) => m.zoom === zoom && m.level === l && Math.floor(m.seed * MARK_STEPS) === b)
						.map((m) => m.point);
					if (!coordinates.length && zoom) continue;
					(l < MARK_FILE_FROM ? out : fine).push({ type: 'Feature', properties: { ...properties, z: zoom || properties.z, l, b }, geometry: { type: 'MultiPoint', coordinates } });
				}
			})
		);
	addMarks(peaks, /** @type {const} */ ({ k: 'peak', z: 2 }));
	// The start marks: the high mountain marks, the coarse levels first, each at least START_GAP from the marks before it.
	const isHigh = highTester(elevation, START_TOP);
	/** @type {typeof peaks} */
	const picked = [];
	// Only the marks of the formations in features.json, as before the fine levels (item K).
	for (const m of peaks.filter((p) => !p.zoom && p.level < MARK_FILE_FROM).sort((a, b) => a.level - b.level || a.seed - b.seed))
		if (isHigh(/** @type {[number, number]} */ (m.point)) && picked.every((p) => (geoDistance(/** @type {[number, number]} */ (p.point), /** @type {[number, number]} */ (m.point)) * 180) / Math.PI >= START_GAP))
			picked.push(m);
	const start = grouped(picked.map((m) => ({ ...m, level: 0 })), [START_GAP], START_GROUP).map((m) => m.point);
	// All trees make the groups together. Each tree has the kind of the forest at its place.
	const treeKind = treeTester(cover);
	/** @type {Map<string, string>} */
	const kinds = new Map();
	const isTree = (/** @type {[number, number]} */ point) => {
		const t = !taken.has(point.join()) && isDry(point) && treeKind(point);
		if (t) kinds.set(point.join(), t);
		return !!t;
	};
	const trees = thinned(formed('forest', isTree), 'forest');
	for (const t of /** @type {const} */ (['pine', 'broadleaf', 'jungle']))
		addMarks(
			trees.filter((m) => kinds.get(m.point.join()) === t),
			/** @type {const} */ ({ k: 'forest', z: 3, t })
		);
	const isDesert = desertTester(cover, elevation);
	const isDune = (/** @type {[number, number]} */ point) => !taken.has(point.join()) && isDry(point) && isDesert(point);
	const dunes = thinned(formed('dune', isDune), 'dune');
	addMarks(dunes, /** @type {const} */ ({ k: 'dune', z: 3 }));
	return {
		features: { type: 'FeatureCollection', features: out },
		fine: { type: 'FeatureCollection', features: fine },
		start: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { k: 'peak' }, geometry: { type: 'MultiPoint', coordinates: start } }] }
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const folder = process.argv[2];
	if (!folder) throw new Error('Give the folder of the Natural Earth files as the first argument.');
	mkdirSync('static/map', { recursive: true });
	const detail = buildDetail(folder);
	const { features, fine, start } = buildFeatures(folder, detail);
	for (const [file, content] of [
		['static/map/features.json', features],
		['static/map/features-fine.json', fine],
		['static/map/features-10m.json', detail],
		['static/map/start.json', start]
	]) {
		const json = JSON.stringify(content);
		writeFileSync(file, json);
		console.log(`Wrote ${file}: ${json.length} bytes, ${gzipSync(json).length} after gzip.`);
	}
}
