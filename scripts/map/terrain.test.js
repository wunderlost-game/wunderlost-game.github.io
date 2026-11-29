import { describe, it, expect } from 'vitest';
import { deflateSync } from 'node:zlib';
import { desertTester, highTester, mountainTester, parseAsciiGrid, parseLandCover, treeTester } from './terrain.js';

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
	it('keeps a mark on steep land, and on a high range that rises well above its plateau', () => {
		expect(mountainTester(grid((x) => 300 + 6000 * Math.max(0, x - 10)))([10, 0]), 'steep slope').toBe(true);
		expect(mountainTester(grid((x, y) => (Math.hypot(x - 10, y) < 0.15 ? 5500 : 4000)))([10, 0]), 'high range').toBe(true);
	});

	it('drops a mark on a high plateau with little relief, so the marks show the ranges (owner review, 2026-11-29: Tibet and the Altiplano)', () => {
		expect(mountainTester(grid(() => 3000))([10, 0]), 'flat high land').toBe(false);
		expect(mountainTester(grid((x, y) => (Math.hypot(x - 10, y) < 0.15 ? 5200 : 4500)))([10, 0]), 'hills on a plateau').toBe(false);
	});

	it('drops a mark on flat or low land, and on a flat coast next to the deep sea', () => {
		expect(mountainTester(grid(() => 200))([10, 0]), 'plain').toBe(false);
		expect(mountainTester(grid((x) => 200 + 1000 * Math.max(0, x - 10)))([10, 0]), 'gentle slope').toBe(false);
		expect(mountainTester(grid((x) => (x > 10.1 ? -4000 : 100)))([10, 0]), 'coast').toBe(false);
		expect(mountainTester(grid((x, y) => (Math.hypot(x - 10, y) < 0.15 ? 1000 : 200)))([10, 0]), 'low hills that rise 800 m (owner request, 2026-11-29: marks only in the ranges)').toBe(false);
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

describe('treeTester', () => {
	it('keeps a tree mark where at least half of the land near it is forest or woody savanna', () => {
		expect(treeTester(grid((x) => (x < 10 ? 12 : 8)))([10, 0]), 'mostly woody savanna').toBe('broadleaf');
		expect(treeTester(grid((x) => (x < 10.05 ? 5 : 12)))([10, 0])).toBe('broadleaf');
	});

	it('drops a tree mark on farms, grassland or savanna', () => {
		expect(treeTester(grid(() => 12))([10, 0]), 'farms').toBeUndefined();
		expect(treeTester(grid((x) => (x < 9.85 ? 4 : 10)))([10, 0]), 'mostly grassland').toBeUndefined();
		expect(treeTester(grid(() => 9))([10, 0]), 'tropical savanna').toBeUndefined();
	});

	it('takes the tree kind from the MODIS class and the latitude (owner pick, 2026-11-29)', () => {
		const kind = (/** @type {number} */ c, lat = 0) => treeTester(grid(() => c, lat))([10, lat]);
		expect(kind(1, 45), 'evergreen needleleaf').toBe('pine');
		expect(kind(3, 60), 'deciduous needleleaf (larch)').toBe('pine');
		expect(kind(2, 5), 'tropical evergreen broadleaf').toBe('jungle');
		expect(kind(2, -20), 'evergreen broadleaf at 20° S').toBe('jungle');
		expect(kind(2, 35), 'evergreen broadleaf outside the tropics').toBe('broadleaf');
		expect(kind(4, 45), 'deciduous broadleaf').toBe('broadleaf');
		expect(kind(5, 60), 'mixed forest').toBe('broadleaf');
		expect(kind(8, 10), 'woody savanna in the tropics').toBe('broadleaf');
		expect(kind(8, 60), 'woody savanna in the north').toBe('pine');
		// A forest class decides before woody savanna. Then the most common kind of the forest near the mark wins.
		expect(treeTester(grid((x) => (x < 9.95 ? 2 : 8)))([10, 0]), 'rain forest and plantations').toBe('jungle');
		expect(treeTester(grid((x) => (x < 9.95 ? 5 : 9), 60))([10, 60]), 'northern taiga with some mixed forest').toBe('pine');
		expect(treeTester(grid((x) => (x < 10.05 ? 1 : 4), 45))([10, 45])).toBe('pine');
		expect(treeTester(grid((x) => (x < 9.95 ? 1 : 4), 45))([10, 45])).toBe('broadleaf');
	});

	it('counts the open northern taiga (MODIS: savanna) as pine forest', () => {
		expect(treeTester(grid(() => 9, 60))([10, 60])).toBe('pine');
		expect(treeTester(grid(() => 7, 60))([10, 60]), 'tundra (open shrubland)').toBeUndefined();
	});

	it('does not count the water near a mark on the shore', () => {
		expect(treeTester(grid((x) => (x > 10.05 ? 17 : x > 9.75 ? 1 : 12)))([10, 0])).toBe('pine');
		expect(treeTester(grid(() => 17))([10, 0])).toBeUndefined();
	});
});

describe('desertTester', () => {
	const low = grid(() => 400);
	it('keeps a dune mark where at least half of the land near it is barren (MODIS class 16)', () => {
		expect(desertTester(grid(() => 16), low)([10, 0])).toBe(true);
		expect(desertTester(grid((x) => (x < 10.05 ? 16 : 7)), low)([10, 0]), 'mostly barren, some shrubs').toBe(true);
	});

	it('drops a dune mark on shrubland, grassland or farms', () => {
		expect(desertTester(grid((x) => (x < 9.95 ? 16 : 7)), low)([10, 0]), 'mostly open shrubland').toBe(false);
		expect(desertTester(grid(() => 10), low)([10, 0]), 'grassland').toBe(false);
	});

	it('drops a dune mark on the barren rock of the Arctic and on a high cold plateau (Tibet)', () => {
		expect(desertTester(grid(() => 16, 60), grid(() => 100, 60))([10, 60]), 'Arctic').toBe(false);
		expect(desertTester(grid(() => 16, 33), grid(() => 4800, 33))([10, 33]), 'Tibet').toBe(false);
		expect(desertTester(grid(() => 16, 45), grid(() => 1200, 45))([10, 45]), 'Gobi').toBe(true);
	});

	it('does not count the water near a mark on the shore', () => {
		expect(desertTester(grid((x) => (x > 10.05 ? 17 : 16)), low)([10, 0])).toBe(true);
		expect(desertTester(grid(() => 17), low)([10, 0])).toBe(false);
	});
});

describe('highTester', () => {
	it('keeps a point with land at least this high near it, in metres', () => {
		expect(highTester(grid((x) => (x > 10.15 ? 2600 : 900)), 2500)([10, 0])).toBe(true);
		expect(highTester(grid((x) => (x > 10.35 ? 2600 : 900)), 2500)([10, 0]), 'the high land is too far').toBe(false);
		expect(highTester(grid(() => 2400), 2500)([10, 0])).toBe(false);
	});
});
