import { describe, it, expect } from 'vitest';
import type { MultiLineString, MultiPolygon } from 'geojson';
import { geoDistance, geoGraticule10 } from 'd3-geo';
import { outside } from './dial';
import { DRAW_MS, GRATICULE, RIVER_BANDS, bandOpacity, riverOpacity, riverSteps, clipToCap, d3Winding, drawAmount, drawMode, drawStep, fitFactor, globeEdge, globeZoom, horizonAngle, inkOf, isFacing, landFeatures, middle, middleFit, shapeLabel, tallFit, unwrap, washOf, type World } from './map';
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

describe('fitFactor', () => {
	// The start globe is 300 px wide. FAR: a camera so far away that the view has no perspective.
	const [SIZE, FAR] = [300, 1e9];

	it('gives the largest factor when the points are near the centre', () => {
		expect(fitFactor([[0, 0], [5, 5]], [0, 0], 1.5, SIZE, FAR)).toBe(1.5);
	});

	it('gives a smaller factor when a point is further away, so that it stays inside the start size of the globe', () => {
		// 45° from the centre: sin 45° of the globe radius from the middle. 0.9 of the start radius at the factor.
		const f = fitFactor([[45, 0], [-10, 0]], [0, 0], 1.5, SIZE, FAR);
		expect(f).toBeCloseTo(0.9 / Math.sin(Math.PI / 4));
	});

	it('keeps the point inside 0.9 of the start radius with the perspective camera of a phone (review, 2026-11-29)', () => {
		// The globe is larger than its edge on the screen, so a point near the middle is further out than sin θ globe edges.
		const distance = 1266;
		const theta = Math.asin(0.6);
		const f = fitFactor([[(theta * 180) / Math.PI, 0]], [0, 0], 1.5, SIZE, distance);
		// The point on the screen at that factor: the globe radius from globeZoom, and the camera `distance` from the middle.
		const R = (512 * 2 ** globeZoom(SIZE * f, 0, distance)) / (2 * Math.PI);
		const away = (distance * R * Math.sin(theta)) / (distance + R * (1 - Math.cos(theta)));
		expect(away).toBeLessThanOrEqual(0.9 * (SIZE / 2) + 1e-6);
		expect(away, 'the largest factor that fits').toBeGreaterThan(0.9 * (SIZE / 2) - 0.5);
	});

	it('gives 1 (the start size) when a point is far away, or on the far side of the globe', () => {
		expect(fitFactor([[80, 0]], [0, 0], 1.5, SIZE, FAR)).toBe(1);
		expect(fitFactor([[0, 0], [170, 0]], [0, 0], 1.5, SIZE, FAR)).toBe(1);
		// A point exactly opposite the centre: a rounding error must not give NaN.
		expect(fitFactor([[180, 0]], [0, 0], 1.5, SIZE, FAR)).toBe(1);
	});

	it('gives the largest factor for no points', () => {
		expect(fitFactor([], [0, 0], 1.5, SIZE, FAR)).toBe(1.5);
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

describe('washOf', () => {
	it('gives a pick the pick wash while the player picks, and no wash to the other countries', () => {
		expect(washOf('FRA', ['FRA', 'DEU'], null)).toBe('pick');
		expect(washOf('ITA', ['FRA', 'DEU'], null)).toBeNull();
	});

	it('on the reveal: a right pick, a wrong pick, a missed answer, and no wash to the other countries', () => {
		const answers = ['DEU', 'CZE', 'AUT'];
		expect(washOf('DEU', ['DEU', 'FRA'], answers)).toBe('right');
		expect(washOf('FRA', ['DEU', 'FRA'], answers)).toBe('wrong');
		expect(washOf('AUT', ['DEU', 'FRA'], answers)).toBe('missed');
		expect(washOf('ITA', ['DEU', 'FRA'], answers)).toBeNull();
	});
});

describe('tallFit (owner, 2026-11-30: "I want the circle to be larger on a phone")', () => {
	// A phone 393 px wide: the free part between the question and the picks bar, the zoom ring and its caps at the bottom
	// left, the fold button at the bottom middle, and the two buttons at the bottom right.
	const free = { x: 8, y: 82, w: 377, h: 420 };
	const round = [{ x: 50, y: 460, r: 37.2 }, { x: 105, y: 440, r: 9 }, { x: 105, y: 480, r: 9 }, { x: 196.5, y: 502, r: 13.5 }];
	const boxes = [{ x: 289, y: 458, w: 96, h: 44 }];

	it('is the circle of middleFit when no control is in the way', () => {
		expect(tallFit(free)).toEqual(middleFit([free]));
	});

	it('moves the circle up, away from the controls at the bottom, and makes it larger', () => {
		const [mid, tall] = [middleFit([free], round, boxes, 8), tallFit(free, round, boxes, 8)];
		expect(tall.x).toBe(mid.x);
		expect(tall.y).toBeLessThan(mid.y);
		// In the middle, the + cap of the zoom ring limits the circle to 157 px. At the top of the free part it is 181 px.
		expect(mid.r).toBeCloseTo(157, 0);
		expect(tall.r).toBeGreaterThan(180);
		expect(tall.r).toBeLessThanOrEqual(free.w / 2);
	});

	it('keeps the gap to each control and stays in the free part', () => {
		const { x, y, r } = tallFit(free, round, boxes, 8);
		for (const c of round) expect(Math.hypot(c.x - x, c.y - y) - c.r - r).toBeGreaterThanOrEqual(8 - 1e-6);
		for (const b of boxes) expect(Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) - r).toBeGreaterThanOrEqual(8 - 1e-6);
		expect(y - r).toBeGreaterThanOrEqual(free.y);
		expect(y + r).toBeLessThanOrEqual(free.y + free.h);
	});

	it('of the places with the largest circle, takes the place nearest the middle', () => {
		const part = { x: 0, y: 0, w: 200, h: 600 };
		// No control is in the way: the circle stays in the middle.
		expect(tallFit(part)).toEqual({ x: 100, y: 300, r: 100 });
		// A control under the middle: the full width is possible from y = 282 up. The circle goes only as far up as necessary.
		expect(tallFit(part, [{ x: 100, y: 430, r: 40 }], [], 8)).toEqual({ x: 100, y: 282, r: 100 });
	});

	it('in a low free part, takes all the height that the controls leave', () => {
		const low = { x: 8, y: 82, w: 377, h: 300 };
		const tall = tallFit(low, [{ x: 50, y: 340, r: 37.2 }, { x: 105, y: 320, r: 9 }, { x: 105, y: 360, r: 9 }], [{ x: 289, y: 338, w: 96, h: 44 }], 8);
		expect(tall.r).toBeGreaterThan(middleFit([low], [{ x: 50, y: 340, r: 37.2 }, { x: 105, y: 320, r: 9 }, { x: 105, y: 360, r: 9 }], [{ x: 289, y: 338, w: 96, h: 44 }], 8).r + 10);
		expect(tall.y - tall.r).toBeGreaterThanOrEqual(low.y);
	});
});

describe('middleFit', () => {
	it('puts the circle in the middle of the free part, as large as the part lets it be', () => {
		expect(middleFit([{ x: 0, y: 100, w: 200, h: 300 }])).toEqual({ x: 100, y: 250, r: 100 });
	});

	it('uses the free part that shows the circle largest', () => {
		const left = { x: 0, y: 0, w: 200, h: 300 };
		const below = { x: 0, y: 250, w: 400, h: 50 };
		expect(middleFit([below, left])).toEqual({ x: 100, y: 150, r: 100 });
	});

	it('stays as large when the controls are not near', () => {
		expect(middleFit([{ x: 0, y: 0, w: 400, h: 400 }], [{ x: 10, y: 10, r: 10 }], [{ x: 380, y: 380, w: 20, h: 20 }], 8)).toEqual({ x: 200, y: 200, r: 200 });
	});

	it('stays in the middle and gets only as small as the nearest control makes it, with the gap', () => {
		const free = { x: 0, y: 0, w: 400, h: 400 };
		const ring = { x: 60, y: 340, r: 40 };
		const buttons = { x: 330, y: 330, w: 60, h: 60 };
		const { x, y, r } = middleFit([free], [ring], [buttons], 8);
		expect([x, y]).toEqual([200, 200]);
		expect(r).toBeCloseTo(Math.hypot(140, 140) - 40 - 8, 6);
	});

	it('takes a round control as a circle, not as its box', () => {
		// The box round the ring would make the globe smaller: hypot(100, 100) − 8 = 133.4.
		const { r } = middleFit([{ x: 0, y: 0, w: 400, h: 400 }], [{ x: 60, y: 340, r: 40 }], [], 8);
		expect(r).toBeGreaterThan(149);
	});

	it('still gives a circle when the overlays fill the screen', () => {
		const { r } = middleFit([{ x: 0, y: 0, w: -20, h: -60 }], [{ x: 0, y: 0, r: 50 }]);
		expect(Number.isFinite(r) && r > 0).toBe(true);
	});
});

describe('middleFit and tallFit with the ring set (lens ring, 2026-11-30)', () => {
	type Part = { x: number; y: number; r?: number; w?: number; h?: number };
	/** The parts of the ring set of the fit on the screen: the caps (circles) and the plate (a box). */
	const parts = ({ x, y, r }: { x: number; y: number; r: number }): Part[] => {
		const o = outside(r);
		return [...o.round.map((c) => ({ x: x + c.x, y: y + c.y, r: c.r })), ...o.boxes.map((b) => ({ x: x + b.x, y: y + b.y, w: b.w, h: b.h }))];
	};
	/** The box of a part. */
	const boxOf = (p: Part) => (p.r !== undefined ? { x: p.x - p.r, y: p.y - p.r, w: 2 * p.r, h: 2 * p.r } : { x: p.x, y: p.y, w: p.w!, h: p.h! });
	/** The space from a part to a control: a circle or a box. */
	const space = (p: Part, c: { x: number; y: number; r?: number; w?: number; h?: number }) => {
		if (p.r !== undefined && c.r !== undefined) return Math.hypot(p.x - c.x, p.y - c.y) - p.r - c.r;
		const [a, b] = [boxOf(p), boxOf(c as Part)];
		const gap = (o: number, ow: number, q: number, qw: number) => Math.max(o - (q + qw), 0, q - (o + ow));
		// A box and a circle: the distance from the centre of the circle to the box, less the radius.
		if (p.r !== undefined || c.r !== undefined) {
			const [circle, box] = p.r !== undefined ? [p, b] : [c as Part, a];
			return Math.hypot(Math.max(box.x - circle.x, 0, circle.x - box.x - box.w), Math.max(box.y - circle.y, 0, circle.y - box.y - box.h)) - circle.r!;
		}
		return Math.hypot(gap(a.x, a.w, b.x, b.w), gap(a.y, a.h, b.y, b.h));
	};
	const inFree = (p: Part, f: { x: number; y: number; w: number; h: number }) => {
		const b = boxOf(p);
		return b.x >= f.x - 1e-6 && b.y >= f.y - 1e-6 && b.x + b.w <= f.x + f.w + 1e-6 && b.y + b.h <= f.y + f.h + 1e-6;
	};

	it('keeps the caps and the plate in the free part: on a phone the circle gets a little smaller than the width', () => {
		const free = { x: 8, y: 100, w: 374, h: 600 };
		const fit = middleFit([free], [], [], 8, outside);
		expect(parts(fit)).toHaveLength(3);
		for (const p of parts(fit)) expect(inFree(p, free), JSON.stringify(p)).toBe(true);
		expect(fit.r).toBeLessThan(187);
		// As large as the parts let it be: 0.5 px more puts a cap out of the free part.
		expect(fit.r).toBeGreaterThan(180);
		expect(parts({ ...fit, r: fit.r + 0.5 }).every((p) => inFree(p, free))).toBe(false);
	});

	it('keeps the gap from each control to the caps and the plate, not only to the circle', () => {
		const free = { x: 0, y: 0, w: 600, h: 600 };
		// A box near the bottom left corner, where the plate is, and a round control near the bottom right, where the caps are.
		const round = [{ x: 560, y: 560, r: 30 }];
		const boxes = [{ x: 0, y: 540, w: 70, h: 60 }];
		const plain = middleFit([free], round, boxes, 8);
		const fit = middleFit([free], round, boxes, 8, outside);
		expect([fit.x, fit.y]).toEqual([300, 300]);
		expect(fit.r).toBeLessThan(plain.r);
		for (const p of parts(fit)) {
			expect(inFree(p, free)).toBe(true);
			for (const c of [...round, ...boxes]) expect(space(p, c), JSON.stringify([p, c])).toBeGreaterThanOrEqual(8 - 1e-6);
		}
		expect(parts({ ...fit, r: fit.r + 0.5 }).some((p) => !inFree(p, free) || [...round, ...boxes].some((c) => space(p, c) < 8))).toBe(true);
	});

	it('tallFit moves the ring set up, away from a control at the bottom, and keeps all its parts clear', () => {
		const free = { x: 8, y: 82, w: 377, h: 520 };
		const round = [{ x: 196.5, y: 602, r: 13.5 }, { x: 30, y: 104, r: 13.5 }];
		const boxes = [{ x: 289, y: 82, w: 96, h: 44 }];
		const mid = middleFit([free], round, boxes, 8, outside);
		const tall = tallFit(free, round, boxes, 8, outside);
		expect(tall.r).toBeGreaterThanOrEqual(mid.r);
		expect(parts(tall)).toHaveLength(3);
		for (const p of parts(tall)) {
			expect(inFree(p, free)).toBe(true);
			for (const c of [...round, ...boxes]) expect(space(p, c)).toBeGreaterThanOrEqual(8 - 1e-6);
		}
		for (const c of round) expect(Math.hypot(c.x - tall.x, c.y - tall.y) - c.r - tall.r).toBeGreaterThanOrEqual(8 - 1e-6);
		// The circle is as wide as the caps at the sides let it be.
		expect(tall.r).toBeGreaterThan(180);
	});

	it('tallFit stays in the middle when the width limits the ring set everywhere (center.mjs, 2026-11-30: the circle went 120 px up for no gain)', () => {
		// A phone of 390 x 844 with the picks box closed: the home control and the buttons at the top, the fold button at the bottom.
		const free = { x: 8, y: 92, w: 374, h: 654 };
		const tall = tallFit(free, [{ x: 30, y: 114, r: 13.5 }, { x: 195, y: 754, r: 13.5 }], [{ x: 286, y: 92, w: 96, h: 44 }], 8, outside);
		const mid = middleFit([free], [{ x: 30, y: 114, r: 13.5 }, { x: 195, y: 754, r: 13.5 }], [{ x: 286, y: 92, w: 96, h: 44 }], 8, outside);
		expect(Math.abs(tall.y - (free.y + free.h / 2))).toBeLessThanOrEqual(1);
		expect(tall.r).toBeCloseTo(mid.r, 3);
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

describe('bandOpacity (item M, owner 2026-12-01: "drawn from one end to another (from the source to their end)")', () => {
	const bands = (progress: number, mode: 'draw' | 'erase') => Array.from({ length: RIVER_BANDS }, (_, b) => bandOpacity(progress, b, mode));
	const all = (n: number) => Array<number>(RIVER_BANDS).fill(n);

	it('draws the bands of a river line from its source: band b shows while the draw goes from b to b + 1 of the bands', () => {
		expect(bands(0, 'draw')).toEqual(all(0));
		expect(bands(1, 'draw')).toEqual(all(1));
		const half = bands(5.5 / RIVER_BANDS, 'draw');
		expect(half.slice(0, 5)).toEqual([1, 1, 1, 1, 1]);
		expect(half[5]).toBeCloseTo(0.5);
		expect(half.slice(6)).toEqual(all(0).slice(6));
	});

	it('erases from the source too: the bands near the source go first', () => {
		expect(bands(1, 'erase')).toEqual(all(1));
		expect(bands(0, 'erase')).toEqual(all(0));
		// 2.5 bands of the line are gone.
		const part = bands(1 - 2.5 / RIVER_BANDS, 'erase');
		expect(part.slice(0, 2)).toEqual([0, 0]);
		expect(part[2]).toBeCloseTo(0.5);
		expect(part.slice(3)).toEqual(all(1).slice(3));
	});

	it('changes a little with each small step of the progress, so a draw never jumps', () => {
		for (const mode of ['draw', 'erase'] as const)
			for (let i = 0; i < 100; i++) {
				const [a, b] = [bands(i / 100, mode), bands((i + 1) / 100, mode)];
				expect(Math.max(...a.map((x, k) => Math.abs(x - b[k])))).toBeLessThanOrEqual(RIVER_BANDS / 100 + 1e-9);
			}
	});
});

describe('riverOpacity', () => {
	it('draws a river level at rest as one layer, with its bands off: ten band layers cost ten draws of each tile', () => {
		for (const mode of ['draw', 'erase'] as const) {
			expect(riverOpacity(1, mode)).toEqual({ level: 1, bands: Array<number>(RIVER_BANDS).fill(0) });
			expect(riverOpacity(0, mode)).toEqual({ level: 0, bands: Array<number>(RIVER_BANDS).fill(0) });
		}
	});

	it('shows only the bands during a draw or an erase', () => {
		for (const [progress, mode] of [[0.55, 'draw'], [0.01, 'draw'], [0.75, 'erase'], [0.99, 'erase']] as const)
			expect(riverOpacity(progress, mode)).toEqual({ level: 0, bands: Array.from({ length: RIVER_BANDS }, (_, b) => bandOpacity(progress, b, mode)) });
	});
});

describe('riverSteps (item M: a finer level of rivers draws over the coarser level)', () => {
	// The levels 4×, 16× and 64×: a level at rest that shows, one that does not show, and one that is not loaded.
	const level = (over: Partial<Parameters<typeof riverSteps>[0][number]> = {}) => ({ open: true, shown: false, drawn: 0, ready: true, loaded: true, ...over });
	const drawnLevel = (over = {}) => level({ shown: true, drawn: 1, ...over });
	const on = (levels: Parameters<typeof riverSteps>[0]) => riverSteps(levels).map((s) => s.on);

	it('starts a level at its gate when its tiles are loaded, and draws it, while the coarser level stays under it', () => {
		expect(riverSteps([drawnLevel(), level(), level({ open: false })])).toEqual([
			{ on: true, instant: false },
			{ on: true, instant: false },
			{ on: false, instant: false }
		]);
		expect(on([drawnLevel(), level({ loaded: false }), level({ open: false })])).toEqual([true, false, false]);
	});

	it('takes the coarser level away at once when the finer level has its files of the view and has drawn', () => {
		expect(riverSteps([drawnLevel(), drawnLevel(), level({ open: false })])[0]).toEqual({ on: false, instant: true });
		expect(on([drawnLevel(), drawnLevel({ drawn: 0.6 }), level({ open: false })])).toEqual([true, true, false]);
		expect(on([drawnLevel(), drawnLevel({ ready: false }), level({ open: false })])).toEqual([true, true, false]);
	});

	it('keeps the 4× level away when the 64× level takes the place of the 16× level', () => {
		expect(on([level(), drawnLevel(), drawnLevel()])).toEqual([false, false, true]);
		expect(riverSteps([level(), drawnLevel(), drawnLevel()])[1]).toEqual({ on: false, instant: true });
	});

	it('on a zoom out, brings the coarser level back at once, and the finer level erases', () => {
		expect(riverSteps([level(), drawnLevel({ open: false }), level({ open: false })])).toEqual([
			{ on: true, instant: true },
			{ on: false, instant: false },
			{ on: false, instant: false }
		]);
		// From 64× to 16×: the 16× level comes back at once under the 64× level, so the 4× level stays away.
		const steps = riverSteps([level(), level(), drawnLevel({ open: false })]);
		expect(steps.map((s) => s.on)).toEqual([false, true, false]);
		expect(steps[1].instant).toBe(true);
	});
});

describe('drawMode', () => {
	it('starts a draw or an erase from rest, and keeps it when the target changes on the way, so the pen goes back from where it is', () => {
		expect(drawMode(0, 1, 'erase')).toBe('draw');
		expect(drawMode(1, 0, 'draw')).toBe('erase');
		expect(drawMode(0.4, 0, 'draw')).toBe('draw');
		expect(drawMode(0.4, 1, 'erase')).toBe('erase');
	});
});

describe('drawAmount', () => {
	it('draws a layer of marks in or out over DRAW_MS, like a pen, while the zoom does not go out', () => {
		expect(drawAmount(1, DRAW_MS / 2, 0)).toBe(0.5);
		expect(drawAmount(0, DRAW_MS / 2, 0)).toBe(0.5);
		// A zoom in does not change the speed of the drawing.
		expect(drawAmount(1, DRAW_MS / 2, -1)).toBe(0.5);
		expect(drawAmount(0, DRAW_MS / 2, -1)).toBe(0.5);
	});

	it('takes the marks away within 0.2 zoom levels of a zoom out, so they go fast on a quick zoom out (owner, 2026-11-29)', () => {
		// A quick zoom out: 3 MapLibre zoom levels in 500 ms, frames 16 ms apart. All of a layer goes in at most 4 frames.
		const frame = drawAmount(0, 16, (3 * 16) / 500);
		expect(4 * frame).toBeGreaterThanOrEqual(1);
		// 0.2 zoom levels out take away all of a layer, also in one frame.
		expect(drawAmount(0, 0, 0.2)).toBeCloseTo(1);
		// The zoom out does not draw a layer in faster.
		expect(drawAmount(1, 16, 0.2)).toBeCloseTo(16 / DRAW_MS);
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

describe('clipToCap (the sweep of a pick, owner report of 2026-11-30)', () => {
	type P = [number, number];
	const square = (w: number, s: number, e: number, n: number): P[][] => [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
	const degrees = (a: P, b: P) => (geoDistance(a, b) * 180) / Math.PI;
	const inCap = (rings: P[][], angle: number) => rings.flat().every((p) => degrees(p, [0, 0]) <= angle + 0.01);

	it('keeps a part inside the cap as it is, without the closing point', () => {
		const rings = clipToCap(d3Winding(square(-2, -2, 2, 2)), [0, 0], 10);
		expect(rings).toHaveLength(1);
		expect(rings[0]).toHaveLength(4);
		for (const corner of [[-2, -2], [2, -2], [2, 2], [-2, 2]] as P[]) expect(rings[0].some((p) => degrees(p, corner) < 1e-6)).toBe(true);
	});

	it('cuts a part that goes over the edge of the cap along the edge, and keeps the part in the cap', () => {
		const rings = clipToCap(d3Winding(square(5, -5, 40, 5)), [0, 0], 10);
		expect(rings).toHaveLength(1);
		expect(inCap(rings, 10)).toBe(true);
		expect(rings[0].some((p) => degrees(p, [5, -5]) < 1e-6)).toBe(true);
		expect(rings[0].some((p) => Math.abs(degrees(p, [0, 0]) - 10) < 0.01)).toBe(true);
	});

	it('gives the whole cap when the cap is inside the part', () => {
		const rings = clipToCap(d3Winding(square(-30, -30, 30, 30)), [0, 0], 10);
		expect(rings).toHaveLength(1);
		expect(rings[0].length).toBeGreaterThan(20);
		expect(rings[0].every((p) => Math.abs(degrees(p, [0, 0]) - 10) < 0.01)).toBe(true);
	});

	it('gives nothing for a part outside the cap, also on the far side of the globe', () => {
		expect(clipToCap(d3Winding(square(100, -5, 110, 5)), [0, 0], 10)).toEqual([]);
		expect(clipToCap(d3Winding(square(175, -5, -175, 5)), [0, 0], 60)).toEqual([]);
	});

	it('reads a part the same way in either winding', () => {
		const ring = square(5, -5, 40, 5)[0];
		const turned = [[...ring].reverse()];
		expect(clipToCap(d3Winding(turned), [0, 0], 10).flat().length).toBe(clipToCap(d3Winding([ring]), [0, 0], 10).flat().length);
	});
});

describe('horizonAngle', () => {
	it('is 90° far from the globe and gets smaller as the camera comes near, as for isFacing', () => {
		expect(horizonAngle({ radius: 1, distance: 1e9 })).toBeCloseTo(90, 3);
		expect(horizonAngle({ radius: 1000, distance: 1000 })).toBeCloseTo(60, 6);
		const view = { center: [0, 0] as [number, number], radius: 1000, distance: 1000 };
		expect(isFacing([59.9, 0], view)).toBe(true);
		expect(isFacing([60.1, 0], view)).toBe(false);
	});
});

describe('GRATICULE', () => {
	const meridians = GRATICULE.coordinates.filter((line) => line.every((p) => p[0] === line[0][0]));

	// The globes project with precision(0), so d3 draws a straight line between two points. geoGraticule10 gives a meridian only
	// 2 points (3 on the 4 main meridians): each was 1 or 2 straight chords on the globe (owner, 2026-12-01).
	it('has a point at least every 2.5° of latitude on each of the 36 meridians', () => {
		const steps = meridians.flatMap((line) => line.slice(1).map((p, i) => Math.abs(p[1] - line[i][1])));
		expect(meridians).toHaveLength(36);
		expect(Math.max(...steps)).toBeLessThanOrEqual(2.5 + 1e-9);
		// The added points are in order from south to north.
		expect(meridians.every((line) => line.every((p, i) => i === 0 || p[1] > line[i - 1][1]))).toBe(true);
	});

	it('has the lines of geoGraticule10, with the same end points', () => {
		const ends = (lines: number[][][]) => lines.map((line) => [line[0], line.at(-1)]);
		expect(ends(GRATICULE.coordinates)).toEqual(ends(geoGraticule10().coordinates));
	});
});
