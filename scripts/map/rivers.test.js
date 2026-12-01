import { beforeAll, describe, it, expect } from 'vitest';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { joinReaches, readReaches, riverWidth, riverZoom, splitTiles } from './rivers.js';
import { readRivers } from '../../src/lib/game/rivers.js';
import TILES from '../../src/lib/game/river-tiles.json';

describe('riverZoom', () => {
	it('shows a reach from 4× at 25,000 km² of upstream area, from 16× at 2,500 km² and from 64× at 250 km² (owner pick R1)', () => {
		expect(riverZoom(25000)).toBe(4);
		expect(riverZoom(24999.9)).toBe(16);
		expect(riverZoom(2500)).toBe(16);
		expect(riverZoom(2499.9)).toBe(64);
		expect(riverZoom(250)).toBe(64);
		expect(riverZoom(249.9)).toBeNull();
	});
});

describe('riverWidth', () => {
	it('makes a river with more water wider, from 0.45 to 2.1 px (the rule of the chooser page)', () => {
		expect(riverWidth(0)).toBe(0.45);
		expect(riverWidth(10)).toBeCloseTo(0.6645, 4);
		expect(riverWidth(1000)).toBeCloseTo(1.3502, 4);
		expect(riverWidth(100000)).toBeCloseTo(2.05, 4);
		expect(riverWidth(1e7)).toBe(2.1);
	});
});

/**
 * Writes a polyline shapefile and its dbf table (the ESRI layout, as in HydroRIVERS), with a field between the fields that the
 * reader needs. Returns the path of the .shp file.
 * @param {{ id: number, down: number, upland: number, discharge: number, lines: number[][][] }[]} reaches
 */
function writeShapefile(reaches) {
	const records = reaches.map(({ lines }, i) => {
		const points = lines.flat();
		const content = Buffer.alloc(44 + 4 * lines.length + 16 * points.length);
		content.writeInt32LE(3, 0);
		content.writeInt32LE(lines.length, 36);
		content.writeInt32LE(points.length, 40);
		lines.reduce((first, line, p) => (content.writeInt32LE(first, 44 + 4 * p), first + line.length), 0);
		points.forEach(([x, y], j) => {
			content.writeDoubleLE(x, 44 + 4 * lines.length + 16 * j);
			content.writeDoubleLE(y, 44 + 4 * lines.length + 16 * j + 8);
		});
		const header = Buffer.alloc(8);
		header.writeInt32BE(i + 1, 0);
		header.writeInt32BE(content.length / 2, 4);
		return Buffer.concat([header, content]);
	});
	const head = Buffer.alloc(100);
	head.writeInt32BE(9994, 0);
	head.writeInt32BE((100 + records.reduce((n, r) => n + r.length, 0)) / 2, 24);
	head.writeInt32LE(1000, 28);
	head.writeInt32LE(3, 32);
	const fields = [
		['HYRIV_ID', 9, 0],
		['NEXT_DOWN', 9, 0],
		['LENGTH_KM', 7, 2],
		['UPLAND_SKM', 10, 1],
		['DIS_AV_CMS', 10, 3]
	];
	const table = Buffer.alloc(32 + 32 * fields.length + 1);
	table[0] = 3;
	table.writeUInt32LE(reaches.length, 4);
	table.writeUInt16LE(table.length, 8);
	table.writeUInt16LE(1 + fields.reduce((n, [, length]) => n + Number(length), 0), 10);
	fields.forEach(([name, length, decimals], f) => {
		table.write(String(name), 32 + 32 * f, 'latin1');
		table.write('N', 32 + 32 * f + 11, 'latin1');
		table[32 + 32 * f + 16] = Number(length);
		table[32 + 32 * f + 17] = Number(decimals);
	});
	table[table.length - 1] = 0x0d;
	const rows = reaches.map(({ id, down, upland, discharge }) =>
		Buffer.from(' ' + [id, down, 1.5, upland, discharge].map((v, f) => v.toFixed(Number(fields[f][2])).padStart(Number(fields[f][1]))).join(''), 'latin1')
	);
	const dir = mkdtempSync(join(tmpdir(), 'rivers-'));
	writeFileSync(join(dir, 'r.shp'), Buffer.concat([head, ...records]));
	writeFileSync(join(dir, 'r.dbf'), Buffer.concat([table, ...rows, Buffer.from([0x1a])]));
	return join(dir, 'r.shp');
}

describe('readReaches', () => {
	// The last reach has more points than the reader holds at once (4 MB).
	const long = Array.from({ length: 300000 }, (_, i) => [10 + i * 1e-5, 45 - i * 1e-5]);
	const reaches = [
		{ id: 10, down: 11, upland: 30000, discharge: 120.5, lines: [[[1.5, 2.25], [1.75, 2.5], [2, 3]]] },
		{ id: 11, down: 0, upland: 300, discharge: 4.125, lines: [[[5, 5], [6, 6]], [[7, 7], [8, 8.5]]] },
		{ id: 12, down: 11, upland: 100, discharge: 0.5, lines: [[[9, 9], [9.5, 9.5]]] },
		{ id: 13, down: 0, upland: 2500, discharge: 30, lines: [long] }
	];
	const read = [...readReaches(writeShapefile(reaches), 250)];

	it('reads the id, the next reach down, the upstream area, the mean discharge and the lines of each reach', () => {
		expect(read.slice(0, 2)).toEqual(reaches.slice(0, 2));
		expect(read[3]).toEqual(reaches[3]);
	});

	it('reads no lines of a reach smaller than the least upstream area, but still reads its values', () => {
		expect(read[2]).toEqual({ ...reaches[2], lines: [] });
	});
});

describe('joinReaches', () => {
	const reach = (/** @type {number} */ id, /** @type {number} */ down, /** @type {number} */ upland, /** @type {number} */ w, /** @type {number[][]} */ points) => ({ id, down, upland, w, points });

	it('joins each reach to the reach below it into one line, from the source to the mouth, with no double point', () => {
		const lines = joinReaches([reach(2, 3, 600, 1, [[1, 1], [2, 2]]), reach(1, 2, 500, 1, [[0, 0], [1, 1]]), reach(3, 0, 700, 1, [[2, 2], [3, 3]])]);
		expect(lines).toEqual([{ w: 1, points: [[0, 0], [1, 1], [2, 2], [3, 3]] }]);
	});

	it('goes on with the larger river where two rivers meet: the smaller one ends there', () => {
		const lines = joinReaches([reach(1, 3, 500, 1, [[0, 0], [1, 1]]), reach(2, 3, 900, 1, [[2, 0], [1, 1]]), reach(3, 0, 1500, 1, [[1, 1], [1, 2]])]);
		expect(lines).toEqual([
			{ w: 1, points: [[0, 0], [1, 1]] },
			{ w: 1, points: [[2, 0], [1, 1], [1, 2]] }
		]);
	});

	it('starts a new line where the width changes by a step of 0.05 px or more', () => {
		const lines = joinReaches([reach(1, 2, 500, 1, [[0, 0], [1, 1]]), reach(2, 0, 900, 1.06, [[1, 1], [2, 2]])]);
		expect(lines).toEqual([
			{ w: 1, points: [[0, 0], [1, 1]] },
			{ w: 1.06, points: [[1, 1], [2, 2]] }
		]);
	});
});

describe('splitTiles', () => {
	it('puts each line in the tile of its points, and a line across a tile edge in both tiles, with the step across the edge', () => {
		const tiles = splitTiles(
			[
				{ w: 1, points: [[1, 1], [2, 2]] },
				{ w: 2, points: [[8, 5], [9, 5], [11, 5], [12, 6], [13, 4]] }
			],
			10
		);
		expect(Object.fromEntries(tiles)).toEqual({
			'18_9': [
				{ w: 1, points: [[1, 1], [2, 2]] },
				{ w: 2, points: [[8, 5], [9, 5], [11, 5]] }
			],
			'19_9': [{ w: 2, points: [[9, 5], [11, 5], [12, 6], [13, 4]] }]
		});
	});
});

describe('the built files', () => {
	/** @type {number[][][]} */
	let lines = [];
	beforeAll(async () => {
		lines = (await readRivers(readFileSync('static/map/rivers-4.bin'))).features.flatMap((f) => f.geometry.coordinates);
	});
	/** True when a river line of the 4× file is less than 0.05° from the point (flat, on longitude and latitude). */
	const shows = (/** @type {number[]} */ [x, y]) =>
		lines.some((line) =>
			line.some((a, i) => {
				const b = line[Math.min(i + 1, line.length - 1)];
				const length = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
				const t = length ? Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / length)) : 0;
				return Math.hypot(x - a[0] - t * (b[0] - a[0]), y - a[1] - t * (b[1] - a[1])) < 0.05;
			})
		);

	it('draws the big rivers from 4× through the reservoirs, so they do not break (owner review, 2026-11-29)', () => {
		expect(shows([32.42, 22.67]), 'Nile in Lake Nasser').toBe(true);
		expect(shows([-99.31, 43.51]), 'Missouri in Lake Francis Case').toBe(true);
		expect(shows([-118.2, 48.4]), 'Columbia in Lake Roosevelt').toBe(true);
		expect(shows([25, 25]), 'no river in the Libyan Desert').toBe(false);
	});

	it('has a tile file for each tile of the list, and no file is larger than approximately 1 MB after gzip', () => {
		for (const [z, keys] of Object.entries(TILES)) {
			expect(readdirSync(`static/map/rivers-${z}`).sort(), `${z}×`).toEqual(keys.map((key) => `${key}.bin`).sort());
			for (const key of keys) expect(readFileSync(`static/map/rivers-${z}/${key}.bin`).length).toBeLessThan(1e6);
		}
		expect(Object.keys(TILES).sort()).toEqual(['16', '64']);
		expect(readFileSync('static/map/rivers-4.bin').length).toBeLessThan(1e6);
	});
});
