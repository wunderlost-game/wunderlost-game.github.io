import { describe, it, expect } from 'vitest';
import type { MultiLineString, MultiPolygon } from 'geojson';
import { drawStep, globeEdge, globeZoom, inkOf, isFacing, landFeatures, middle, screenView, shapeLabel, unwrap, type World } from './map';
import world from '../../../static/map/world.json';
import world10 from '../../../static/map/world-10m.json';

describe('shapeLabel', () => {
	it('gives the country name for a country', () => {
		expect(shapeLabel({ code: 'FRA' })).toBe('France');
	});

	it('gives the territory and its country for a territory', () => {
		expect(shapeLabel({ code: 'DNK', name: 'Greenland' })).toBe('Greenland (Denmark)');
	});

	it('gives only the name for land that nobody can pick', () => {
		expect(shapeLabel({ code: null, name: 'Western Sahara' })).toBe('Western Sahara');
	});
});

describe('unwrap', () => {
	it('continues the longitude past ±180 where a ring crosses the 180° line', () => {
		const ring = [
			[179, 0],
			[-179, 1],
			[-179, -1],
			[179, 0]
		];
		expect(unwrap(ring)).toEqual([
			[179, 0],
			[181, 1],
			[181, -1],
			[179, 0]
		]);
	});

	it('changes nothing in a ring that does not cross the 180° line', () => {
		const ring = [
			[10, 0],
			[20, 5],
			[10, 5],
			[10, 0]
		];
		expect(unwrap(ring)).toEqual(ring);
	});
});

describe('landFeatures', () => {
	const features = landFeatures(world as unknown as World);

	it('gives one feature for each shape of the real map, with its code and name', () => {
		expect(features.find((f) => f.properties.name === 'Greenland')?.properties.code).toBe('DNK');
		expect(features.filter((f) => f.properties.code === 'RUS' && !f.properties.name)).toHaveLength(1);
	});

	it('has no ring that jumps across the globe, so MapLibre draws no band around it', () => {
		const lines: number[][][] = features.flatMap((f) => (f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.flat() : f.geometry.coordinates));
		const jumps = lines.filter((ring) => ring.some(([x], i) => i > 0 && Math.abs(x - ring[i - 1][0]) > 180));
		expect(jumps).toEqual([]);
		// Russia crosses the 180° line.
		const russia = features.find((f) => f.properties.code === 'RUS')!.geometry as MultiPolygon;
		expect(russia.coordinates.flat(2).some(([x]) => x > 180)).toBe(true);
	});

	it.each([
		['the base map', world],
		['the 10m map', world10]
	])('fills Antarctica in %s: its ring around the South Pole closes through the pole, so MapLibre gets a closed shape', (_, file) => {
		const all = landFeatures(file as unknown as World);
		const poles = all.filter((f) => f.properties.pole === 'fill');
		expect(poles).toHaveLength(1);
		const geometry = poles[0].geometry as MultiPolygon;
		expect(poles[0].properties.code).toBeNull();
		for (const [ring] of geometry.coordinates) {
			expect(ring[ring.length - 1]).toEqual(ring[0]);
			expect(Math.min(...ring.map(([, y]) => y))).toBe(-90);
		}
		// The coast of Antarctica is a line without the edges through the pole, so the coast lines do not cross the land.
		const coasts = all.filter((f) => f.geometry.type === 'MultiLineString');
		expect(coasts[0]?.properties.pole).toBe('line');
		expect(coasts).toHaveLength(1);
		expect(coasts[0].properties.code).toBeNull();
		expect(Math.min(...(coasts[0].geometry as MultiLineString).coordinates.flat().map(([, y]) => y))).toBeGreaterThan(-89);
	});

	it('leaves out a country with no shape (Tuvalu): it has only a dot', () => {
		expect(features.some((f) => f.properties.code === 'TUV')).toBe(false);
	});
});

describe('globeZoom', () => {
	/** The width of the globe on the screen, in pixels, at a MapLibre zoom (globe projection). */
	const width = (zoom: number, latitude: number, distance: number) => {
		const radius = (512 * 2 ** zoom) / (2 * Math.PI) / Math.cos((latitude * Math.PI) / 180);
		// The camera sees the edge of the globe nearer the centre than the radius at the centre point.
		return 2 * radius * Math.sqrt(distance / (distance + 2 * radius));
	};

	it('gives the zoom at which the globe is `size` pixels wide', () => {
		for (const [size, latitude, distance] of [
			[784, 0, 1200],
			[374, 22, 1266],
			[180, -60, 1000]
		])
			expect(width(globeZoom(size, latitude, distance), latitude, distance)).toBeCloseTo(size, 6);
	});

	it('gives a smaller zoom for a centre nearer a pole: MapLibre makes the globe larger there', () => {
		expect(globeZoom(400, 50, 1200)).toBeLessThan(globeZoom(400, 0, 1200));
	});
});

describe('globeEdge', () => {
	it('gives the distance on the screen from the centre of the globe to its edge, for the outline (owner request, 2026-11-29)', () => {
		// At latitude 0 and zoom log2(2π·400 / 512), the globe radius is 400 px. The camera sees the edge at 400·√(1200 / 2000).
		const zoom = Math.log2((2 * Math.PI * 400) / 512);
		expect(globeEdge(zoom, 0, 1200)).toBeCloseTo(400 * Math.sqrt(0.6), 6);
		// At 60° the radius is 800 px: MapLibre makes the globe larger when the centre moves toward a pole.
		expect(globeEdge(zoom, 60, 1200)).toBeCloseTo(800 * Math.sqrt(1200 / 2800), 6);
	});

	it('is half the size that globeZoom gives the globe', () => {
		for (const [size, latitude, distance] of [
			[784, 0, 1200],
			[374, 22, 1266],
			[180, -60, 1000]
		])
			expect(globeEdge(globeZoom(size, latitude, distance), latitude, distance)).toBeCloseTo(size / 2, 6);
	});
});

describe('isFacing', () => {
	// A globe 540 pixels in radius with the camera 1200 pixels from its surface: the edge is 72° from the centre.
	const view = { center: [0, 0] as [number, number], radius: 540, distance: 1200 };

	it('is true for a point on the near side of the globe', () => {
		expect(isFacing([0, 0], view)).toBe(true);
		expect(isFacing([60, 0], view)).toBe(true);
		expect(isFacing([0, -65], view)).toBe(true);
	});

	it('is false for a point behind the edge of the globe', () => {
		expect(isFacing([80, 0], view)).toBe(false);
		expect(isFacing([180, 0], view)).toBe(false);
	});

	it('with a margin, is false for a point nearer the edge than the margin (radians)', () => {
		// The edge is at 72.08°. A margin of 0.2 radians (11.46°) stops at 60.62°.
		expect(isFacing([60, 0], view, 0.2)).toBe(true);
		expect(isFacing([61.5, 0], view, 0.2)).toBe(false);
		expect(isFacing([0, -61.5], view, 0.2)).toBe(false);
	});

	it('with a margin larger than the visible part, is false everywhere', () => {
		// A camera near the surface sees only 3.4° around the centre: a margin of 0.2 radians (11.46°) hides all.
		const near = { center: [0, 0] as [number, number], radius: 540, distance: 1 };
		expect(isFacing([0, 0], near, 0.2)).toBe(false);
		expect(isFacing([1, 0], near, 0.2)).toBe(false);
	});
});

describe('middle', () => {
	it('gives the point in the middle of the points, on the globe', () => {
		const [x, y] = middle([
			[0, 0],
			[90, 0]
		])!;
		expect(x).toBeCloseTo(45);
		expect(y).toBeCloseTo(0);
	});

	it('works across the 180° line', () => {
		const [x] = middle([
			[170, 10],
			[-170, 10]
		])!;
		expect(Math.abs(x)).toBeCloseTo(180);
	});

	it('gives nothing for no points, or for points all around the globe', () => {
		expect(middle([])).toBeNull();
		expect(
			middle([
				[0, 0],
				[90, 0],
				[180, 0],
				[-90, 0]
			])
		).toBeNull();
	});
});

describe('screenView', () => {
	const map = { x: 0, y: 0, w: 100, h: 50 };
	const all = (width: number, height: number) => ({ x: 0, y: 0, w: width, h: height });

	it('is the map box when the screen has the same shape and no overlays', () => {
		expect(screenView(map, 200, 100, [all(200, 100)])).toEqual(map);
	});

	it('fills a wide screen and puts the map in the middle', () => {
		expect(screenView(map, 400, 100, [all(400, 100)])).toEqual({ x: -50, y: 0, w: 200, h: 50 });
	});

	it('puts the map in the middle of the free part', () => {
		// 2 px for each map unit. The free part is 200 px high: map units -25 to 75.
		const free = { x: 0, y: 100, w: 200, h: 200 };
		expect(screenView(map, 200, 400, [free])).toEqual({ x: 0, y: -75, w: 100, h: 200 });
	});

	it('uses the free part that shows the map largest', () => {
		const left = { x: 0, y: 0, w: 200, h: 300 }; // 2 px for each map unit
		const below = { x: 0, y: 250, w: 400, h: 50 }; // 1 px for each map unit
		expect(screenView(map, 400, 300, [below, left])).toEqual({ x: 0, y: -50, w: 200, h: 150 });
	});

	it('still gives a view when the overlays fill the screen', () => {
		const view = screenView(map, 200, 100, [{ x: 0, y: 0, w: -20, h: -60 }]);
		expect([view.w, view.h].every((n) => Number.isFinite(n) && n > 0)).toBe(true);
	});
});

describe('drawStep', () => {
	it('moves the drawn part of a layer of marks toward its target and stops there (owner request, 2026-11-29)', () => {
		expect(drawStep(0, 1, 0.25)).toBe(0.25);
		expect(drawStep(0.9, 1, 0.25)).toBe(1);
		expect(drawStep(1, 0, 0.25)).toBe(0.75);
		expect(drawStep(0.1, 0, 0.25)).toBe(0);
		expect(drawStep(1, 1, 0.25)).toBe(1);
	});
});

describe('inkOf', () => {
	it('shows nothing of a mark before it is drawn and all of it after', () => {
		expect(inkOf(0)).toEqual({ line: 0, fill: 0 });
		expect(inkOf(1)).toEqual({ line: 1, fill: 1 });
	});

	it('draws the lines of a mark first and then its colour, like a pen', () => {
		const [early, middle, late] = [0.2, 0.5, 0.8].map(inkOf);
		expect(early.line).toBeGreaterThan(0);
		expect(early.fill).toBe(0);
		expect(middle.line).toBeGreaterThan(middle.fill);
		expect(late.line).toBe(1);
		expect(late.fill).toBeGreaterThan(0);
		expect(late.fill).toBeLessThan(1);
	});
});
