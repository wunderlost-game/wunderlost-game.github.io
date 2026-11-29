import { describe, it, expect } from 'vitest';
import { deflateSync } from 'node:zlib';
import { forestTester, mountainTester, parseAsciiGrid, parseLandCover } from './terrain.js';

/** A grid of 0.1° cells around the point [10, lat]: `fill` gives the value of each cell from its centre [longitude, latitude]. */
function grid(/** @type {(x: number, y: number) => number} */ fill, lat = 0) {
	const [width, height, west, north, cell] = [21, 21, 9, lat + 1, 0.1];
	const values = Array.from({ length: width * height }, (_, n) => fill(west + (n % width) * cell, north - Math.floor(n / width) * cell));
	return { values, width, height, west, north, cell };
}

/** The Paeth predictor of the PNG format. */
function paeth(/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) {
	const p = a + b - c;
	const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
	return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/**
 * A PNG of 8-bit pixels (RGBA, or RGB when channels is 3), one row for each list. Row y uses the PNG filter filterOf(y):
 * by default each of the 5 filters in turn.
 */
function png(/** @type {number[][][]} */ rows, channels = 4, filterOf = (/** @type {number} */ y) => y % 5) {
	const chunk = (/** @type {string} */ name, /** @type {Buffer} */ body) => {
		const length = Buffer.alloc(4);
		length.writeUInt32BE(body.length);
		// The reader does not check the CRC, so it stays 0.
		return Buffer.concat([length, Buffer.from(name, 'latin1'), body, Buffer.alloc(4)]);
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(rows[0].length, 0);
	head.writeUInt32BE(rows.length, 4);
	head.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
	const flat = rows.map((row) => row.flat());
	const lines = flat.map((bytes, y) => {
		const filter = filterOf(y);
		const encoded = bytes.map((v, x) => {
			const [a, b, c] = [x >= channels ? bytes[x - channels] : 0, y ? flat[y - 1][x] : 0, x >= channels && y ? flat[y - 1][x - channels] : 0];
			return (v - ([0, a, b, (a + b) >> 1, paeth(a, b, c)][filter] ?? 0) + 256) % 256;
		});
		return [filter, ...encoded];
	});
	return Buffer.concat([
		Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk('IHDR', head),
		chunk('IDAT', deflateSync(Buffer.from(lines.flat()))),
		chunk('IEND', Buffer.alloc(0))
	]);
}

describe('parseAsciiGrid', () => {
	it('reads an ESRI ASCII grid (NOAA ERDDAP): the first row is the north row', () => {
		const text = 'ncols 3\nnrows 2\nxllcenter 10.0\nyllcenter 20.0\ncellsize 0.5\nnodata_value -9999\n1 2 3\n4 5 6\n';
		const g = parseAsciiGrid(text);
		expect({ ...g, values: Array.from(g.values) }).toEqual({ values: [1, 2, 3, 4, 5, 6], width: 3, height: 2, west: 10, north: 20.5, cell: 0.5 });
	});
});

describe('parseLandCover', () => {
	// 10 × 5 cells of 36°: classes in a mixed pattern, so each filter meets different bytes.
	const COLOURS = { 1: [33, 138, 33], 8: [218, 235, 157], 12: [250, 239, 115], 17: [134, 202, 227], 0: [1, 2, 3] };
	const classes = Array.from({ length: 50 }, (_, n) => [1, 8, 12, 17, 0][((n % 10) * 3 + Math.floor(n / 10) * 7) % 5]);
	const rows = (/** @type {number[]} */ alpha) =>
		Array.from({ length: 5 }, (_, y) => classes.slice(y * 10, y * 10 + 10).map((c) => [...COLOURS[/** @type {keyof COLOURS} */ (c)], ...alpha]));
	const whole = { width: 10, height: 5, west: -162, north: 72, cell: 36 };

	it('reads the MODIS land cover map of NASA GIBS: one class for each colour of its key, 0 for an unknown colour', () => {
		const g = parseLandCover(png(rows([255])));
		expect({ ...g, values: Array.from(g.values) }).toEqual({ values: classes, ...whole });
	});

	it('reads an RGB map too', () => {
		const g = parseLandCover(png(rows([]), 3));
		expect({ ...g, values: Array.from(g.values) }).toEqual({ values: classes, ...whole });
	});

	it('stops on a damaged map', () => {
		expect(() => parseLandCover(png(rows([255]), 4, () => 7))).toThrow(/filter/);
	});
});

describe('mountainTester', () => {
	it('keeps a mark on high land or on steep land', () => {
		expect(mountainTester(grid((x, y) => (Math.hypot(x - 10, y) < 0.15 ? 2600 : 2000)))([10, 0]), 'high plateau').toBe(true);
		expect(mountainTester(grid((x) => 300 + 3000 * Math.max(0, x - 10)))([10, 0]), 'steep slope').toBe(true);
	});

	it('drops a mark on flat or low land, and on a flat coast next to the deep sea', () => {
		expect(mountainTester(grid(() => 200))([10, 0]), 'plain').toBe(false);
		expect(mountainTester(grid((x) => 200 + 1000 * Math.max(0, x - 10)))([10, 0]), 'gentle slope').toBe(false);
		expect(mountainTester(grid((x) => (x > 10.1 ? -4000 : 100)))([10, 0]), 'coast').toBe(false);
	});

	it('looks only near the mark, the same distance on the ground in each direction', () => {
		const peak = (/** @type {number} */ px, /** @type {number} */ py) => (/** @type {number} */ x, /** @type {number} */ y) => (Math.hypot(x - px, y - py) < 0.01 ? 3000 : 200);
		expect(mountainTester(grid((x) => (x > 10.4 ? 4000 : 200)))([10, 0]), 'far east').toBe(false);
		expect(mountainTester(grid(peak(10, 0.2)))([10, 0]), '0.2° north').toBe(true);
		expect(mountainTester(grid(peak(10, -0.2)))([10, 0]), '0.2° south').toBe(true);
		expect(mountainTester(grid(peak(10, 0.4)))([10, 0]), '0.4° north').toBe(false);
		expect(mountainTester(grid(peak(10.4, 0)))([10, 0]), '0.4° east on the equator: 44 km').toBe(false);
		expect(mountainTester(grid(peak(10.4, 60), 60))([10, 60]), '0.4° east at 60° north: 22 km').toBe(true);
	});
});

describe('forestTester', () => {
	it('keeps a tree mark where at least half of the land near it is forest or woody savanna', () => {
		expect(forestTester(grid((x) => (x < 10 ? 12 : 8)), 'jungle')([10, 0]), 'mostly woody savanna').toBe(true);
		expect(forestTester(grid((x) => (x < 10.05 ? 5 : 12)), 'broadleaf')([10, 0])).toBe(true);
	});

	it('drops a tree mark on farms, grassland or savanna', () => {
		expect(forestTester(grid(() => 12), 'broadleaf')([10, 0]), 'farms').toBe(false);
		expect(forestTester(grid((x) => (x < 9.85 ? 4 : 10)), 'broadleaf')([10, 0]), 'mostly grassland').toBe(false);
		expect(forestTester(grid(() => 9), 'jungle')([10, 0]), 'tropical savanna').toBe(false);
	});

	it('counts the open northern taiga (MODIS: savanna) as pine forest', () => {
		expect(forestTester(grid(() => 9), 'pine')([10, 0])).toBe(true);
		expect(forestTester(grid(() => 7), 'pine')([10, 0]), 'tundra (open shrubland)').toBe(false);
	});

	it('does not count the water near a mark on the shore', () => {
		expect(forestTester(grid((x) => (x > 10.05 ? 17 : x > 9.75 ? 1 : 12)), 'pine')([10, 0])).toBe(true);
		expect(forestTester(grid(() => 17), 'pine')([10, 0])).toBe(false);
	});
});
