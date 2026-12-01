import { describe, it, expect } from 'vitest';
import { packRivers, readRivers, tileKey, tilesAround, unpackRivers } from './rivers.js';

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
