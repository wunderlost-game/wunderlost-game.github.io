// d3-geo has no types of its own. The end screen globe (game/voyage.ts, ui/end/VoyageGlobe.svelte) uses only these.
declare module 'd3-geo' {
	type Point = [number, number];
	type GeoObject = import('geojson').GeoJsonObject | { type: 'Sphere' };
	export type GeoProjection = {
		(point: Point): Point | null;
		rotate(angles: [number, number]): GeoProjection;
		scale(scale: number): GeoProjection;
		translate(point: Point): GeoProjection;
		clipAngle(angle: number): GeoProjection;
	};
	export function geoOrthographic(): GeoProjection;
	export function geoPath(projection: GeoProjection, context: CanvasRenderingContext2D): (object: GeoObject) => void;
	export function geoGraticule10(): import('geojson').MultiLineString;
	export function geoInterpolate(a: Point, b: Point): (t: number) => Point;
	export function geoArea(object: GeoObject): number;
	export function geoDistance(a: Point, b: Point): number;
}
