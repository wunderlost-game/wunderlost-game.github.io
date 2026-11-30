// d3-geo has no types of its own. The end screen globe (game/voyage.ts, ui/end/VoyageGlobe.svelte) and the sweep of a pick
// (game/map.ts) use only these.
declare module 'd3-geo' {
	type Point = [number, number];
	type GeoObject = import('geojson').GeoJsonObject | { type: 'Sphere' };
	export type GeoProjection = {
		(point: Point): Point | null;
		rotate(angles: [number, number]): GeoProjection;
		scale(scale: number): GeoProjection;
		translate(point: Point): GeoProjection;
		clipAngle(angle: number): GeoProjection;
		precision(precision: number): GeoProjection;
	};
	export function geoOrthographic(): GeoProjection;
	export function geoPath(projection: GeoProjection, context: CanvasRenderingContext2D | Path2D): (object: GeoObject) => void;
	export function geoCentroid(object: GeoObject): Point;
	export function geoGraticule10(): import('geojson').MultiLineString;
	export function geoInterpolate(a: Point, b: Point): (t: number) => Point;
	export function geoArea(object: GeoObject): number;
	export function geoDistance(a: Point, b: Point): number;
	/** The sweep of a pick (game/map.ts, clipToCap). A d3 stream takes radians after a preclip such as geoClipCircle. */
	export type GeoStream = {
		point(x: number, y: number): void;
		lineStart(): void;
		lineEnd(): void;
		polygonStart(): void;
		polygonEnd(): void;
		sphere(): void;
	};
	/** `angle` in radians (d3-geo calls it with clipAngle × radians). */
	export function geoClipCircle(angle: number): (sink: GeoStream) => GeoStream;
	export function geoRotation(angles: [number, number]): { (point: Point): Point; invert(point: Point): Point };
}
