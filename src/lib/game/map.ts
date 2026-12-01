import type { MultiLineString, MultiPolygon, Polygon } from 'geojson';
import { geoArea, geoClipCircle, geoGraticule10, geoRotation } from 'd3-geo';
import { feature } from 'topojson-client';
import { countries } from './countries';

/** The properties of one shape of static/map/world.json. A shape with no code is land that nobody can pick. */
export type MapShape = {
	code: string | null;
	name?: string;
	/** A small country shows as a dot here [longitude, latitude]. */
	dot?: [number, number];
	/** The place of the pin of a country [longitude, latitude]. A territory has none. */
	pin?: [number, number];
	/**
	 * Only for MapLibre (landFeatures): the two features of the part of Antarctica around the South Pole. The coast lines leave
	 * out the fill (closed through the pole), and the land fill leaves out the line (a fill of a line makes slivers at the tile edges).
	 */
	pole?: 'fill' | 'line';
};

const countryNames = new Map(countries.map((c) => [c.code, c.name]));

/** The label of a map shape: "France", or "Greenland (Denmark)" for a territory. */
export function shapeLabel({ code, name }: MapShape): string {
	const country = code ? countryNames.get(code) : undefined;
	return name && country ? `${name} (${country})` : (name ?? country ?? '');
}

type Point = [number, number];

/** static/map/world.json and world-10m.json: TopoJSON in longitude and latitude with one object, "land". */
export type World = {
	type: 'Topology';
	objects: { land: { type: 'GeometryCollection'; geometries: { type: string | null; properties: MapShape }[] } };
};

/** After unwrap, the ends of a ring around a pole are 360° apart. */
const aroundPole = (ring: number[][]) => Math.abs(ring[ring.length - 1][0] - ring[0][0]) > 180;

/** A ring around a pole goes on along the pole and back to its start, in steps of 90° or less (no jump across the globe). */
function throughPole(ring: number[][]): number[][] {
	const [first, last] = [ring[0], ring[ring.length - 1]];
	const pole = ring[0][1] < 0 ? -90 : 90;
	return [...ring, ...[0, 1, 2, 3, 4].map((i) => [last[0] + ((first[0] - last[0]) * i) / 4, pole]), first];
}

/**
 * The land shapes for MapLibre: one GeoJSON feature for each shape. A country with only a dot (Tuvalu) has none.
 * MapLibre cuts the shapes into tiles on a flat plane, so the part of Antarctica around the South Pole closes through the pole.
 * That part is a feature of its own for the fill (`pole: 'fill'`), and its coast is a line feature (`pole: 'line'`).
 */
export function landFeatures(world: World) {
	return feature(world, world.objects.land)
		.features.filter((f) => f.geometry)
		.flatMap((f) => {
			const g = f.geometry as Polygon | MultiPolygon;
			const properties = f.properties as MapShape;
			// The 50m data also has a ring at the pole itself. It shows nothing.
			const polygons = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((rings) =>
				rings.map(unwrap).filter((ring) => ring.some(([, y]) => Math.abs(y) < 89.9))
			);
			const pole = polygons.filter((rings) => rings.some(aroundPole));
			const rest = polygons.filter((rings) => !rings.some(aroundPole));
			const shape = (geometry: MultiPolygon | MultiLineString, pole?: 'fill' | 'line') => ({ type: 'Feature' as const, properties: pole ? { ...properties, pole } : properties, geometry });
			return [
				...(rest.length ? [shape({ type: 'MultiPolygon', coordinates: rest })] : []),
				...(pole.length
					? [
							shape({ type: 'MultiPolygon', coordinates: pole.map((rings) => rings.map((ring) => (aroundPole(ring) ? throughPole(ring) : ring))) }, 'fill'),
							shape({ type: 'MultiLineString', coordinates: pole.flat() }, 'line')
						]
					: [])
			];
		});
}

/**
 * Longitudes that continue past ±180 where a ring crosses the 180° line.
 * MapLibre cuts a shape into tiles on a flat plane, so a ring that jumps from 179 to −179 makes a band around the globe.
 * A ring around a pole does not close after this (Antarctica): landFeatures closes it through the pole.
 */
export function unwrap(ring: number[][]): number[][] {
	const out = [ring[0]];
	for (const [x, y] of ring.slice(1)) out.push([x + 360 * Math.round((out[out.length - 1][0] - x) / 360), y]);
	return out;
}

const RAD = Math.PI / 180;

/**
 * The MapLibre zoom (globe projection) at which the globe is `size` pixels wide on the screen.
 * `distance` is the distance in pixels from the camera to the centre of the view (cameraToCenterDistance).
 */
export function globeZoom(size: number, latitude: number, distance: number): number {
	return Math.log2((2 * Math.PI * radiusFor(size / 2, distance) * Math.cos(latitude * RAD)) / 512);
}

/** The radius R of the globe (pixels) whose edge is `edge` pixels from the centre of the view on the screen. */
function radiusFor(edge: number, distance: number): number {
	// The edge of the globe is r = R·√(L / (L + 2R)) from the centre of the view. This is R for a given r.
	return (edge * edge + edge * Math.sqrt(edge * edge + distance * distance)) / distance;
}

/** The distance in pixels from the centre of the view to the edge of the globe on the screen (the inverse of globeZoom). */
export function globeEdge(zoom: number, latitude: number, distance: number): number {
	// The radius of the globe in pixels. MapLibre makes it larger when the centre is nearer a pole, so the globe keeps its size.
	const radius = (512 * 2 ** zoom) / (2 * Math.PI) / Math.cos(latitude * RAD);
	return radius * Math.sqrt(distance / (distance + 2 * radius));
}

/** The point as a unit vector from the centre of the globe. */
const vector = ([x, y]: Point) => [Math.cos(y * RAD) * Math.cos(x * RAD), Math.cos(y * RAD) * Math.sin(x * RAD), Math.sin(y * RAD)];

/**
 * True when the point is on the side of the globe that the camera sees.
 * `radius` is the radius of the globe in pixels and `distance` is the distance from the camera to the centre of the view, in pixels.
 * With a `margin` (radians of the globe), a point nearer the edge than the margin is not facing.
 */
export function isFacing(point: Point, view: { center: Point; radius: number; distance: number }, margin = 0): boolean {
	const [a, b] = [vector(point), vector(view.center)];
	const edge = view.radius / (view.distance + view.radius);
	// A margin larger than the visible part hides all: cos(0) = 1, and no point is above it.
	return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > (margin ? Math.cos(Math.max(0, Math.acos(edge) - margin)) : edge);
}

/**
 * The point in the middle of the points on the globe [longitude, latitude].
 * Null when there are no points, or when the points are so far apart that the middle is not near them.
 */
export function middle(points: readonly Point[]): Point | null {
	const sum = points.map(vector).reduce((a, b) => a.map((n, i) => n + b[i]), [0, 0, 0]);
	const length = Math.hypot(...sum);
	// shortcut: 0.5 keeps points that are on average less than 60° from the middle. Change it if the reveal turns to a bad place.
	if (!points.length || length / points.length < 0.5) return null;
	return [Math.atan2(sum[1], sum[0]) / RAD, Math.asin(sum[2] / length) / RAD];
}

/**
 * The largest zoom factor (of the start size of the globe), at most `most`, at which the points stay inside 0.9 of the start
 * circle of the globe when `center` is in the middle of the view. `size` is the width of the globe at the start, and
 * `distance` the distance of the camera from the centre of the view, in pixels. A point 90° or more away gives 1.
 */
export function fitFactor(points: readonly Point[], center: Point, most: number, size: number, distance: number): number {
	const c = vector(center);
	const far = Math.max(0, ...points.map((p) => Math.acos(Math.max(-1, Math.min(1, vector(p).reduce((sum, n, i) => sum + n * c[i], 0))))));
	const limit = 0.9 * (size / 2);
	/** The distance on the screen from the middle of the view of a point `far` from the centre, when the globe is f times as large. */
	const away = (f: number) => {
		const R = radiusFor((f * size) / 2, distance);
		return (distance * R * Math.sin(far)) / (distance + R * (1 - Math.cos(far)));
	};
	if (far >= Math.PI / 2 || away(1) >= limit) return 1;
	if (away(most) <= limit) return most;
	// away grows with f: halve the range 30 times.
	let [low, high] = [1, most];
	for (let i = 0; i < 30; i++) {
		const f = (low + high) / 2;
		if (away(f) <= limit) low = f;
		else high = f;
	}
	return low;
}

export type Box = { x: number; y: number; w: number; h: number };

export type Wash = 'pick' | 'right' | 'wrong' | 'missed';

/**
 * The wash of a country on the map (owner picks "Map Washes", 2026-11-30): while the player picks (`answers` null), a pick; on
 * the reveal, a right or a wrong pick, or a missed answer. Null: the country has no wash.
 */
export function washOf(code: string, picked: readonly string[], answers: readonly string[] | null): Wash | null {
	if (!answers) return picked.includes(code) ? 'pick' : null;
	if (picked.includes(code)) return answers.includes(code) ? 'right' : 'wrong';
	return answers.includes(code) ? 'missed' : null;
}

export type Circle = { x: number; y: number; r: number };
/** The parts of a ring set outside its circle of radius `r` round (0, 0) (outside of dial.ts): circles and boxes. */
export type Attached = (r: number) => { round: Circle[]; boxes: Box[] };

/**
 * The globe at the start zoom, in screen pixels: a circle in the exact middle of one of the `free` parts of the screen, as large
 * as that part lets it be with `gap` pixels clear of each control on the map. A `round` control (a cap, the fold button) counts
 * as a circle, the others as boxes. Of the free parts, the one with the largest circle. With `attached`, the parts of the ring
 * set outside the circle (the caps and the zoom plate) also stay in the free part and clear of each control.
 */
export function middleFit(free: [Box, ...Box[]], round: Circle[] = [], boxes: Box[] = [], gap = 0, attached?: Attached): Circle {
	const fits = free.map((f) => {
		const [x, y] = [f.x + f.w / 2, f.y + f.h / 2];
		return { x, y, r: Math.max(1, withParts(x, y, clear(x, y, Math.min(f.w, f.h) / 2, round, boxes, gap), f, round, boxes, gap, attached)) };
	});
	return fits.reduce((best, fit) => (fit.r > best.r ? fit : best));
}

/** The radius `r` at (x, y), made smaller until the circle is `gap` pixels clear of each control. */
function clear(x: number, y: number, r: number, round: Circle[], boxes: Box[], gap: number): number {
	for (const c of round) r = Math.min(r, Math.hypot(c.x - x, c.y - y) - c.r - gap);
	for (const b of boxes) r = Math.min(r, Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) - gap);
	return r;
}

/** The space between two boxes (0 when they touch or overlap). */
const boxSpace = (a: Box, b: Box) => Math.hypot(Math.max(a.x - b.x - b.w, 0, b.x - a.x - a.w), Math.max(a.y - b.y - b.h, 0, b.y - a.y - a.h));

/**
 * The radius `r` at (x, y), made smaller until the parts of the ring set (`attached`) are in the free part `f` and `gap` pixels
 * clear of each control. The parts move in and get smaller with the circle, so the radius halves its range 30 times.
 */
function withParts(x: number, y: number, r: number, f: Box, round: Circle[], boxes: Box[], gap: number, attached?: Attached): number {
	if (!attached || r <= 0) return r;
	const inside = (b: Box) => b.x >= f.x && b.y >= f.y && b.x + b.w <= f.x + f.w && b.y + b.h <= f.y + f.h;
	const fits = (radius: number) => {
		const parts = attached(radius);
		return (
			parts.round.every((p) => inside({ x: x + p.x - p.r, y: y + p.y - p.r, w: 2 * p.r, h: 2 * p.r }) && clear(x + p.x, y + p.y, Infinity, round, boxes, gap) >= p.r) &&
			parts.boxes.every((p) => {
				const b = { x: x + p.x, y: y + p.y, w: p.w, h: p.h };
				return inside(b) && round.every((c) => clear(c.x, c.y, Infinity, [], [b], 0) >= c.r + gap) && boxes.every((c) => boxSpace(b, c) >= gap);
			})
		);
	};
	if (fits(r)) return r;
	let [low, high] = [0, r];
	for (let i = 0; i < 30; i++) {
		const mid = (low + high) / 2;
		if (fits(mid)) low = mid;
		else high = mid;
	}
	return low;
}

/**
 * As middleFit for one free part, but the centre can go up or down on the middle line of the part, to the place with the largest
 * circle (owner, 2026-11-30: "I want the circle to be larger on a phone"). On a phone the controls are at the corners of the
 * free part, so the circle goes away from them. Of the places with the largest circle, the nearest to the middle.
 */
export function tallFit(free: Box, round: Circle[] = [], boxes: Box[] = [], gap = 0, attached?: Attached): Circle {
	const x = free.x + free.w / 2;
	const mid = free.y + free.h / 2;
	let best = middleFit([free], round, boxes, gap, attached);
	// A circle must be this much larger to count as larger: the search of withParts gives radii a few 1e-7 px apart.
	const more = 1e-3;
	// Steps of 1 pixel from the middle: so of two places with the same circle, the nearer comes first and stays.
	for (let step = 1; step <= free.h / 2; step++)
		for (const y of [mid - step, mid + step]) {
			let r = clear(x, y, Math.min(free.w / 2, y - free.y, free.y + free.h - y), round, boxes, gap);
			// The parts of the ring set can only make the circle smaller: no search when the circle alone is not larger.
			if (r > best.r + more) r = withParts(x, y, r, free, round, boxes, gap, attached);
			if (r > best.r + more) best = { x, y, r };
		}
	return best;
}

/**
 * A line of the graticule with a point at least every 2.5° of latitude, as d3 gives the parallels along the longitude. A
 * parallel has one latitude, so it does not change.
 */
const fillMeridian = (line: number[][]) =>
	line.flatMap((b, i) => {
		const a = line[i - 1];
		const n = a ? Math.ceil(Math.abs(b[1] - a[1]) / 2.5) : 0;
		return [...Array.from({ length: Math.max(0, n - 1) }, (_, k) => [b[0], a[1] + ((b[1] - a[1]) * (k + 1)) / n]), b];
	});

/**
 * The graticule of the d3 globes (StartGlobe.svelte, VoyageGlobe.svelte), made once. The globes project with precision(0) (no
 * resampling, for speed), so d3 draws a straight line between two points. geoGraticule10 gives a meridian only 3 points.
 */
export const GRATICULE: MultiLineString = { type: 'MultiLineString', coordinates: geoGraticule10().coordinates.map(fillMeridian) };

/** Marks draw in and out over this time, like a pen (owner request, 2026-11-29). */
export const DRAW_MS = 450;

/** A layer of marks goes away within this many MapLibre zoom levels of a zoom out, also within DRAW_MS. */
export const DRAW_OUT_ZOOM = 0.2;

/**
 * The longest frame that one step of the water counts (item M). After a slow frame (a tile load) a lake or a river goes on from
 * where it was: a frame of 112 ms moved the edge of a lake by 0.62 of its opacity at once.
 */
export const WATER_FRAME_MS = 50;

/**
 * How much of a layer of marks (from 0 to 1) draws in (`target` 1) or out (0) in `ms` milliseconds while the zoom goes out by
 * `zoomOut` levels. On a quick zoom out the globe gets small fast, so the marks go with the zoom and do not crowd (owner,
 * 2026-11-29: "If I zoom out quickly they don't disappear quickly enough"). A slow zoom or a pan keeps the pen look.
 */
export function drawAmount(target: 0 | 1, ms: number, zoomOut: number): number {
	return ms / DRAW_MS + (target ? 0 : Math.max(0, zoomOut) / DRAW_OUT_ZOOM);
}

/** The next drawn part (from 0 to 1) of a layer of marks: it moves by `amount` toward `target`. */
export function drawStep(progress: number, target: 0 | 1, amount: number): number {
	return target > progress ? Math.min(target, progress + amount) : Math.max(target, progress - amount);
}

/**
 * How much of the lines and of the colour of a mark shows when `progress` of it is drawn, like a pen: the lines in the first
 * 70% (fast, then slower), the colour in the last 50%.
 */
export function inkOf(progress: number): { line: number; fill: number } {
	const p = Math.min(1, Math.max(0, progress));
	return { line: 1 - (1 - Math.min(1, p / 0.7)) ** 2, fill: Math.max(0, (p - 0.5) / 0.5) };
}

/**
 * The rivers draw in this many bands along each line (item M, owner 2026-12-01: "drawn from one end to another (from the source
 * to their end)"). Each band is a layer of its own, and only its opacity changes: a line-gradient on line-progress makes MapLibre
 * paint 256 pixels for each line of each tile again, and a draw then took 83 to 333 ms a frame on a slow phone.
 */
export const RIVER_BANDS = 10;

/**
 * A river level as showRivers sees it: its gate is open (the zoom is past it), it shows now, the drawn part, the files of its
 * tiles of the view are loaded (`ready`), and MapLibre has made its tiles (`loaded`).
 */
export type RiverLevel = { open: boolean; shown: boolean; drawn: number; ready: boolean; loaded: boolean };

/**
 * Whether each river level (from the coarsest) shows, and whether it changes at once (`instant`) or draws (item M). A level
 * shows from its gate when MapLibre has made its tiles. It stays under the finer levels until one of them shows, has the files
 * of its tiles of the view and has drawn: then it goes at once, and only the new rivers seem to draw. A level that comes back
 * under a level that has drawn comes back at once. The finest level goes first, so a coarser level sees the finer ones as
 * they are after this step.
 */
export function riverSteps(levels: RiverLevel[]): { on: boolean; instant: boolean }[] {
	const out = levels.map(() => ({ on: false, instant: false }));
	let [covered, under] = [false, false];
	for (let i = levels.length - 1; i >= 0; i--) {
		const { open, shown, drawn, ready, loaded } = levels[i];
		const on = open && (shown || loaded) && !covered;
		const instant = on ? under : covered;
		out[i] = { on, instant };
		// The drawn part after this step: a change at once sets it.
		const after = on !== shown && instant ? +on : drawn;
		covered ||= on && after === 1 && ready;
		under ||= after > 0;
	}
	return out;
}

/** A draw shows a river line from its source; an erase takes it away from its source. */
export type DrawMode = 'draw' | 'erase';

/**
 * The mode of the next step of a river level that moves toward `target`. A draw or an erase starts from rest. When the target
 * changes on the way, the mode stays, so the pen goes back from where it is, with no jump.
 */
export function drawMode(progress: number, target: 0 | 1, mode: DrawMode): DrawMode {
	return progress === 0 || progress === 1 ? (target ? 'draw' : 'erase') : mode;
}

/**
 * The opacity of band `band` (0 at the source) of a river line when `progress` (from 0 to 1) of the line shows. Each band fades
 * in its own part of the draw, so the line grows from the source to its end.
 */
export function bandOpacity(progress: number, band: number, mode: DrawMode): number {
	const shown = mode === 'draw' ? progress * RIVER_BANDS - band : band + 1 - (1 - progress) * RIVER_BANDS;
	return Math.min(1, Math.max(0, shown));
}

/**
 * The line opacity of the one layer of a river level (`level`) and of each of its band layers at `progress`. At rest a level
 * draws as its one layer, because ten band layers cost ten draws of each tile in each frame. Only a draw or an erase uses
 * the bands.
 */
export function riverOpacity(progress: number, mode: DrawMode): { level: number; bands: number[] } {
	const rest = progress === 0 || progress === 1;
	return { level: rest ? progress : 0, bands: Array.from({ length: RIVER_BANDS }, (_, b) => (rest ? 0 : bandOpacity(progress, b, mode))) };
}

/** The angle (degrees) from the centre of the view to the horizon that the camera sees. The same edge as in isFacing. */
export const horizonAngle = (view: { radius: number; distance: number }) => Math.acos(view.radius / (view.distance + view.radius)) / RAD;

/** The polygon in the winding of d3-geo. A polygon that d3-geo reads as more than half the globe (the world without it) turns round. */
export function d3Winding(polygon: Point[][]): Point[][] {
	return geoArea({ type: 'Polygon', coordinates: polygon } as Polygon) > 2 * Math.PI ? polygon.map((ring) => [...ring].reverse()) : polygon;
}

/**
 * The rings of a polygon (in the winding of d3Winding) on the cap of the globe within `angle` degrees of `center`. A part that goes
 * over the edge of the cap is cut along the edge (owner report of 2026-11-30: the sweep of a pick stopped for a country that went
 * over the horizon of a zoomed-in view). The rings leave out the closing point.
 */
export function clipToCap(polygon: Point[][], center: Point, angle: number): Point[][] {
	// geoClipCircle clips round [0, 0] and works in radians, so the points turn to the centre first and back after.
	const turn = geoRotation([-center[0], -center[1]]);
	const rings: Point[][] = [];
	let ring: Point[] = [];
	const clip = geoClipCircle(angle * RAD)({
		point: (x, y) => void ring.push(turn.invert([x / RAD, y / RAD])),
		lineStart: () => void (ring = []),
		lineEnd: () => void (ring.length > 2 && rings.push(ring)),
		polygonStart() {},
		polygonEnd() {},
		sphere() {}
	});
	clip.polygonStart();
	for (const points of polygon) {
		clip.lineStart();
		// As geoStream: a ring of GeoJSON repeats its first point at the end, and d3-geo leaves it out.
		for (const point of points.slice(0, -1)) {
			const [x, y] = turn(point);
			clip.point(x * RAD, y * RAD);
		}
		clip.lineEnd();
	}
	clip.polygonEnd();
	return rings;
}
