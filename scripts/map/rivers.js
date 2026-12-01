// Builds static/map/rivers-4.bin, the tiles in static/map/rivers-16/ and rivers-64/, and their list
// src/lib/game/river-tiles.json (the game bundles it): the rivers of the zoomed globe (item K, owner pick R1, 2026-12-01). They replace the Natural Earth rivers at every zoom. The source is HydroRIVERS v1.0:
//   Lehner, B., Grill G. (2013): Global river hydrography and network routing: baseline data and new approaches to study the
//   world's large river systems. Hydrological Processes, 27(15): 2171–2186. Data is available at www.hydrosheds.org.
//   World file: https://data.hydrosheds.org/file/HydroRIVERS/HydroRIVERS_v10_shp.zip (544 MB, the shapefile and the dbf).
// HydroRIVERS is under the HydroSHEDS v1 License Agreement (HydroSHEDS TechDoc v1.4, Appendix A; owner accepted it,
// 2026-12-01). The game shows its credit (Exhibit B) and its map data terms on the privacy page. Clause 2.1.2: the data
// never goes out as a stand-alone product, and clause 2.1.3: the game protects it against copying. So the files are packed
// (packRivers, src/lib/game/rivers.js), not GeoJSON, and no page links to them.
// Usage: node scripts/map/rivers.js <HydroRIVERS .shp file> (the .dbf file must be next to it)
import { closeSync, mkdirSync, openSync, readSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { packRivers, RIVER_TILES, tileKey } from '../../src/lib/game/rivers.js';
import { simplify } from './features.js';

/**
 * The levels of the rivers (R1): a reach shows from the zoom factor z when its upstream area is at least `upland` km². Each
 * file holds its own reaches and those of the coarser levels, simplified for its zoom: on a phone, 1° is approximately
 * PHONE_PX × z pixels, and a point goes away when it is nearer than TOLERANCE_PX to the line of its neighbours.
 */
export const RIVER_LEVELS = [
	{ z: 4, upland: 25000, digits: 2 },
	{ z: 16, upland: 2500, digits: 3 },
	{ z: 64, upland: 250, digits: 3 }
];
const PHONE_PX = 3;
const TOLERANCE_PX = 0.6;

/**
 * The zoom factor from which a reach shows, from its upstream area in km² (UPLAND_SKM): 4, 16 or 64. null: the reach is too
 * small for the map.
 * @param {number} upland
 * @returns {number | null}
 */
export function riverZoom(upland) {
	return RIVER_LEVELS.find((level) => upland >= level.upland)?.z ?? null;
}

/**
 * The line width of a reach in pixels, from its mean discharge in m³/s (DIS_AV_CMS), as on the chooser page.
 * @param {number} q
 */
export function riverWidth(q) {
	return Math.min(2.1, Math.max(0.45, 0.3 + 0.35 * Math.log10(1 + q)));
}

/**
 * Joins each reach to the reach below it (down) when both have the same width in steps of 0.05 px, so that a river is one line,
 * not many short reaches: the file is smaller. Where rivers meet, the reach with the larger upstream area goes on, and the
 * others end there.
 * @param {{ id: number, down: number, upland: number, w: number, points: number[][] }[]} reaches
 * @returns {{ w: number, points: number[][] }[]}
 */
export function joinReaches(reaches) {
	const byId = new Map(reaches.map((r) => [r.id, r]));
	/** For each reach, the reach above it that goes on into it. */
	const above = new Map();
	for (const r of reaches) {
		const below = byId.get(r.down);
		if (!below || Math.round(below.w * 20) !== Math.round(r.w * 20)) continue;
		if (!(above.get(below.id)?.upland >= r.upland)) above.set(below.id, r);
	}
	// Each line starts at a reach with no reach above it that goes on into it, and goes down while the next reach goes on.
	return reaches
		.filter((r) => !above.has(r.id))
		.map((first) => {
			const points = [...first.points];
			for (let r = first, next = byId.get(r.down); next && above.get(next.id) === r; r = next, next = byId.get(r.down)) {
				const [[x, y]] = next.points;
				const [lx, ly] = points[points.length - 1];
				points.push(...(x === lx && y === ly ? next.points.slice(1) : next.points));
			}
			return { w: first.w, points };
		});
}

/**
 * Splits lines into tiles (RIVER_TILES): each step of a line goes into the tiles of its two ends, so a line that goes across a
 * tile edge is in both tiles and has no gap at the edge.
 * shortcut: a step across the corner of a tile does not go into that tile; the steps are much shorter than a tile.
 * @param {{ w: number, points: number[][] }[]} lines
 * @param {number} size the tile size in degrees
 * @returns {Map<string, { w: number, points: number[][] }[]>}
 */
export function splitTiles(lines, size) {
	/** @type {Map<string, { w: number, points: number[][] }[]>} */
	const tiles = new Map();
	for (const { w, points } of lines) {
		/** The piece of the line in each tile that the step before went into. */
		let open = new Map();
		for (let i = 1; i < points.length; i++) {
			const [a, b] = [points[i - 1], points[i]];
			const next = new Map();
			for (const key of new Set([tileKey(a, size), tileKey(b, size)])) {
				let piece = open.get(key);
				if (piece) piece.points.push(b);
				else {
					piece = { w, points: [a, b] };
					if (!tiles.has(key)) tiles.set(key, []);
					tiles.get(key)?.push(piece);
				}
				next.set(key, piece);
			}
			open = next;
		}
	}
	return tiles;
}

/** Reads a file in pieces, so a file of more than 1 GB does not go into memory at once. */
class Reader {
	/** @param {string} path */
	constructor(path) {
		this.fd = openSync(path, 'r');
		this.buffer = Buffer.alloc(1 << 22);
		this.start = 0;
		this.end = 0;
		this.position = 0;
	}
	/** The next `n` bytes, or null at the end of the file. The bytes stay valid until the next call. @param {number} n */
	take(n) {
		if (this.end - this.start < n) {
			const rest = this.buffer.subarray(this.start, this.end);
			if (n > this.buffer.length) this.buffer = Buffer.alloc(n * 2);
			rest.copy(this.buffer, 0);
			this.end = rest.length;
			this.start = 0;
			for (let got = 1; got && this.end < this.buffer.length; this.end += got) {
				got = readSync(this.fd, this.buffer, this.end, this.buffer.length - this.end, this.position);
				this.position += got;
			}
			if (this.end < n) return null;
		}
		this.start += n;
		return this.buffer.subarray(this.start - n, this.start);
	}
	close() {
		closeSync(this.fd);
	}
}

/**
 * The reaches of a HydroRIVERS shapefile, one at a time: the shapes from the .shp file and the values from the .dbf file next
 * to it. A reach with an upstream area of less than `least` km² gives no lines, so that its points are not read.
 * @param {string} shp the .shp file
 * @param {number} [least]
 * @returns {Generator<{ id: number, down: number, upland: number, discharge: number, lines: number[][][] }>}
 */
export function* readReaches(shp, least = 0) {
	const [shapes, table] = [new Reader(shp), new Reader(shp.replace(/\.shp$/i, '.dbf'))];
	try {
		shapes.take(100);
		const head = /** @type {Buffer} */ (table.take(32));
		const [count, headLength, recordLength] = [head.readUInt32LE(4), head.readUInt16LE(8), head.readUInt16LE(10)];
		/** @type {Record<string, { at: number, length: number }>} */
		const fields = {};
		for (let at = 1, i = 0; i < (headLength - 33) / 32; i++) {
			const field = /** @type {Buffer} */ (table.take(32));
			const length = field[16];
			fields[field.toString('latin1', 0, 11).replace(/\0.*$/s, '')] = { at, length };
			at += length;
		}
		table.take(headLength - 32 - 32 * Math.floor((headLength - 33) / 32));
		const value = (/** @type {Buffer} */ row, /** @type {string} */ name) => Number(row.toString('latin1', fields[name].at, fields[name].at + fields[name].length).trim() || 0);
		for (let i = 0; i < count; i++) {
			const row = /** @type {Buffer} */ (table.take(recordLength));
			const [id, down, upland, discharge] = ['HYRIV_ID', 'NEXT_DOWN', 'UPLAND_SKM', 'DIS_AV_CMS'].map((name) => value(row, name));
			const header = shapes.take(8);
			if (!header) break;
			const shape = /** @type {Buffer} */ (shapes.take(header.readInt32BE(4) * 2));
			/** @type {number[][][]} */
			const lines = [];
			// Shape type 3 is a polyline: a box, the number of parts and points, the first point of each part, then the points.
			if (upland >= least && shape.readInt32LE(0) === 3) {
				const [parts, points] = [shape.readInt32LE(36), shape.readInt32LE(40)];
				const first = Array.from({ length: parts }, (_, p) => shape.readInt32LE(44 + 4 * p)).concat(points);
				const at = 44 + 4 * parts;
				for (let p = 0; p < parts; p++)
					lines.push(Array.from({ length: first[p + 1] - first[p] }, (_, j) => [shape.readDoubleLE(at + 16 * (first[p] + j)), shape.readDoubleLE(at + 16 * (first[p] + j) + 8)]));
			}
			yield { id, down, upland, discharge, lines };
		}
	} finally {
		shapes.close();
		table.close();
	}
}

/**
 * The files of each level (RIVER_LEVELS): each reach of the level and of the coarser levels, simplified for its zoom, with its
 * width (riverWidth), packed and with gzip. A level with tiles (RIVER_TILES) has a file for each tile that has rivers, by its
 * key (tileKey). The other levels have one file, with the key "".
 * @param {string} shp the HydroRIVERS .shp file
 * @returns {Map<number, Map<string, Uint8Array>>} by the zoom factor of the level
 */
export function buildRivers(shp) {
	/** @type {Map<number, { id: number, down: number, upland: number, w: number, points: number[][] }[]>} */
	const reaches = new Map(RIVER_LEVELS.map(({ z }) => [z, []]));
	const least = Math.min(...RIVER_LEVELS.map((level) => level.upland));
	for (const { id, down, upland, discharge, lines } of readReaches(shp, least)) {
		const w = riverWidth(discharge);
		for (const { z, upland: from } of RIVER_LEVELS)
			if (upland >= from)
				// A reach of HydroRIVERS has one line. A second line gets an id of its own below 0 (NEXT_DOWN 0 is the sea), so it joins nothing.
				lines.forEach((line, i) => reaches.get(z)?.push({ id: i ? -(id * 16 + i) : id, down: i ? -1 : down, upland, w, points: simplify(line, TOLERANCE_PX / (PHONE_PX * z)) }));
	}
	const pack = (/** @type {{ w: number, points: number[][] }[]} */ lines, /** @type {number} */ digits) => new Uint8Array(gzipSync(packRivers(lines, digits), { level: 9 }));
	return new Map(
		RIVER_LEVELS.map(({ z, digits }) => {
			const lines = joinReaches(reaches.get(z) ?? []);
			const size = RIVER_TILES[/** @type {keyof typeof RIVER_TILES} */ (z)];
			const files = size ? [...splitTiles(lines, size)].map(([key, tile]) => [key, pack(tile, digits)]) : [['', pack(lines, digits)]];
			return [z, new Map(/** @type {[string, Uint8Array][]} */ (files))];
		})
	);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const shp = process.argv[2];
	if (!shp) throw new Error('Give the HydroRIVERS .shp file as the first argument.');
	/** @type {Record<number, string[]>} The tiles that have rivers, so that the game asks only for files that are there. */
	const index = {};
	for (const [z, files] of buildRivers(shp)) {
		const sizes = [...files.values()].map((bytes) => bytes.length);
		if (files.has('')) writeFileSync(`static/map/rivers-${z}.bin`, /** @type {Uint8Array} */ (files.get('')));
		else {
			rmSync(`static/map/rivers-${z}`, { recursive: true, force: true });
			mkdirSync(`static/map/rivers-${z}`);
			for (const [key, bytes] of files) writeFileSync(`static/map/rivers-${z}/${key}.bin`, bytes);
			index[z] = [...files.keys()].sort();
		}
		console.log(`Level ${z}×: ${files.size} file(s), ${sizes.reduce((a, b) => a + b, 0)} bytes with gzip, the largest ${Math.max(...sizes)}.`);
	}
	writeFileSync('src/lib/game/river-tiles.json', JSON.stringify(index) + '\n');
}
