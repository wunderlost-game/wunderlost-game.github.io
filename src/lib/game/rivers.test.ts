import { describe, it, expect } from 'vitest';
import { bandsOf, packRivers, readRivers, tileKey, tilesAround, unpackRivers } from './rivers.js';

const river = (coordinates: number[][][], w = 1) => ({ type: 'Feature' as const, properties: { w }, geometry: { type: 'MultiLineString' as const, coordinates } });

describe('bandsOf (item M: the rivers draw from the source to the end)', () => {
	it('cuts each line into pieces of the same length from its first point (the source), with the band in b', () => {
		const out = bandsOf([river([[[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]]])], 4);
		expect(out.map((f) => f.properties)).toEqual([0, 1, 2, 3].map((b) => ({ w: 1, b })));
		expect(out.map((f) => f.geometry.coordinates)).toEqual([[[[0, 0], [1, 0]]], [[[1, 0], [2, 0]]], [[[2, 0], [3, 0]]], [[[3, 0], [4, 0]]]]);
	});

	it('cuts only at the points of the line: a segment goes whole into the band of its middle', () => {
		expect(bandsOf([river([[[0, 0], [3, 0]]])], 3).map((f) => f.geometry.coordinates)).toEqual([[], [[[0, 0], [3, 0]]], []]);
		// The middles are at 0.25, 0.75 and 2.5 of 4: the first two segments join in band 0.
		const out = bandsOf([river([[[0, 0], [0.5, 0], [1, 0], [4, 0]]])], 4);
		expect(out.map((f) => f.geometry.coordinates)).toEqual([[[[0, 0], [0.5, 0], [1, 0]]], [], [[[1, 0], [4, 0]]], []]);
	});

	it('adds at most one point for each band edge, so the files stay small', () => {
		const line = Array.from({ length: 101 }, (_, i) => [i * 0.01, 45]);
		const points = (n: number) => bandsOf([river([line.slice(0, n)])], 10).flatMap((f) => f.geometry.coordinates).flat().length;
		expect(points(101)).toBe(101 + 9);
		expect(points(2)).toBe(2);
	});

	it('keeps each line of a width group, and the pieces of a line join end to end', () => {
		const out = bandsOf([river([[[0, 0], [1, 0], [2, 0]], [[10, 10], [10, 12], [10, 14]]], 0.45)], 2);
		expect(out).toEqual([
			river([[[0, 0], [1, 0]], [[10, 10], [10, 12]]], 0.45),
			river([[[1, 0], [2, 0]], [[10, 12], [10, 14]]], 0.45)
		].map((f, b) => ({ ...f, properties: { ...f.properties, b } })));
	});

	it('measures a degree of longitude shorter far from the equator, as on the globe', () => {
		// At 60° N a degree of longitude is half a degree of latitude: the first 3° east are as long as 1.5° north. So the
		// middle of the second segment is at 2 of 4.5, in the first half.
		const [first] = bandsOf([river([[[0, 60], [3, 60], [3, 61], [3, 62], [3, 63]]])], 2)[0].geometry.coordinates;
		expect(first).toEqual([[0, 60], [3, 60], [3, 61]]);
	});

	it('draws a river that the file cuts at a width step as one river: the next piece takes the later bands', () => {
		const out = bandsOf([river([[[0, 0], [1, 0]]], 1), river([[[1, 0], [2, 0], [3, 0]]], 2)], 3);
		expect(out.map((f) => [f.properties.w, f.properties.b, f.geometry.coordinates])).toEqual([
			[1, 0, [[[0, 0], [1, 0]]]],
			[1, 1, []],
			[1, 2, []],
			[2, 0, []],
			[2, 1, [[[1, 0], [2, 0]]]],
			[2, 2, [[[2, 0], [3, 0]]]]
		]);
	});

	it('starts all sources at once, and a river goes on from the end of its longest branch', () => {
		// The main river is 2 long to the confluence at [2, 0], the side river 1. After the confluence the river goes on at 2 of 4.
		const main = [[0, 0], [1, 0], [2, 0]];
		const side = [[2, 1], [2, 0]];
		const on = [[2, 0], [3, 0], [4, 0]];
		const out = bandsOf([river([main, side, on])], 4);
		expect(out.map((f) => f.geometry.coordinates)).toEqual([[[[0, 0], [1, 0]], side], [[[1, 0], [2, 0]]], [[[2, 0], [3, 0]]], [[[3, 0], [4, 0]]]]);
	});

	it('draws each river network in all the bands, so a short river takes as long as a long one', () => {
		const out = bandsOf([river([[[10, 10], [10.5, 10], [11, 10]], [[0, 0], [5, 0], [10, 0]]])], 2);
		expect(out.map((f) => f.geometry.coordinates)).toEqual([[[[10, 10], [10.5, 10]], [[0, 0], [5, 0]]], [[[10.5, 10], [11, 10]], [[5, 0], [10, 0]]]]);
	});

	it('keeps each segment of a network once, in its order along the line', () => {
		const lines = [[[0, 0], [1, 0], [2, 0]], [[2, 1], [2, 0]], [[2, 0], [3, 0], [3.5, 0], [4, 0]]];
		const segments = (ls: number[][][]) => ls.flatMap((l) => l.slice(1).map((p, i) => `${l[i]}>${p}`)).sort();
		for (const bands of [1, 3, 10]) expect(segments(bandsOf([river(lines)], bands).flatMap((f) => f.geometry.coordinates))).toEqual(segments(lines));
	});

	it('does not loop on a ring of lines (bad data), and keeps each line', () => {
		const out = bandsOf([river([[[0, 0], [1, 0]], [[1, 0], [0, 0]]])], 2);
		expect(out.flatMap((f) => f.geometry.coordinates)).toHaveLength(2);
	});

	it('puts a line with no length in the first band', () => {
		const out = bandsOf([river([[[5, 5], [5, 5]]])], 3);
		expect(out.map((f) => f.geometry.coordinates)).toEqual([[[[5, 5], [5, 5]]], [], []]);
	});
});

describe('packRivers and unpackRivers', () => {
	const lines = [
		{ w: 1.35, points: [[1.234, 2.345], [1.25, 2.4], [1.3, 2.4]] },
		{ w: 0.45, points: [[-179.987, -59.5], [179.994, 70.001]] },
		{ w: 1.35, points: [[10, 45], [10.004, 45.004], [10.5, 45.5]] }
	];

	it('gives back the lines, grouped by width from the thinnest, with the coordinates rounded to the digits', () => {
		expect(unpackRivers(packRivers(lines, 2))).toEqual({
			type: 'FeatureCollection',
			features: [
				{ type: 'Feature', properties: { w: 0.45 }, geometry: { type: 'MultiLineString', coordinates: [[[-179.99, -59.5], [179.99, 70]]] } },
				{
					type: 'Feature',
					properties: { w: 1.35 },
					geometry: { type: 'MultiLineString', coordinates: [[[1.23, 2.35], [1.25, 2.4], [1.3, 2.4]], [[10, 45], [10.5, 45.5]]] }
				}
			]
		});
	});

	it('keeps 3 digits for the fine levels', () => {
		expect(unpackRivers(packRivers([lines[2]], 3)).features[0].geometry.coordinates).toEqual([[[10, 45], [10.004, 45.004], [10.5, 45.5]]]);
	});

	it('leaves out a line that has less than 2 points after the rounding', () => {
		expect(unpackRivers(packRivers([{ w: 1, points: [[5, 5], [5.001, 5.001]] }], 2)).features).toEqual([]);
	});

	it('is not GeoJSON and is small: approximately 2 bytes for each coordinate of a short step', () => {
		const bytes = packRivers([{ w: 1, points: Array.from({ length: 1000 }, (_, i) => [10 + i * 0.05, 45 + (i % 3) * 0.01]) }], 3);
		expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('WLRV');
		expect(bytes.length).toBeLessThan(1000 * 2 * 2 + 20);
	});

	it('reads a file that the build stored with gzip, and a file that the server already opened', async () => {
		const packed = packRivers(lines, 2);
		const gzip = await new Response(new Blob([packed as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
		expect(await readRivers(gzip)).toEqual(unpackRivers(packed));
		expect(await readRivers(packed.buffer as ArrayBuffer)).toEqual(unpackRivers(packed));
	});

	it('does not read a file of another kind', () => {
		expect(() => unpackRivers(new TextEncoder().encode('{"type":"FeatureCollection"}'))).toThrow(/river/);
	});
});

describe('tileKey', () => {
	it('names the tile by its column from 180° W and its row from 90° S', () => {
		expect(tileKey([-180, -90], 10)).toBe('0_0');
		expect(tileKey([13.6, 47.7], 10)).toBe('19_13');
		expect(tileKey([179.99, 89.99], 30)).toBe('11_5');
	});
});

describe('tilesAround', () => {
	it('gives the tiles that touch the box round the centre', () => {
		expect(tilesAround([13.6, 47.7], 1, 10).sort()).toEqual(['19_13']);
		expect(tilesAround([10, 40], 1, 10).sort()).toEqual(['18_12', '18_13', '19_12', '19_13']);
	});

	it('makes the box wider away from the equator, where a degree of longitude is shorter', () => {
		expect(tilesAround([15, 60], 4, 10).sort()).toEqual(['18_14', '18_15', '19_14', '19_15', '20_14', '20_15'].sort());
	});

	it('goes across the 180° line', () => {
		expect(tilesAround([179, -40], 2, 30).sort()).toEqual(['0_1', '11_1']);
	});

	it('gives the same tiles for a longitude that is more than one turn off the map (MapLibre can give one)', () => {
		expect(tilesAround([-710, 40], 1, 10).sort()).toEqual(tilesAround([10, 40], 1, 10).sort());
		expect(tilesAround([730, 40], 1, 10).sort()).toEqual(tilesAround([10, 40], 1, 10).sort());
	});

	it('takes the full row of tiles when the box goes over a pole', () => {
		expect(tilesAround([0, -89], 2, 30).sort()).toEqual(Array.from({ length: 12 }, (_, c) => `${c}_0`).sort());
	});
});
