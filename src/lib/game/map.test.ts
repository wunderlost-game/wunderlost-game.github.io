import { describe, it, expect } from 'vitest';
import { zoomIdentity } from 'd3-zoom';
import { pinPoints, resetPoint, screenView, shapeLabel, type MapShape } from './map';
import world from '../../../static/map/world.json';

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

describe('pinPoints', () => {
	it('uses the dot of a small country', () => {
		expect(pinPoints([{ code: 'TUV', dot: [999, 300] }]).get('TUV')).toEqual([999, 300]);
	});

	it('uses the centre of the box around the largest part of the main shape', () => {
		const shape: MapShape = { code: 'USA', d: 'M100,100L200,100L200,150ZM10,10L12,10L12,12Z' };
		expect(pinPoints([shape]).get('USA')).toEqual([150, 125]);
	});

	it('ignores territories and land that nobody can pick', () => {
		const points = pinPoints([
			{ code: 'DNK', d: 'M0,0L4,0L4,4Z' },
			{ code: 'DNK', name: 'Greenland', d: 'M100,0L300,0L300,200Z' },
			{ code: null, name: 'Western Sahara', d: 'M0,0L1,1L0,1Z' }
		]);
		expect([...points]).toEqual([['DNK', [2, 2]]]);
	});

	it('puts the pin of each country on the real map inside its largest part', () => {
		// Ray casting over the parts of a path. The largest bounding box is the part that pinPoints uses.
		const inside = ([px, py]: [number, number], ring: number[][]) => {
			let result = false;
			for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
				const [xi, yi] = ring[i];
				const [xj, yj] = ring[j];
				if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) result = !result;
			}
			return result;
		};
		const largestPart = (d: string) => {
			const rings = d
				.split(/(?=M)/)
				.map((part) => (part.match(/-?[\d.]+,-?[\d.]+/g) ?? []).map((p) => p.split(',').map(Number)))
				.filter((ring) => ring.length);
			const area = (ring: number[][]) => {
				const xs = ring.map(([x]) => x);
				const ys = ring.map(([, y]) => y);
				return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
			};
			return rings.reduce((best, ring) => (area(ring) > area(best) ? ring : best));
		};
		const shapes = world.shapes as unknown as MapShape[];
		const points = pinPoints(shapes);
		const outside = shapes
			.filter((s) => s.code && !s.name && !s.dot)
			.filter((s) => !inside(points.get(s.code!)!, largestPart(s.d ?? '')))
			.map((s) => s.code);
		expect(outside).toEqual([]);
	});

	it('gives a point for each of the 197 countries on the real map', () => {
		expect(pinPoints(world.shapes as unknown as MapShape[]).size).toBe(197);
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

describe('resetPoint', () => {
	it('gives the point that stays still while the zoom goes back to the start view', () => {
		const transform = zoomIdentity.translate(-300, -120).scale(3);
		const point = resetPoint(transform);
		expect(point).not.toBeNull();
		// At the start view, each map point shows at the same point on the screen.
		const [x, y] = transform.invert(point!);
		expect(x).toBeCloseTo(point![0]);
		expect(y).toBeCloseTo(point![1]);
	});

	it('gives no point at the start zoom, where nothing moves', () => {
		expect(resetPoint(zoomIdentity)).toBeNull();
	});
});
