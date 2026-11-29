// topojson-client has no types. The map uses only `feature`.
declare module 'topojson-client' {
	export function feature(topology: unknown, object: unknown): import('geojson').FeatureCollection;
}
