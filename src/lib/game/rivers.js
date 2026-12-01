// The packed river files of the zoomed globe (item K, owner pick R1): scripts/map/rivers.js packs them, and WorldMap.svelte
// unpacks them. The rivers come from HydroRIVERS, under the HydroSHEDS v1 License Agreement: clause 2.1.3 asks the game to
// protect the data against copying, so the files are packed, not GeoJSON. The packing also makes them small.
//
// The layout: "WLRV", the version (1 byte), the digits of the coordinates (1 byte), then the lines. Each line is its width
// × 20, its number of points, then each point as two steps (longitude, latitude) from the point before it (the first point of
// the file from [0, 0]), in units of 10^-digits degrees. The numbers are varints (7 bits a byte, the low bits first), and the
// steps are zigzag numbers (0, -1, 1, -2, …), so a short step takes 1 or 2 bytes.

/**
 * The size of the tiles of the river levels, in degrees: a file of more than approximately 1 MB after gzip is split into tiles
 * that load when they come into view. The 4× level is one file.
 */
export const RIVER_TILES = { 16: 30, 64: 10 };

/** The column of a longitude (from 180° W) and the row of a latitude (from 90° S) in tiles of `size` degrees. */
const column = (/** @type {number} */ x, /** @type {number} */ size) => Math.min(360 / size - 1, Math.max(0, Math.floor((x + 180) / size)));
const row = (/** @type {number} */ y, /** @type {number} */ size) => Math.min(180 / size - 1, Math.max(0, Math.floor((y + 90) / size)));

/**
 * The key of the tile of a point: its column from 180° W and its row from 90° S.
 * @param {number[]} point [longitude, latitude]
 * @param {number} size the tile size in degrees
 */
export function tileKey([x, y], size) {
	return `${column(x, size)}_${row(y, size)}`;
}

/**
 * The keys of the tiles that a view can show: the tiles that touch the box of `radius` degrees round the centre. The box is
 * wider in longitude by 1 / cos of its latitude farthest from the equator, and it takes all the longitudes at a pole.
 * @param {[number, number]} centre [longitude, latitude]
 * @param {number} radius in degrees of latitude
 * @param {number} size the tile size in degrees
 * @returns {string[]}
 */
export function tilesAround([x, y], radius, size) {
	const [south, north] = [y - radius, y + radius];
	const half = south <= -90 || north >= 90 ? 180 : radius / Math.cos((Math.max(-south, north) * Math.PI) / 180);
	const columns = 360 / size;
	const [west, east] = half >= 180 ? [0, columns - 1] : [Math.floor((x - half + 180) / size), Math.floor((x + half + 180) / size)];
	const keys = [];
	for (let c = west; c <= east; c++) for (let r = row(south, size); r <= row(north, size); r++) keys.push(`${((c % columns) + columns) % columns}_${r}`);
	return keys;
}

const MAGIC = 'WLRV';
const VERSION = 1;

/**
 * Packs river lines: the coordinates rounded to `digits`, the widths to 0.05 px. The lines go from the thinnest, so the
 * map draws a large river over a small one.
 * @param {{ w: number, points: number[][] }[]} lines
 * @param {number} digits
 * @returns {Uint8Array}
 */
export function packRivers(lines, digits) {
	const scale = 10 ** digits;
	/** @type {number[]} */
	const out = [...MAGIC].map((c) => c.charCodeAt(0)).concat(VERSION, digits);
	const varint = (/** @type {number} */ n) => {
		for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) + 128);
		out.push(n);
	};
	const zigzag = (/** @type {number} */ n) => varint(n < 0 ? -2 * n - 1 : 2 * n);
	const rounded = lines
		.map(({ w, points }) => ({
			w: Math.round(w * 20),
			points: points
				.map(([x, y]) => [Math.round(x * scale), Math.round(y * scale)])
				.filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1])
		}))
		.filter((line) => line.points.length >= 2)
		.sort((a, b) => a.w - b.w);
	let [px, py] = [0, 0];
	for (const { w, points } of rounded) {
		varint(w);
		varint(points.length);
		for (const [x, y] of points) {
			zigzag(x - px);
			zigzag(y - py);
			[px, py] = [x, y];
		}
	}
	return Uint8Array.from(out);
}

/**
 * Unpacks a file of packRivers: one feature for each width, with the width as w.
 * @param {ArrayBuffer | Uint8Array} data
 * @returns {import('geojson').FeatureCollection<import('geojson').MultiLineString, { w: number }>}
 */
export function unpackRivers(data) {
	const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	if (String.fromCharCode(...bytes.subarray(0, 4)) !== MAGIC || bytes[4] !== VERSION) throw new Error('This is not a packed river file.');
	const scale = 10 ** bytes[5];
	let at = 6;
	const varint = () => {
		let [n, k, b] = [0, 1, 128];
		for (; b > 127; k *= 128) {
			b = bytes[at++];
			n += (b % 128) * k;
		}
		return n;
	};
	const zigzag = () => {
		const n = varint();
		return n % 2 ? -(n + 1) / 2 : n / 2;
	};
	/** @type {Map<number, number[][][]>} */
	const byWidth = new Map();
	let [x, y] = [0, 0];
	while (at < bytes.length) {
		const [w, count] = [varint() / 20, varint()];
		const line = [];
		for (let i = 0; i < count; i++) {
			x += zigzag();
			y += zigzag();
			line.push([x / scale, y / scale]);
		}
		if (!byWidth.has(w)) byWidth.set(w, []);
		byWidth.get(w)?.push(line);
	}
	return {
		type: 'FeatureCollection',
		features: [...byWidth].map(([w, coordinates]) => ({ type: 'Feature', properties: { w }, geometry: { type: 'MultiLineString', coordinates } }))
	};
}

/**
 * Unpacks a river file as the server gives it. The build stores the files with gzip, because GitHub Pages does not compress a
 * .bin file, so this opens the gzip first. A server that already opened it gives the packed file.
 * @param {ArrayBuffer | Uint8Array} data
 */
export async function readRivers(data) {
	const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
	if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return unpackRivers(bytes);
	const blob = new Blob([/** @type {Uint8Array<ArrayBuffer>} */ (bytes)]);
	return unpackRivers(await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
