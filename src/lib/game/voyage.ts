// A1 "Globe tour" (owner pick, 2026-11-30): the data of the small globe on the end screen.
import { geoArea, geoDistance } from 'd3-geo';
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
