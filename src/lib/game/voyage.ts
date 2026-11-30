// A1 "Globe tour" (owner pick, 2026-11-30): the data of the small globe on the end screen.
import { geoArea, geoCentroid, geoDistance } from 'd3-geo';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import { feature } from 'topojson-client';
import type { Puzzle } from '../api/types';
import { middle, type MapShape, type World } from './map';

type Point = [number, number];
export type Land = Feature<MultiPolygon, MapShape>;
export type Shade = 'ok' | 'bad' | 'miss';
export type Stop = {
	question: number;
	category: string;
	centre: Point;
	zoom: number;
	/** The colour of each country code in this question. */
	states: Map<string, Shade>;
	seals: { pin: Point; correct: boolean }[];
};

/**
 * The land of world.json for d3-geo. The data has the d3-geo winding already. A polygon with more than half the sphere is
 * the whole world without a country, so this guard turns it round.
 */
export function sphereLand(world: World): Land[] {
	return feature(world, world.objects.land)
		.features.filter((f) => f.geometry)
		.map((f) => {
			const g = f.geometry as Polygon | MultiPolygon;
			const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
			const coordinates = polygons.map((rings) =>
				geoArea({ type: 'Polygon', coordinates: rings } as Polygon) > 2 * Math.PI ? rings.map((ring) => [...ring].reverse()) : rings
			);
			return { type: 'Feature' as const, properties: f.properties as MapShape, geometry: { type: 'MultiPolygon' as const, coordinates } };
		});
}

/** The pin of each country. An overseas part has the code of its country but no pin, so it never replaces the country. */
export function pinsOf(land: Land[]): Map<string, Point> {
	const pins = new Map<string, Point>();
	for (const f of land) if (f.properties.code && f.properties.pin) pins.set(f.properties.code, f.properties.pin);
	return pins;
}

/** For spread points: the point with most other points within 80°. A tie goes to the point with the smaller farthest distance. */
function crowd(points: Point[]): Point | null {
	const rank = (c: Point) => {
		const d = points.map((p) => geoDistance(c, p));
		return [d.filter((x) => x > 0 && x < (80 * Math.PI) / 180).length, Math.max(...d)];
	};
	return points.reduce<[Point, number[]] | null>((best, c) => {
		const r = rank(c);
		return !best || r[0] > best[1][0] || (r[0] === best[1][0] && r[1] < best[1][1]) ? [c, r] : best;
	}, null)?.[0] ?? null;
}

/** One stop of the tour for each answered question: where the globe looks, how near, the colours and the seals. */
export function voyageStops(puzzle: Puzzle, pins: Map<string, Point>): Stop[] {
	return puzzle.questions.flatMap((q) => {
		if (!q.reveal) return [];
		const picked = new Set(q.reveal.picks.map((p) => p.code));
		const states = new Map<string, Shade>([
			...q.reveal.picks.map((p): [string, Shade] => [p.code, p.correct ? 'ok' : 'bad']),
			...q.reveal.answers.filter((code) => !picked.has(code)).map((code): [string, Shade] => [code, 'miss'])
		]);
		const points = [...states.keys()].map((code) => pins.get(code)).filter((p): p is Point => p !== undefined);
		const centre = middle(points) ?? crowd(points) ?? [0, 20];
		const far = Math.max(0, ...points.map((p) => geoDistance(centre, p)));
		// Near points: zoom in so that the farthest point is near the edge (at most ×3.2). Far points, or no points: the whole globe.
		const zoom = points.length && far < 1.4 ? Math.max(1, Math.min(3.2, 0.78 / Math.sin(Math.max(far, 0.05)))) : 1;
		const seals = q.reveal.picks.flatMap((p) => {
			const pin = pins.get(p.code);
			return pin ? [{ pin, correct: p.correct }] : [];
		});
		return [{ question: q.question, category: q.category, centre, zoom, states, seals }];
	});
}

/** The free globe (owner, 2026-11-30: "Allow me to rotate/zoom in the globe freely"). */
export const MAX_ZOOM = 8;
export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(1, zoom));

/**
 * The centre after a drag of (dx, dy) pixels on a globe of `radius` pixels: the surface follows the finger, and a drag of one
 * radius turns the globe one radian. A parallel is shorter away from the equator, so a sideways drag turns more degrees there,
 * at most 4 times as many near a pole. The latitude stops at 85°, so the globe never turns upside down.
 */
export function turnBy(centre: [number, number], dx: number, dy: number, radius: number): [number, number] {
	const degrees = 180 / Math.PI / radius;
	const parallel = Math.max(Math.cos((centre[1] * Math.PI) / 180), 0.25);
	const lon = (((centre[0] - (dx * degrees) / parallel + 180) % 360) + 360) % 360 - 180;
	return [lon, Math.min(85, Math.max(-85, centre[1] + dy * degrees))];
}

/**
 * A light copy of the land for a globe at zoom 1. In each ring, a point stays only when it is at least `step` radians from the
 * last point that stayed. At 0.3° this is less than 1 pixel at zoom 1, and it removes about half of the points. The paint of
 * the points was most of the draw time at zoom 1 (4x slower CPU: 35 ms of 89 ms a frame). A ring keeps its first point and
 * closes, and a ring that would get fewer than 4 points, or that would change its area by more than 10 %, stays as it is, so every country still shows.
 */
export function lightLand(land: Land[], step: number): Land[] {
	const thin = (ring: number[][]) => {
		const kept = [ring[0]];
		for (let i = 1; i < ring.length - 1; i++) if (geoDistance(kept[kept.length - 1] as Point, ring[i] as Point) >= step) kept.push(ring[i]);
		kept.push(ring[0]);
		// A small ring can thin to a flat ring, which d3 reads as the whole sphere. Such a ring, and one that loses its area, stays whole.
		const area = (r: number[][]) => geoArea({ type: 'Polygon', coordinates: [r] } as Polygon);
		const a = area(ring);
		return kept.length < 4 || Math.abs(area(kept) - a) > 0.1 * a + 1e-9 ? ring : kept;
	};
	return land.map((f) => ({ ...f, geometry: { ...f.geometry, coordinates: f.geometry.coordinates.map((rings) => rings.map(thin)) } }));
}

/** A circle on the sphere that holds a country: its centre, and the angle in radians to its farthest point. */
export type Cap = { centre: Point; radius: number };

export function capOf(f: Land): Cap {
	const centre = geoCentroid(f);
	const radius = Math.max(...f.geometry.coordinates.flat(2).map((p) => geoDistance(centre, p as Point)));
	// A country with no centre (a point or a line) never leaves the draw: an infinite radius is always in the view.
	return Number.isFinite(centre[0]) && Number.isFinite(radius) ? { centre, radius } : { centre: [0, 0], radius: Infinity };
}

/** False when the cap is fully outside the circle of the globe (the angle asin(1 / zoom) around the view centre). */
export function onShow(cap: Cap, view: Point, zoom: number): boolean {
	return geoDistance(cap.centre, view) - cap.radius <= Math.asin(1 / zoom) + 0.01;
}

/** The land in two shapes, and the cap of each country. Make it once after the load. Use `light` below LIGHT_ZOOM. */
export const LIGHT_ZOOM = 1.5;
export const shapesOf = (land: Land[]) => ({ full: land, light: lightLand(land, (0.25 * Math.PI) / 180), caps: land.map(capOf) });
