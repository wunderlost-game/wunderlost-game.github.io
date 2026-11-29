// Reads the terrain data for the groups of marks, so that a mark shows only where its terrain is (owner request,
// 2026-11-29): mountain marks on high or steep land (NOAA ETOPO1 elevation), tree marks on forest and dune marks on desert
// (NASA MODIS land cover). features.js uses it.
import { inflateSync } from 'node:zlib';

/**
 * A grid of values over the globe: `height` rows from north to south, each with `width` values from west to east.
 * west and north are the longitude and latitude of the centre of the first value. cell is the size of a cell in degrees.
 * @typedef {{ values: ArrayLike<number>, width: number, height: number, west: number, north: number, cell: number }} Grid
 */

/** The marks look at the terrain up to this far, in degrees (approximately half the finest spacing of the marks). */
const RADIUS = 0.25;
/**
 * Land that rises this much, in metres, near the mark is mountain terrain. Sea counts as 0 m. 500 before the owner asked for
 * marks only in the ranges (2026-11-29): the low hills between them had marks.
 */
const MOUNTAIN_RELIEF = 1000;
/**
 * The rise must also be this part of the highest land near the mark. So on a high plateau only the ranges that rise well
 * above it get marks (owner review, 2026-11-29: Tibet and the Altiplano were full of marks).
 */
const RELIEF_SHARE = 0.25;
/** A tree mark needs this part of the land near it to be forest. */
const FOREST_SHARE = 0.5;
/** Evergreen broadleaf forest nearer the equator than this, in degrees, is tropical forest: it has jungle trees. */
const TROPICS = 23.5;
/** North of this latitude, woody savanna and savanna are the open northern taiga: they have pine trees. */
const BOREAL = 50;
/** A dune mark needs this part of the land near it to be barren: sand, rock or salt flats. */
const DESERT_SHARE = 0.5;
/** MODIS calls the rock of the Arctic islands barren too. Barren land north of this latitude gets no dunes. */
const DESERT_NORTH = 55;
/** Barren land with a point higher than this near the mark, in metres, is a cold high plateau (Tibet): it gets no dunes. */
const DESERT_TOP = 3000;
/** The MODIS class of barren land. */
const BARREN = 16;
/** The MODIS class of water. */
const WATER = 17;
/** The MODIS class of each colour of the map key: https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_IGBP_Land_Cover_Type.xml */
// prettier-ignore
const LAND_COVER = new Map([
	[[33, 138, 33], 1], [[49, 204, 49], 2], [[152, 204, 49], 3], [[150, 250, 150], 4], [[141, 186, 141], 5], [[186, 141, 141], 6],
	[[245, 222, 179], 7], [[218, 235, 157], 8], [[255, 213, 0], 9], [[240, 185, 103], 10], [[71, 131, 181], 11], [[250, 239, 115], 12],
	[[255, 0, 0], 13], [[153, 147, 86], 14], [[255, 255, 255], 15], [[191, 191, 189], 16], [[134, 202, 227], WATER]
].map(([[r, g, b], c]) => [(r << 16) | (g << 8) | b, c]));

/**
 * Reads an ESRI ASCII grid with cell centres (the .esriAscii output of NOAA ERDDAP). The first row is the north row.
 * @param {string} text
 * @returns {Grid}
 */
export function parseAsciiGrid(text) {
	const lines = text.split('\n');
	const head = Object.fromEntries(lines.slice(0, 6).map((line) => line.trim().split(/\s+/)).map(([key, value]) => [key.toLowerCase(), +value]));
	if (!('xllcenter' in head && 'yllcenter' in head)) throw new Error('The grid must give xllcenter and yllcenter.');
	const [width, height] = [head.ncols, head.nrows];
	const values = new Int16Array(width * height);
	let n = 0;
	for (const line of lines.slice(6)) for (const value of line.trim().split(/\s+/)) if (value) values[n++] = +value;
	if (n !== width * height) throw new Error(`The grid has ${n} values, not ${width} × ${height}.`);
	return { values, width, height, west: head.xllcenter, north: head.yllcenter + (height - 1) * head.cellsize, cell: head.cellsize };
}

/**
 * Reads the MODIS land cover map of NASA GIBS for the whole globe: an 8-bit RGB or RGBA PNG (WMS, EPSG:4326).
 * Each value is the MODIS class of the colour of the cell, or 0 for an unknown colour.
 * @param {Buffer} png
 * @returns {Grid}
 */
export function parseLandCover(png) {
	let [width, height, channels, at] = [0, 0, 0, 8];
	/** @type {Buffer[]} */
	const data = [];
	while (at < png.length) {
		const length = png.readUInt32BE(at);
		const name = png.toString('latin1', at + 4, at + 8);
		const body = png.subarray(at + 8, at + 8 + length);
		if (name === 'IHDR') {
			[width, height] = [body.readUInt32BE(0), body.readUInt32BE(4)];
			channels = body[9] === 6 ? 4 : body[9] === 2 ? 3 : 0;
			if (body[8] !== 8 || !channels || body[12]) throw new Error('The map must be an 8-bit RGB or RGBA PNG without interlace.');
		} else if (name === 'IDAT') data.push(body);
		at += length + 12;
	}
	if (width !== 2 * height) throw new Error('The map must show the whole globe: its width must be twice its height.');
	const raw = inflateSync(Buffer.concat(data));
	const stride = width * channels;
	let [above, row] = [new Uint8Array(stride), new Uint8Array(stride)];
	const values = new Uint8Array(width * height);
	for (let y = 0; y < height; y++) {
		const start = y * (stride + 1) + 1;
		const filter = raw[start - 1];
		if (filter > 4) throw new Error(`The map has a bad PNG filter (${filter}) in row ${y}.`);
		for (let x = 0; x < stride; x++) {
			const [a, b, c] = x < channels ? [0, above[x], 0] : [row[x - channels], above[x], above[x - channels]];
			const p = a + b - c;
			const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
			const guess = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][filter];
			row[x] = raw[start + x] + guess;
		}
		for (let x = 0; x < width; x++) {
			const i = x * channels;
			values[y * width + x] = LAND_COVER.get((row[i] << 16) | (row[i + 1] << 8) | row[i + 2]) ?? 0;
		}
		[above, row] = [row, above];
	}
	const cell = 360 / width;
	return { values, width, height, west: -180 + cell / 2, north: 90 - cell / 2, cell };
}

/**
 * The values of the cells up to RADIUS degrees from the point, north-south and east-west on the ground.
 * shortcut: the window stops at the 180° line, so a mark near it looks only at one side; there are few marks there.
 */
function around(/** @type {Grid} */ grid, /** @type {[number, number]} */ [x, y]) {
	const wide = RADIUS / Math.max(0.05, Math.cos((y * Math.PI) / 180));
	const row = (/** @type {number} */ v) => Math.min(grid.height - 1, Math.max(0, Math.round((grid.north - v) / grid.cell)));
	const column = (/** @type {number} */ v) => Math.min(grid.width - 1, Math.max(0, Math.round((v - grid.west) / grid.cell)));
	const out = [];
	for (let j = row(y + RADIUS); j <= row(y - RADIUS); j++)
		for (let i = column(x - wide); i <= column(x + wide); i++) out.push(grid.values[j * grid.width + i]);
	return out;
}

/**
 * A test for a mountain mark: true when the land near the point rises at least MOUNTAIN_RELIEF, and at least RELIEF_SHARE
 * of the height of its highest point.
 * @param {Grid} elevation the elevation in metres
 * @returns {(point: [number, number]) => boolean}
 */
export function mountainTester(elevation) {
	return (point) => {
		const cells = around(elevation, point);
		const top = Math.max(...cells);
		return top - Math.max(0, Math.min(...cells)) >= Math.max(MOUNTAIN_RELIEF, RELIEF_SHARE * top);
	};
}

/**
 * The tree kind of a MODIS class at a latitude (owner pick, 2026-11-29): needleleaf forest (1, 3) has pine, tropical evergreen
 * broadleaf forest (2) has jungle trees, and the other broadleaf and mixed forests (2 outside the tropics, 4, 5) have round
 * trees. Woody savanna (8: 30 to 60 % trees) has pine in the north and round trees elsewhere. MODIS calls the open northern
 * taiga savanna (9: 10 to 30 % trees), so 9 has pine in the north and is no forest elsewhere.
 * @returns {'pine' | 'broadleaf' | 'jungle' | undefined}
 */
function kindOf(/** @type {number} */ c, /** @type {number} */ latitude) {
	if (c === 1 || c === 3) return 'pine';
	if (c === 2) return Math.abs(latitude) <= TROPICS ? 'jungle' : 'broadleaf';
	if (c === 4 || c === 5) return 'broadleaf';
	if (c === 8) return latitude >= BOREAL ? 'pine' : 'broadleaf';
	if (c === 9 && latitude >= BOREAL) return 'pine';
}

/**
 * A test for a tree mark: the tree kind when at least FOREST_SHARE of the land near the point is forest, else undefined.
 * In the tropics, the forest classes (1 to 5) decide the kind before woody savanna: there, woody savanna next to rain forest
 * is often plantations (Borneo). Then the most common tree kind wins.
 * @param {Grid} cover the MODIS classes (parseLandCover)
 * @returns {(point: [number, number]) => 'pine' | 'broadleaf' | 'jungle' | undefined}
 */
export function treeTester(cover) {
	return (point) => {
		const land = around(cover, point).filter((c) => c && c !== WATER);
		const forest = land.filter((c) => kindOf(c, point[1]));
		if (!land.length || forest.length < FOREST_SHARE * land.length) return undefined;
		const first = Math.abs(point[1]) <= TROPICS ? forest.filter((c) => c <= 5) : [];
		/** @type {Map<'pine' | 'broadleaf' | 'jungle', number>} */
		const counts = new Map();
		for (const c of first.length ? first : forest) {
			const kind = /** @type {'pine' | 'broadleaf' | 'jungle'} */ (kindOf(c, point[1]));
			counts.set(kind, (counts.get(kind) ?? 0) + 1);
		}
		return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
	};
}

/**
 * A test for a dune mark (owner request, 2026-11-29): true when at least DESERT_SHARE of the land near the point is barren,
 * south of DESERT_NORTH and not higher than DESERT_TOP.
 * @param {Grid} cover the MODIS classes (parseLandCover)
 * @param {Grid} elevation the elevation in metres
 * @returns {(point: [number, number]) => boolean}
 */
export function desertTester(cover, elevation) {
	return (point) => {
		if (point[1] > DESERT_NORTH || Math.max(...around(elevation, point)) > DESERT_TOP) return false;
		const land = around(cover, point).filter((c) => c && c !== WATER);
		return land.length > 0 && land.filter((c) => c === BARREN).length >= DESERT_SHARE * land.length;
	};
}

/**
 * A test for high land: true when the land near the point (RADIUS) is at least `top` metres high at one place.
 * @param {Grid} elevation the elevation in metres
 * @param {number} top
 * @returns {(point: [number, number]) => boolean}
 */
export function highTester(elevation, top) {
	return (point) => Math.max(...around(elevation, point)) >= top;
}
