import { readFileSync } from 'node:fs';
import { feature, mergeArcs, quantize } from 'topojson-client';
import { presimplify, simplify, sphericalTriangleArea } from 'topojson-simplify';
import { geoArea, geoCentroid, geoContains, geoNaturalEarth1, geoPath } from 'd3-geo';
import { mapFeature } from './mapping.js';

/** A country whose largest part is smaller than this on the old flat map (Natural Earth projection, 1000 units wide) gets a dot. */
const DOT_SIZE = 8;
/**
 * Places [longitude, latitude] for the dots of countries that have no shape in the data.
 * @type {Record<string, [number, number]>}
 */
const DOT_PLACES = { TUV: [179.2, -8.5] };
/** Simplification of the base map: a point goes away when its triangle is smaller than this, in steradians. */
const MIN_WEIGHT = 1e-6;
/** The base map keeps 1e5 steps in each direction (approximately 400 m). */
const QUANTIZATION = 1e5;
/** A place in Crimea [longitude, latitude]. */
const SIMFEROPOL = [34.1, 44.95];

/** @param {any} g a Polygon or MultiPolygon geometry */
const parts = (g) => (g.type === 'MultiPolygon' ? g.arcs : [g.arcs]);
const round = (/** @type {number} */ n) => Math.round(n * 100) / 100;

/**
 * Moves Crimea from the Russia shape to the Ukraine shape (spec section 5, item 4).
 * @param {any} topology
 * @param {any[]} geometries
 */
function moveCrimea(topology, geometries) {
	const russia = geometries.find((g) => g.properties.name === 'Russia');
	const ukraine = geometries.find((g) => g.properties.name === 'Ukraine');
	const i = parts(russia).findIndex((arcs) =>
		geoContains(feature(topology, { type: 'Polygon', arcs }), SIMFEROPOL)
	);
	if (i === -1) return geometries;
	const crimea = parts(russia)[i];
	return geometries.map((g) =>
		g === russia
			? { ...g, type: 'MultiPolygon', arcs: parts(g).filter((_, j) => j !== i) }
			: g === ukraine
				? { ...g, type: 'MultiPolygon', arcs: [...parts(g), crimea] }
				: g
	);
}

/**
 * Keeps only the arcs that the geometries use, and numbers them again.
 * @param {any} topology
 * @param {any[]} geometries
 */
function prune(topology, geometries) {
	/** @type {Map<number, number>} */
	const index = new Map();
	const arcs = [];
	const renumber = (/** @type {number} */ i) => {
		const k = i < 0 ? ~i : i;
		if (!index.has(k)) {
			index.set(k, arcs.length);
			arcs.push(topology.arcs[k]);
		}
		const j = /** @type {number} */ (index.get(k));
		return i < 0 ? ~j : j;
	};
	const walk = (/** @type {any} */ a) => (typeof a === 'number' ? renumber(a) : a.map(walk));
	const kept = geometries.map((g) => (g.arcs ? { ...g, arcs: walk(g.arcs) } : g));
	return { ...topology, arcs, objects: { land: { type: 'GeometryCollection', geometries: kept } } };
}

/**
 * Makes a topology in longitude and latitude with one object, "land": one geometry for each country
 * and one for each territory. Each geometry has the mapping of mapping.js as its properties.
 * @param {any} topology a world-atlas countries topology
 * @param {Set<string>} codes the codes of the 197 countries
 * @param {number} minWeight the simplification (0: none)
 */
export function toTopology(topology, codes, minWeight) {
	let topo = topology;
	if (minWeight) {
		topo = simplify(presimplify(topology, sphericalTriangleArea), minWeight);
		// The simplification adds a weight to each point. The file needs only the position.
		topo = { ...topo, arcs: topo.arcs.map((/** @type {number[][]} */ arc) => arc.map(([x, y]) => [x, y])) };
	}
	const geometries = moveCrimea(
		topo,
		topo.objects.countries.geometries.filter((/** @type {any} */ g) => g.properties.name !== 'Antarctica')
	);
	/** @type {Map<string, { mapping: import('./mapping.js').Mapping, geometries: any[] }>} */
	const groups = new Map();
	for (const g of geometries) {
		const mapping = mapFeature(g, codes);
		// A territory keeps its own shape. The parts of a country become one shape.
		const key = mapping.name ?? String(mapping.code);
		const group = groups.get(key) ?? { mapping, geometries: [] };
		group.geometries.push(g);
		groups.set(key, group);
	}
	// A part with no area (all points on one line) shows nothing, and d3 reads it as the whole globe.
	const hasArea = (/** @type {number[][]} */ arcs) =>
		geoArea(feature(topo, { type: 'Polygon', arcs })) < 2 * Math.PI;
	const merged = [...groups.values()].flatMap(({ mapping, geometries }) => {
		const shape = mergeArcs(topo, geometries);
		const arcs = shape.arcs.filter(hasArea);
		return arcs.length ? [{ ...shape, arcs, properties: { ...mapping } }] : [];
	});
	const result = prune(topo, merged);
	return result.transform ? result : quantize(result, QUANTIZATION);
}

/**
 * Makes one GeoJSON feature for each country and one for each territory, from the simplified base map.
 * @param {any} topology the world-atlas countries topology
 * @param {Set<string>} codes the codes of the 197 countries
 */
export function toFeatures(topology, codes) {
	const topo = toTopology(topology, codes, MIN_WEIGHT);
	return feature(topo, topo.objects.land).features;
}

/**
 * Longitudes that continue past ±180 where a ring crosses the 180° line, so that a ring is one line on a flat plane.
 * @param {number[][]} ring
 */
function unwrap(ring) {
	const out = [ring[0]];
	for (const [x, y] of ring.slice(1)) out.push([x + 360 * Math.round((out[out.length - 1][0] - x) / 360), y]);
	return out;
}

/**
 * A point inside a polygon [longitude, latitude]: the centre of the box around its outer ring,
 * or the grid point deepest inside the ring when the centre is outside.
 * @param {any} polygon a GeoJSON Polygon
 * @returns {[number, number]}
 */
function interiorPoint(polygon) {
	const ring = unwrap(polygon.coordinates[0]);
	const xs = ring.map(([x]) => x);
	const ys = ring.map(([, y]) => y);
	const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
	const at = (/** @type {number} */ x, /** @type {number} */ y) =>
		/** @type {[number, number]} */ ([round(((x + 540) % 360) - 180), round(y)]);
	const centre = at((x0 + x1) / 2, (y0 + y1) / 2);
	if (geoContains(polygon, centre)) return centre;
	/** The distance from a point to the nearest edge of the ring, in degrees. */
	const depth = (/** @type {number} */ px, /** @type {number} */ py) => {
		let best = Infinity;
		for (let i = 1; i < ring.length; i++) {
			const [ax, ay] = ring[i - 1];
			const [dx, dy] = [ring[i][0] - ax, ring[i][1] - ay];
			const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
			best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
		}
		return best;
	};
	const steps = 24;
	let [best, bestDepth] = [centre, -1];
	for (let i = 0; i < steps; i++) {
		for (let j = 0; j < steps; j++) {
			const [x, y] = [x0 + ((i + 0.5) * (x1 - x0)) / steps, y0 + ((j + 0.5) * (y1 - y0)) / steps];
			const point = at(x, y);
			const d = geoContains(polygon, point) ? depth(x, y) : -1;
			if (d > bestDepth) [best, bestDepth] = [point, d];
		}
	}
	return best;
}

/**
 * Makes the content of static/map/world.json: the simplified base map in longitude and latitude.
 * A small country also gets a dot. Each of the 197 countries gets a pin: its dot, or a point inside the largest part of its shape.
 * @param {any} topology the world-atlas 50m countries topology
 * @param {{ code: string }[]} countries
 */
export function makeWorld(topology, countries) {
	const topo = toTopology(topology, new Set(countries.map((c) => c.code)), MIN_WEIGHT);
	const geometries = topo.objects.land.geometries;
	const shapes = feature(topo, topo.objects.land).features;
	const drawn = new Set(geometries.filter((g) => !g.properties.name).map((g) => g.properties.code));
	const missing = countries
		.filter((c) => !drawn.has(c.code))
		.map(({ code }) => {
			const place = DOT_PLACES[code];
			if (!place)
				throw new Error(
					`Country ${code} has no shape. Add a place for it to DOT_PLACES in scripts/map/build.js.`
				);
			return { type: null, properties: { code, dot: place, pin: place } };
		});
	// The dot rule of the old flat map, so the same countries get a dot.
	const flat = geoPath(geoNaturalEarth1().fitWidth(1000, { type: 'FeatureCollection', features: shapes }));
	geometries.forEach((g, i) => {
		const { code, name } = g.properties;
		if (!code || name) return;
		const geometry = shapes[i].geometry;
		const largest = (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
			.map((/** @type {any} */ coordinates) => ({ type: 'Polygon', coordinates }))
			.reduce((/** @type {any} */ a, /** @type {any} */ b) => (geoArea(a) >= geoArea(b) ? a : b));
		const [[x0, y0], [x1, y1]] = flat.bounds(largest);
		if (Math.max(x1 - x0, y1 - y0) < DOT_SIZE) {
			const dot = /** @type {[number, number]} */ (geoCentroid(largest).map(round));
			g.properties = { ...g.properties, dot, pin: dot };
		} else g.properties = { ...g.properties, pin: interiorPoint(largest) };
	});
	geometries.push(...missing);
	return topo;
}

/**
 * Makes the content of static/map/world-10m.json: the detailed map, with no simplification. It has the shapes only.
 * @param {any} topology the world-atlas 10m countries topology
 * @param {Set<string>} codes the codes of the 197 countries
 */
export function makeDetail(topology, codes) {
	return toTopology(topology, codes, 0);
}

/** Reads the inputs of the map: a world-atlas file and the country list. @param {string} file */
function read(file) {
	const topology = JSON.parse(readFileSync(`node_modules/world-atlas/${file}`, 'utf8'));
	/** @type {{ code: string }[]} */
	const countries = JSON.parse(readFileSync('content/countries.json', 'utf8'));
	return { topology, countries };
}

/** Builds the content of static/map/world.json. */
export function buildWorld() {
	const { topology, countries } = read('countries-50m.json');
	return makeWorld(topology, countries);
}

/** Builds the content of static/map/world-10m.json. */
export function buildDetail() {
	const { topology, countries } = read('countries-10m.json');
	return makeDetail(topology, new Set(countries.map((c) => c.code)));
}
