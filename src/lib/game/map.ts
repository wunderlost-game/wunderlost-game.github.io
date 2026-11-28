import { countries } from './countries';

/** One entry of static/map/world.json. A shape with no code is land that nobody can pick. */
export type MapShape = { code: string | null; name?: string; d?: string; dot?: [number, number] };

const countryNames = new Map(countries.map((c) => [c.code, c.name]));

/** The label of a map shape: "France", or "Greenland (Denmark)" for a territory. */
export function shapeLabel({ code, name }: MapShape): string {
	const country = code ? countryNames.get(code) : undefined;
	return name && country ? `${name} (${country})` : (name ?? country ?? '');
}

type Point = [number, number];

/** True when the point is inside the ring (ray casting). */
function inside([px, py]: Point, ring: Point[]): boolean {
	let result = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i];
		const [xj, yj] = ring[j];
		if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) result = !result;
	}
	return result;
}

/** The distance from the point to the nearest edge of the ring. */
function edgeDistance([px, py]: Point, ring: Point[]): number {
	let best = Infinity;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xj, yj] = ring[j];
		const [dx, dy] = [ring[i][0] - xj, ring[i][1] - yj];
		const t = dx || dy ? Math.max(0, Math.min(1, ((px - xj) * dx + (py - yj) * dy) / (dx * dx + dy * dy))) : 0;
		best = Math.min(best, Math.hypot(px - xj - t * dx, py - yj - t * dy));
	}
	return best;
}

/**
 * A point inside the largest part of an SVG path ("M1,2L3,4Z" parts).
 * It is the centre of the box around that part, or the grid point deepest inside the part when the centre is outside.
 */
function largestPartPoint(d: string): Point {
	let ring: Point[] = [];
	let box = [0, 0, 0, 0];
	let bestArea = -1;
	for (const part of d.split(/(?=M)/)) {
		const points = (part.match(/-?[\d.]+,-?[\d.]+/g) ?? []).map((p) => p.split(',').map(Number) as Point);
		if (!points.length) continue;
		const xs = points.map(([x]) => x);
		const ys = points.map(([, y]) => y);
		const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
		const area = (x1 - x0) * (y1 - y0);
		if (area > bestArea) {
			bestArea = area;
			ring = points;
			box = [x0, x1, y0, y1];
		}
	}
	const [x0, x1, y0, y1] = box;
	const centre: Point = [(x0 + x1) / 2, (y0 + y1) / 2];
	if (inside(centre, ring)) return centre;
	const steps = 24;
	let best = centre;
	let bestDistance = -1;
	for (let i = 0; i < steps; i++) {
		for (let j = 0; j < steps; j++) {
			const point: Point = [x0 + ((i + 0.5) * (x1 - x0)) / steps, y0 + ((j + 0.5) * (y1 - y0)) / steps];
			const distance = inside(point, ring) ? edgeDistance(point, ring) : -1;
			if (distance > bestDistance) [best, bestDistance] = [point, distance];
		}
	}
	return best;
}

/**
 * Where the pin goes for each country: its dot, or a point inside the largest part of its main shape.
 * A territory and land that nobody can pick have a name, so they get no pin.
 */
export function pinPoints(shapes: readonly MapShape[]): Map<string, [number, number]> {
	const points = new Map<string, [number, number]>();
	for (const shape of shapes) {
		if (!shape.code || shape.name) continue;
		points.set(shape.code, shape.dot ?? largestPartPoint(shape.d ?? ''));
	}
	return points;
}

export type Box = { x: number; y: number; w: number; h: number };

/**
 * The SVG viewBox for a map that fills a screen of width × height pixels.
 * `free` lists the parts of the screen (in pixels) that no overlay covers.
 * At the start zoom, the whole map box is in the middle of the free part that shows it largest.
 */
export function screenView(map: Box, width: number, height: number, free: [Box, ...Box[]]): Box {
	// Screen pixels for one map unit in a free part.
	const fit = (f: Box) => Math.min(Math.max(1, f.w) / map.w, Math.max(1, f.h) / map.h);
	const best = free.reduce((a, b) => (fit(b) > fit(a) ? b : a));
	const s = fit(best);
	// The centre of the map box goes to the centre of the free part.
	const x = map.x + map.w / 2 - (best.x + best.w / 2) / s;
	const y = map.y + map.h / 2 - (best.y + best.h / 2) / s;
	return { x, y, w: width / s, h: height / s };
}

/**
 * The point on the screen that stays still while the zoom goes back to the start view (zoom 1, no move).
 * Null at zoom 1, where nothing moves.
 */
export function resetPoint({ k, x, y }: { k: number; x: number; y: number }): [number, number] | null {
	return k === 1 ? null : [-x / (k - 1), -y / (k - 1)];
}
