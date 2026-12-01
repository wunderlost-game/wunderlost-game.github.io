<script module lang="ts">
	import { asset } from '$app/paths';
	import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
	import 'maplibre-gl/dist/maplibre-gl.css';
	import type { World } from '#lib/game/map';

	const files = new Map<string, Promise<unknown>>();
	/** The picks box is closed. It stays so for the whole visit, also on the next question (owner requests, 2026-11-29: the phone,
	    then the desktop column too). */
	let folded = $state(false);
	/** A phone closed the box at its start (once for the visit). After that, the choice of the player stays. */
	let foldSet = false;

	/** Loads a file of static/map once for the whole visit. */
	function load<T>(file: 'world.json' | 'world-10m.json'): Promise<T> {
		let promise = files.get(file);
		if (!promise) {
			promise = fetch(asset(`map/${file}`))
				.then((response) => {
					if (!response.ok) throw new Error(`map/${file}: HTTP ${response.status}`);
					return response.json();
				})
				.catch((error: unknown) => {
					files.delete(file); // The next map tries again.
					throw error;
				});
			files.set(file, promise);
		}
		return promise as Promise<T>;
	}

	/** Loads MapLibre once. It is large, so only a page with a map loads it. */
	const loadLibrary = () =>
		import('maplibre-gl').then((library) => {
			library.setWorkerUrl(workerUrl);
			return library;
		});

	/** Warms the map of the first question while the start screen shows. A failure does nothing: /play loads again. */
	export function preloadMap(): void {
		const quiet = (p: Promise<unknown>) => p.catch(() => {});
		void quiet(loadLibrary());
		void quiet(load('world.json'));
		// A plain fetch fills the HTTP cache for the files that MapLibre loads later.
		for (const url of [asset('map/start.json'), asset('map/sea.json')]) void quiet(fetch(url));
	}
</script>

<script lang="ts">
	import { onMount, tick as settled, untrack, type Snippet } from 'svelte';
	import type { FeatureCollection, Point } from 'geojson';
	import type {
		CustomLayerInterface,
		ExpressionSpecification,
		FillLayerSpecification,
		GeoJSONSource,
		LayerSpecification,
		LineLayerSpecification,
		Map as GlobeMap,
		MapMouseEvent,
		SymbolLayerSpecification
	} from 'maplibre-gl';
	import { resolve } from '$app/paths';
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion } from 'svelte/motion';
	import { ZOOM_SLOW, lensRing, outside, ringOf, stopMotion } from '#lib/game/dial';
	import { geoDistance } from 'd3-geo';
	import { RIVER_BANDS, clipToCap, d3Winding, drawAmount, drawMode, drawStep, fitFactor, globeEdge, globeZoom, horizonAngle, inkOf, isFacing, landFeatures, middle, middleFit, riverOpacity, riverSteps, shapeLabel, tallFit, washOf, WATER_FRAME_MS, type Circle, type DrawMode, type MapShape, type Wash } from '#lib/game/map';
	import { MARK_FILE_FROM, MARK_GAP_PX, MARK_MIN, MARK_SIZES, MARK_SPACING, MARK_STEPS, RIPPLE_FACTORS } from '#lib/game/marks.js';
	import { ART_BOX, SEA_ART, drawSvg, rhumbLines, seaArt } from '#lib/game/sea.js';
	import { RIVER_TILES, bandsOf, readRivers, tilesAround } from '#lib/game/rivers.js';
	import RIVER_TILE_KEYS from '#lib/game/river-tiles.json';
	import { PASSES, SETTLED, cover, hatchLines, ochreWindow, shadeAt, strength, sweepBox, type Box, type Shade } from '#lib/game/charcoal';
	import { TURN_MS, revealAt } from '#lib/game/sound';
	import LensRing, { type DialMove } from './LensRing.svelte';
	import SoundToggle from './SoundToggle.svelte';
	import SymbolsToggle, { symbolsShown } from './SymbolsToggle.svelte';

	/** The deepest zoom (MapLibre zoom, owner decision 2026-11-28). */
	const MAX_ZOOM = 8;
	/** The globe moves into the new free part in this time (ms) when the picks box opens or closes. */
	const FOLD_MS = 300;
	/** A change of the free part this soon (ms) after a tap on the fold button comes from the fold (the box gets its height later). */
	const FOLD_WAIT_MS = 1000;
	/** On the reveal, the globe turns to each pick this many times as large as at the start (owner request, 2026-11-29: zoom in a bit more). */
	const REVEAL_ZOOM = 1.5;
	/** One step of the zoom ring makes the globe this many times as large or as small. STEP_ZOOM is that step in MapLibre zoom. */
	const ZOOM_FACTOR = 1.6;
	const STEP_ZOOM = Math.log2(ZOOM_FACTOR);
	/** From this MapLibre zoom, the map uses the detailed shapes (Natural Earth 10m, owner decision 2026-11-28). */
	const DETAIL_ZOOM = 4;
	/** The centre of the globe at the start: Europe and Africa. */
	const START: [number, number] = [12, 22];
	/** The globe turns no nearer the poles than this latitude. */
	const MAX_LATITUDE = 80;
	/** Dot radius and tap radius in screen pixels, the same at every zoom (roadmap Plan 4, note 7). */
	const DOT_PX = 5;
	const TAP_PX = 12;
	/** Small countries nearer than this to each other join a group mark (MapLibre cluster radius, in pixels of a 512 px tile). */
	const GROUP_PX = 18;
	/** Screen pixels between the screen edge, the overlays and the map at the start zoom. The CSS uses 8px too. */
	const GAP_PX = 8;
	/** The room under the column for its fold button, which goes 30 px below the column (the zoom buttons had this room before). */
	const FOLD_ROOM = 44;
	/** On a portrait screen narrower than this, the question is at the top, the map in the middle and the picks at the bottom. */
	const STACK_PX = 640;
	/** The lines of the map, in screen pixels (Wayfarer). The ink coast line: half of the stroke is under the land. */
	const COAST_PX = 0.95;
	/** Ripple lines on the sea side of each coast: the distance from the coast, largest first, and the line width. */
	const RIPPLE_PX = [6.2, 3.2];
	const RIPPLE_W = 0.6;
	const ROUND = { 'line-join': 'round' } as const;
	/** The dashed sepia country borders. */
	const BORDER_PX = 0.6;
	const DASH_PX = [2.4, 1.8];
	/** The space between the lines of the hatch on a missed answer: the image has 9 pixels at 2 pixels for each screen pixel. */
	const HATCH_TILE = 9;
	/** The ink dot in the middle of a town mark. */
	const PIP_PX = 1.2;
	/** A zoom of the ring or of a group tap moves in held steps (stopMotion), 12 each second, like a hand-drawn film. */
	const STEP_MS = 1000 / 12;
	/** The MapLibre zoom rates of the mouse wheel and of the trackpad (its defaults). */
	const WHEEL_RATE = 1 / 450;
	const TRACKPAD_RATE = 1 / 100;
	/** The colour changes of the land, in ms: a pick, a right pick on the reveal, the hatch of a missed answer. */
	const PICK_MS = 180;
	const VERIFY_MS = 400;
	const HATCH_MS = 600;
	/**
	 * On Next question, the picks, the seals and the hatch of the reveal fade out in FADE_MS. Then the globe moves back to the start
	 * view in HOME_MS (owner, 2026-11-30: "when the map "resets" can we make it smoother?"). With reduced motion, the globe does not
	 * move: it fades out and in again, CROSS_MS each way.
	 */
	const FADE_MS = 400;
	const HOME_MS = 1200;
	const CROSS_MS = 150;
	/** The wax seal of a pick, in screen pixels: an edge with 12 lobes, a ring and a small star with 4 points. */
	const SEAL_R = 7;
	const SEAL = Array.from({ length: 72 }, (_, i) => {
		const a = (i / 72) * 2 * Math.PI;
		const r = SEAL_R * (1 + 0.07 * Math.sin(12 * a));
		return `${(r * Math.cos(a)).toFixed(2)},${(r * Math.sin(a)).toFixed(2)}`;
	}).join(' ');
	const [TIP, WAIST] = [SEAL_R * 0.46, SEAL_R * 0.12];
	const STAR = `0,${-TIP} ${WAIST},${-WAIST} ${TIP},0 ${WAIST},${WAIST} 0,${TIP} ${-WAIST},${WAIST} ${-TIP},0 ${-WAIST},${-WAIST}`;
	const CROSS = 'M-5-5l10 10M5-5l-10 10';
	/** The rhumb lines of the compass rose, in degrees. */
	const RHUMBS = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5];

	let {
		picked = [],
		answers = null,
		onpick,
		head,
		body,
		bar
	}: {
		/** The picked countries. */
		picked?: string[];
		/** On the reveal: all correct countries. */
		answers?: string[] | null;
		/** Called with the country of a tapped shape. Leave it out on the reveal. */
		onpick?: (code: string) => void;
		/** The first card in the column at the right: the question. */
		head: Snippet;
		/** The second card in the column at the right: the picks or the result. */
		body: Snippet;
		/**
		 * The picks box can close to this short bar (the number of picks and Lock in). Its argument opens the box again.
		 * With no bar (the reveal), the box is always open.
		 */
		bar?: Snippet<[() => void]>;
	} = $props();

	/** The times of the colour changes and the timers count from here. */
	const mountedAt = performance.now();
	const elapsed = () => performance.now() - mountedAt;
	/** The reveal times (revealAt) count from here: the time (ms after mountedAt) when the answers came. */
	let revealFrom = $state(0);
	/** The timers of the reveal. Next question stops them. */
	const timers: ReturnType<typeof setTimeout>[] = [];
	/** Does `act` at `ms` after mountedAt. */
	const at = (ms: number, act: () => void) => timers.push(setTimeout(act, Math.max(0, ms - elapsed())));

	let failed = $state(false);
	let ready = $state(false);
	let boxWidth = $state(0);
	let boxHeight = $state(0);
	let panelWidth = $state(0);
	let panelHeight = $state(0);
	let contentHeight = $state(0);
	let headHeight = $state(0);
	let bodyHeight = $state(0);
	let foldButton = $state<HTMLButtonElement>();
	/** The time (performance.now) of the last tap that opened or closed the picks box. */
	let foldAt = -Infinity;
	/** False when the player hides the map symbols (SymbolsToggle). */
	let symbols = $state(symbolsShown());
	let zoomWidth = $state(44);
	let zoomHeight = $state(44);
	let dial = $state<ReturnType<typeof LensRing>>();
	/** The deepest zoom in steps of the ring. It changes with the latitude of the centre. */
	let dialMax = $state(10);
	let label = $state('');
	let container = $state<HTMLDivElement>();
	let map = $state.raw<GlobeMap>();
	let pinPlaces = $state.raw(new Map<string, [number, number]>());
	/** Goes up each time the globe moves, so the pins move with it. */
	let moved = $state(0);
	let moves = 0;
	/** On the reveal: the time (ms after mountedAt) when the pins first show. Their animations start that much later. */
	let shownAt = $state(0);
	let stepper: ReturnType<typeof setTimeout> | undefined;
	/** The zoom at the end of the button zoom in progress. A second tap continues from there. */
	let goal: number | undefined;
	/**
	 * A move of the globe by the code: a turn, a fold, the way back to the start view. `to` gives its end in the free part of now.
	 * With no `to`, the globe waits for a move. While a move waits or runs, a change of the free part (a new panel) goes into the
	 * move, so the globe does not jump.
	 */
	type Target = () => { center?: [number, number]; zoom?: number };
	let steer: { to?: Target; end?: number } | undefined;
	let steerTimer: ReturnType<typeof setTimeout> | undefined;
	/** True from Next question until the seals of the reveal have faded out: they fade instead of lifting (lift). */
	let clearing = false;

	const stacked = $derived(boxWidth > 0 && boxWidth < STACK_PX && boxHeight > boxWidth);
	/** With a bar, the picks box can close. */
	const foldable = $derived(!!bar);
	const shut = $derived(foldable && folded);
	// A phone starts with the picks box closed, so the circle of the map starts large (owner, 2026-11-30). The player picks on
	// the map, and a tap on the count or on the fold button opens the box.
	$effect(() => {
		if (!stacked || foldSet) return;
		foldSet = true;
		folded = true;
	});
	/** The height of the column for the globe: no higher than the screen lets it be (tight). */
	const fitPanel = $derived(Math.min(panelHeight, boxHeight - FOLD_ROOM - 3 * GAP_PX));
	/** Screen pixels between the bottom of the column and the room of its fold button. */
	const below = $derived(boxHeight - fitPanel - FOLD_ROOM - 4 * GAP_PX);
	/** Stacked: screen pixels between the question at the top and the picks at the bottom. */
	const between = $derived(boxHeight - headHeight - bodyHeight - 4 * GAP_PX);
	/** The column is too high for the screen. It stops above the room of its fold button and scrolls. */
	const tight = $derived(!stacked && boxHeight > 0 && contentHeight + FOLD_ROOM + 3 * GAP_PX > boxHeight);
	/** The globe at the start zoom: its diameter and its centre in screen pixels.
	    It is in the exact middle of the free part of the screen (owner, 2026-11-30: "Globe/map is still not 100% centered"):
	    stacked, between the question and the picks; otherwise left of the column, or below a short column when it is larger
	    there. It is as large as it can be there with GAP_PX clear of the fold button, the home control and the symbols and sound
	    buttons. The round controls count as circles, so the globe gets only as small as necessary. The zoom ring (LensRing) takes
	    the outer band of the circle, and its plate and caps outside the circle also stay clear (lens ring, 2026-11-30). */
	const fit = $derived.by(() => {
		if (!boxWidth || !boxHeight) return null;
		const top = stacked ? headHeight + 2 * GAP_PX : GAP_PX;
		/** The bottom of the free part at the left: above the picks (stacked) or the screen edge. */
		const floor = stacked ? boxHeight - bodyHeight - 2 * GAP_PX : boxHeight - GAP_PX;
		const round: Circle[] = [];
		// The home control of a phone: a circle of 13.5 px in the middle of its 44 px tap area, at the top left of the free part.
		if (stacked) round.push({ x: GAP_PX + 22, y: top + 22, r: 13.5 });
		// The fold button: a circle of 13.5 px in the middle of its 44 px tap area, 8 px past the edge of the picks box (.fold).
		if (foldable) round.push({ x: stacked ? boxWidth / 2 : boxWidth - GAP_PX - panelWidth / 2, y: stacked ? floor : fitPanel + 2 * GAP_PX, r: 13.5 });
		// The symbols and sound buttons are at the top right of the free part: under the question on a phone, left of the column
		// otherwise. The + and − caps of the ring are at the bottom right (lens ring, 2026-11-30).
		const buttons = [{ x: (stacked ? boxWidth : boxWidth - panelWidth - GAP_PX) - GAP_PX - zoomWidth, y: top, w: zoomWidth, h: zoomHeight }];
		// On a phone the circle goes up from the middle, away from the controls at the bottom, when that makes it larger
		// (owner, 2026-11-30: "I want the circle to be larger on a phone").
		const { x, y, r } = stacked
			? tallFit({ x: GAP_PX, y: top, w: boxWidth - 2 * GAP_PX, h: between }, round, buttons, GAP_PX, outside)
			: middleFit(
					[
						{ x: GAP_PX, y: GAP_PX, w: boxWidth - panelWidth - 3 * GAP_PX, h: boxHeight - 2 * GAP_PX },
						{ x: GAP_PX, y: fitPanel + 2 * GAP_PX, w: boxWidth - 2 * GAP_PX, h: boxHeight - fitPanel - 3 * GAP_PX }
					],
					round,
					buttons,
					GAP_PX,
					outside
				);
		// The size of the globe at the start zoom: the map circle inside the band of the ring.
		return { size: 2 * lensRing(r).r0, x, y };
	});
	/** The map padding that puts the centre of the globe at the centre of the fit. */
	const padding = $derived(
		fit && {
			left: Math.max(0, 2 * fit.x - boxWidth),
			right: Math.max(0, boxWidth - 2 * fit.x),
			top: Math.max(0, 2 * fit.y - boxHeight),
			bottom: Math.max(0, boxHeight - 2 * fit.y)
		}
	);
	const answerSet = $derived(new Set(answers ?? []));
	const pickedSet = $derived(new Set(picked));
	/** On the reveal: the correct countries that the player did not pick. */
	const missed = $derived((answers ?? []).filter((code) => !pickedSet.has(code)));
	/** The pins in pick order, where they are on the screen. The order is the step of each pick on the reveal. */
	const pins = $derived.by(() => {
		void moved;
		const globe = map;
		if (!globe || !ready) return [];
		return picked.flatMap((code, step) => {
			const place = pinPlaces.get(code);
			if (!place) return [];
			const { x, y } = globe.project(place);
			return [{ code, step, x, y, facing: facing(globe, place) }];
		});
	});

	/**
	 * The lens (owner request, 2026-11-30, as on the globe of the score screen): the ink ring stays the size of the globe at the
	 * start zoom, and a larger globe shows only inside it. Its centre is the centre of the view. The seals and the hatch use it.
	 */
	const lens = $derived.by(() => {
		void moved;
		const globe = map;
		if (!globe || !ready || !fit) return null;
		const { x, y } = globe.project(globe.getCenter());
		return { x, y, r: lensRadius(globe) };
	});
	type LensAt = { x: number; y: number; r: number };
	/**
	 * A change of the free part while the globe moves into it (a fold, Lock in, Next question): the centre and the radius of the
	 * lens before and after. endSteer ends it.
	 */
	let lensMove: { from: LensAt; to: LensAt } | undefined;

	/**
	 * The radius of the lens in screen pixels: the edge of the globe at the start zoom. It uses the size that the globe was fitted to
	 * last (fitted), not the new fit: the fit changes one frame before the globe starts to move into it. While the globe moves into
	 * a new free part, the radius changes as the centre moves, so it does not jump.
	 */
	function lensRadius(globe: GlobeMap): number {
		const size = fitted?.size ?? fit?.size;
		if (!lensMove) return size ? size / 2 : Infinity;
		const { from, to } = lensMove;
		const span = Math.hypot(to.x - from.x, to.y - from.y);
		// The centre stays: the larger radius, so the globe is never cut.
		if (span < 1) return Math.max(from.r, to.r);
		const now = globe.project(globe.getCenter());
		const t = Math.min(1, Math.hypot(now.x - from.x, now.y - from.y) / span);
		// MapLibre moves the centre in a straight line and the zoom at the same rate, so the size of the globe at the start zoom changes
		// in a geometric series. A straight line from size to size is never smaller than that.
		return from.r + (to.r - from.r) * t;
	}

	/** The distance in pixels from the camera to the centre of the view, as MapLibre computes it. `height`: of the map in pixels. */
	function cameraDistance(globe: GlobeMap, height = globe.getContainer().clientHeight): number {
		return (0.5 / Math.tan((globe.getVerticalFieldOfView() * Math.PI) / 360)) * height;
	}

	/** The number of straight pieces of the outline ring. */
	const EDGE_SEGMENTS = 256;
	/** The ring: a strip with a point inside and a point outside the edge at each angle. The strip covers the line. */
	const EDGE_VERTEX = `
		attribute vec2 a_ring; // angle in radians, -1 inside or 1 outside
		uniform vec2 u_centre; // device pixels from the bottom left
		uniform float u_radius;
		uniform float u_pad;
		uniform vec2 u_size;
		void main() {
			vec2 p = u_centre + (u_radius + a_ring.y * u_pad) * vec2(cos(a_ring.x), sin(a_ring.x));
			gl_Position = vec4(p / u_size * 2.0 - 1.0, 0.0, 1.0);
		}`;
	/** Each pixel gets the part of it that the line covers, from its distance to the edge. */
	const EDGE_FRAGMENT = `
		precision highp float;
		uniform vec2 u_centre;
		uniform float u_radius;
		uniform float u_width;
		uniform vec3 u_colour;
		void main() {
			float off = abs(length(gl_FragCoord.xy - u_centre) - u_radius);
			float a = clamp(u_width / 2.0 + 0.5 - off, 0.0, 1.0);
			gl_FragColor = vec4(u_colour * a, a);
		}`;

	/** A quad over the whole map. */
	const LENS_VERTEX = `
		attribute vec2 a_corner;
		void main() {
			gl_Position = vec4(a_corner, 0.0, 1.0);
		}`;
	/** Outside the lens, the map goes: each pixel keeps only the part of it inside the circle. */
	const LENS_FRAGMENT = `
		precision highp float;
		uniform vec2 u_centre;
		uniform float u_radius;
		void main() {
			gl_FragColor = vec4(0.0, 0.0, 0.0, clamp(length(gl_FragCoord.xy - u_centre) - u_radius + 0.5, 0.0, 1.0));
		}`;

	/**
	 * The thin ink outline on the edge of the globe, so the globe stands apart from the paper (owner request, 2026-11-29).
	 * Zoomed in, it stays on the edge of the lens, and the map outside the lens goes.
	 * The map draws it as its last layer, in the same frame as the globe. An SVG circle on the page cost approximately 1 ms
	 * for each frame on a desktop, because the browser painted it again at each move.
	 */
	function edgeLayer(globe: GlobeMap): CustomLayerInterface {
		let program: WebGLProgram | null = null;
		let buffer: WebGLBuffer | null = null;
		let lensProgram: WebGLProgram | null = null;
		let quad: WebGLBuffer | null = null;
		const at: Record<string, WebGLUniformLocation | null> = {};
		const lensAt: Record<string, WebGLUniformLocation | null> = {};
		const colour = [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16) / 255);
		return {
			id: 'edge',
			type: 'custom',
			renderingMode: '2d',
			onAdd(_map, gl) {
				const shader = (type: number, source: string) => {
					const made = gl.createShader(type)!;
					gl.shaderSource(made, source);
					gl.compileShader(made);
					return made;
				};
				const link = (vertex: string, fragment: string, attribute: string) => {
					const made = gl.createProgram()!;
					gl.attachShader(made, shader(gl.VERTEX_SHADER, vertex));
					gl.attachShader(made, shader(gl.FRAGMENT_SHADER, fragment));
					gl.bindAttribLocation(made, 0, attribute);
					gl.linkProgram(made);
					if (!gl.getProgramParameter(made, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(made));
					return made;
				};
				program = link(EDGE_VERTEX, EDGE_FRAGMENT, 'a_ring');
				for (const name of ['u_centre', 'u_radius', 'u_pad', 'u_size', 'u_width', 'u_colour']) at[name] = gl.getUniformLocation(program, name);
				lensProgram = link(LENS_VERTEX, LENS_FRAGMENT, 'a_corner');
				for (const name of ['u_centre', 'u_radius']) lensAt[name] = gl.getUniformLocation(lensProgram, name);
				quad = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, quad);
				gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
				const ring = new Float32Array((EDGE_SEGMENTS + 1) * 4);
				for (let i = 0; i <= EDGE_SEGMENTS; i++) {
					const angle = (2 * Math.PI * i) / EDGE_SEGMENTS;
					ring.set([angle, -1, angle, 1], i * 4);
				}
				buffer = gl.createBuffer();
				gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
				gl.bufferData(gl.ARRAY_BUFFER, ring, gl.STATIC_DRAW);
			},
			render(gl) {
				if (!program || !lensProgram) return;
				// MapLibre draws a canvas larger than 4096 px at a lower pixel ratio than the screen: use the ratio of the drawing buffer.
				const ratio = gl.drawingBufferWidth / parseFloat(globe.getCanvas().style.width);
				const center = globe.getCenter();
				const { x, y } = globe.project(center);
				// The height of the drawing buffer, not of the page element: no layout read in the frame.
				const distance = cameraDistance(globe, gl.drawingBufferHeight / ratio);
				const edge = globeEdge(globe.getZoom(), center.lat, distance) * ratio;
				const lensEdge = lensRadius(globe) * ratio;
				const radius = Math.min(edge, lensEdge);
				// The depth of the globe must not hide the erase or the ring. MapLibre sets its state again after this layer.
				gl.disable(gl.DEPTH_TEST);
				// At the start zoom, the globe is the lens: no erase. One pixel more, because the two sizes differ by a rounding error.
				if (edge > lensEdge + 1) {
					gl.useProgram(lensProgram);
					gl.uniform2f(lensAt.u_centre, x * ratio, gl.drawingBufferHeight - y * ratio);
					gl.uniform1f(lensAt.u_radius, lensEdge);
					gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
					gl.bindBuffer(gl.ARRAY_BUFFER, quad);
					gl.enableVertexAttribArray(0);
					gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
					gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
					gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
				}
				gl.useProgram(program);
				gl.uniform2f(at.u_centre, x * ratio, gl.drawingBufferHeight - y * ratio);
				gl.uniform1f(at.u_radius, radius);
				// Half the line, one pixel to blend, and the gap between a straight piece of the strip and the circle.
				gl.uniform1f(at.u_pad, ratio / 2 + 1 + radius * (1 - Math.cos(Math.PI / EDGE_SEGMENTS)));
				gl.uniform2f(at.u_size, gl.drawingBufferWidth, gl.drawingBufferHeight);
				gl.uniform1f(at.u_width, ratio);
				gl.uniform3fv(at.u_colour, colour);
				// The line lies half on the globe: the depth of the globe must not hide that half (DEPTH_TEST is off).
				gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
				gl.enableVertexAttribArray(0);
				gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
				gl.drawArrays(gl.TRIANGLE_STRIP, 0, (EDGE_SEGMENTS + 1) * 2);
				gl.disableVertexAttribArray(0);
			},
			onRemove(_map, gl) {
				gl.deleteProgram(program);
				gl.deleteBuffer(buffer);
				gl.deleteProgram(lensProgram);
				gl.deleteBuffer(quad);
			}
		};
	}

	/**
	 * The zoom that shows the whole globe in the free part of the screen, with its centre at `latitude`. With a factor, the zoom
	 * at which the globe is that many times as large on the screen.
	 */
	function leastZoom(globe: GlobeMap, latitude: number, factor = 1): number {
		return globeZoom((fit?.size ?? 1) * factor, latitude, cameraDistance(globe));
	}

	/** The view for isFacing: the centre, the radius of the globe and the camera distance (pixels). */
	function viewOf(globe: GlobeMap) {
		const { lng, lat } = globe.getCenter();
		const radius = (512 * 2 ** globe.getZoom()) / (2 * Math.PI) / Math.cos((lat * Math.PI) / 180);
		return { center: [lng, lat] as [number, number], radius, distance: cameraDistance(globe) };
	}

	/** True when the place is on the side of the globe that the player sees. */
	function facing(globe: GlobeMap, place: [number, number]): boolean {
		return isFacing(place, viewOf(globe));
	}


	/** The colour `a` mixed with `share` of the colour `b`, as CSS color-mix in srgb. Both are #rrggbb. */
	const mix = (a: string, b: string, share: number) =>
		'#' +
		[1, 3, 5]
			.map((i) =>
				Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - share) + parseInt(b.slice(i, i + 2), 16) * share)
					.toString(16)
					.padStart(2, '0')
			)
			.join('');

	/** The colours of the page (app.css). */
	const css = typeof document === 'undefined' ? null : getComputedStyle(document.documentElement);
	const [vellum, sea, ink, sepia, blue, wax, paper, gilt] = ['--vellum', '--sea', '--ink', '--sepia', '--blue', '--wax', '--paper', '--gilt'].map(
		(name) => css?.getPropertyValue(name).trim() || '#000000'
	);
	/** The washes of the answers (owner picks "Map Washes" O and G, 2026-11-30): the land of a pick, a right and a wrong pick, and the hatch. */
	const [pickLand, rightLand, wrongLand, rightSeal, charcoalInk] = ['--pick-land', '--right-land', '--wrong-land', '--right-seal', '--charcoal'].map(
		(name) => css?.getPropertyValue(name).trim() || '#000000'
	);
	/** The light blue of the rivers and of the lakes (item M, owner 2026-12-01: "Make their color light blue"). */
	const [riverBlue, lakeBlue] = ['--river', '--lake'].map((name) => css?.getPropertyValue(name).trim() || '#000000');
	/** The art of the sea (sea.js) in the colours of the page. */
	const SEA_DRAW = seaArt({ ink, vellum, sea, sepia, blue, wax, paper, gilt });

	/** The colour of each country now. A country with no colour here is vellum. */
	const colours = new Map<string, string>();
	type Fade = { code: string; from: string; to: string; start: number; duration: number };
	let fades: Fade[] = [];
	let frame = 0;

	/** Gives the land and the dot of a country a colour. Its territories share its code, so they get the colour too. */
	function paint(code: string, color: string) {
		colours.set(code, color);
		// While the WebGL context is lost, there is no style. The style.load event gives the colours again.
		if (ready && map?.style) for (const source of ['land', 'detail', 'dots', 'shown']) map.setFeatureState({ source, id: code }, { color });
	}

	/** Changes the colour of a country to `to` in `duration` ms from `start` ms after mountedAt. */
	function fade(code: string, to: string, start: number, duration: number) {
		const from = colours.get(code) ?? vellum;
		fades = [...fades.filter((f) => f.code !== code), { code, from, to, start, duration }];
		frame ||= requestAnimationFrame(tick);
	}

	function tick() {
		frame = 0;
		if (!ready) return;
		const now = elapsed();
		fades = fades.filter((f) => {
			if (now < f.start) return true;
			const t = prefersReducedMotion.current || !f.duration ? 1 : Math.min(1, (now - f.start) / f.duration);
			paint(f.code, mix(f.from, f.to, cubicOut(t)));
			return t < 1;
		});
		if (fades.length) frame = requestAnimationFrame(tick);
	}

	/** The land of each wash (washOf). A missed answer keeps its vellum land: it gets the hatch. */
	const LAND: Record<Wash, string> = { pick: pickLand, right: rightLand, wrong: wrongLand, missed: vellum };
	/**
	 * Gives a country the land of its wash now: ochre for a pick, sap green or rose madder on the reveal, else vellum. The colour
	 * changes in `duration` ms from `start` (ms after mountedAt). Each change of the colour of a pick goes through here.
	 */
	function wash(code: string, start: number, duration: number) {
		const now = washOf(code, picked, answers);
		fade(code, now ? LAND[now] : vellum, start, duration);
	}

	/*
	 * K1 "Hatch strokes" (owner pick, 2026-11-30; rules in charcoal.ts). MapLibre cannot clip a moving edge, so the sweep draws on
	 * a 2D canvas over the map, with the outline projected again in each frame. The ochre stays in MapLibre (wash), and so does the
	 * faint hatch at the end: a fill-pattern layer with the feature state `char`.
	 */
	type Projected = { path: Path2D; box: Box };
	/**
	 * The sweeps that draw now, by country code. `done`: the last frame, which stays one frame while MapLibre takes over. `outline`:
	 * the outline on the screen at the map move `seen` and the canvas size `size` (projected again only when one changes).
	 */
	const sweeps = new Map<string, Shade & { done?: boolean; outline: Projected | null; seen: number; size: string }>();
	/** The faint hatch of each country (1: a pick), also before the map is ready. */
	const chars = new Map<string, number>();
	let charCanvas = $state<HTMLCanvasElement>();
	let charFrame = 0;
	/** The hatch tile of each pass, at 2 pixels for each screen pixel, and its pattern on the sweep canvas (made once). */
	let passTiles: HTMLCanvasElement[] = [];
	let passPatterns: CanvasPattern[] = [];
	/** The size of a hatch tile in screen pixels. */
	const CHAR_TILE = 128;
	/** `wound`: the polygons in the winding of d3-geo, for clipToCap (made on the first sweep of the country). */
	type Outline = { polygons: [number, number][][][]; wound?: [number, number][][][] };
	/** The polygons of each country code, of the base shapes and of the detailed shapes. Its territories share the code. */
	const outlines: { land: Map<string, Outline>; detail: Map<string, Outline> } = { land: new Map(), detail: new Map() };
	/**
	 * A country with more points on the screen gets the fade, not the sweep: each frame of a map move projects them all. The sweep
	 * clips each country to the screen first, so a zoomed-in view keeps few points even of Canada (68 000 in the detailed shapes).
	 * The clip reads all the points of the country on each frame of a map move in the sweep (420 ms): Canada approximately 15 ms
	 * on a desktop, Russia and the United States approximately 7 ms.
	 */
	const SWEEP_POINTS = 8000;

	function outlinesOf(features: ReturnType<typeof landFeatures>): Map<string, Outline> {
		const found = new Map<string, Outline>();
		for (const f of features) {
			const code = f.properties.code;
			if (!code || f.geometry.type !== 'MultiPolygon') continue;
			const polygons = f.geometry.coordinates as [number, number][][][];
			found.set(code, { polygons: [...(found.get(code)?.polygons ?? []), ...polygons] });
		}
		return found;
	}

	/** A hatch tile with the lines of the passes `passes` (each at its strength when there are more). The lines join at the edges. */
	function charTile(passes: number[]): HTMLCanvasElement {
		const tile = document.createElement('canvas');
		tile.width = tile.height = 2 * CHAR_TILE;
		const g = tile.getContext('2d')!;
		g.scale(2, 2);
		g.strokeStyle = charcoalInk;
		g.lineCap = 'round';
		for (const i of passes)
			for (const line of hatchLines(CHAR_TILE, CHAR_TILE, PASSES[i].angle, i + 1))
				for (const dx of [-CHAR_TILE, 0, CHAR_TILE])
					for (const dy of [-CHAR_TILE, 0, CHAR_TILE]) {
						g.globalAlpha = line.alpha * (passes.length > 1 ? PASSES[i].alpha : 1);
						g.lineWidth = line.width;
						g.beginPath();
						g.moveTo(line.x0 + dx, line.y0 + dy);
						g.lineTo(line.x1 + dx, line.y1 + dy);
						g.stroke();
					}
		return tile;
	}

	/** Shows or hides the faint hatch of a country. */
	function setChar(code: string, on: number) {
		chars.set(code, on);
		if (ready && map?.style) for (const source of ['land', 'detail']) map.setFeatureState({ source, id: code }, { char: on });
	}

	/**
	 * The cap of the globe (degrees from the centre of the view) that covers the canvas, never past the horizon. Half a degree stays
	 * inside the horizon, so each point in the cap projects on the side that the camera sees.
	 */
	function screenCap(globe: GlobeMap, view: ReturnType<typeof viewOf>, w: number, h: number): number {
		const horizon = horizonAngle(view) - 0.5;
		let far = 0;
		for (const corner of [[0, 0], [w, 0], [0, h], [w, h]] as [number, number][]) {
			const { lng, lat } = globe.unproject(corner);
			far = Math.max(far, (geoDistance([lng, lat], view.center) * 180) / Math.PI);
		}
		// One degree more, so the cut is off the screen. A corner with no real point gives the horizon.
		return Number.isFinite(far) ? Math.min(horizon, far + 1) : horizon;
	}

	/**
	 * The outline of a country on the screen now, and its box: only its parts in the view, cut at the edge of the screen and at the
	 * horizon (owner report of 2026-11-30: zoomed in, a country that went past the horizon had no sweep). Null when no part is in the
	 * view, when the view has too many of its points, or when the box is too small (a dot country): then there is no sweep.
	 */
	function outlineOf(globe: GlobeMap, code: string, w: number, h: number): Projected | null {
		const detailed = globe.getZoom() >= DETAIL_ZOOM && detailState === 'done';
		const outline = (detailed ? outlines.detail : outlines.land).get(code);
		if (!outline) return null;
		const view = viewOf(globe);
		const cap = screenCap(globe, view, w, h);
		outline.wound ??= outline.polygons.map(d3Winding);
		const path = new Path2D();
		const boxes: Box[] = [];
		let points = 0;
		for (const polygon of outline.wound) {
			const rings = clipToCap(polygon, view.center, cap);
			if (!rings.length) continue;
			points += rings.reduce((n, ring) => n + ring.length, 0);
			if (points > SWEEP_POINTS) return null;
			const part = new Path2D();
			const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
			for (const ring of rings)
				ring.forEach((point, i) => {
					const { x, y } = globe.project(point);
					[box.x0, box.y0, box.x1, box.y1] = [Math.min(box.x0, x), Math.min(box.y0, y), Math.max(box.x1, x), Math.max(box.y1, y)];
					if (i) part.lineTo(x, y);
					else part.moveTo(x, y);
				});
			if (box.x1 < 0 || box.x0 > w || box.y1 < 0 || box.y0 > h) continue;
			path.addPath(part);
			boxes.push(box);
		}
		const box = sweepBox(boxes, w, h);
		return box && { path, box };
	}

	/**
	 * A pick (`on`) or a removed pick. With a sweep: three passes of lines from the west, and the ochre under the last pass; or the
	 * ochre goes and an eraser takes the lines away. With no sweep (reduced motion, a dot country, the far side): a fade, as before.
	 */
	function charcoal(code: string, on: boolean) {
		const now = performance.now();
		const old = sweeps.get(code);
		const from = old ? shadeAt(old, now, false).p : on ? 0 : 1;
		const [globe, canvas] = [map, charCanvas];
		const outline = !prefersReducedMotion.current && ready && globe && canvas && passTiles.length ? outlineOf(globe, code, canvas.clientWidth, canvas.clientHeight) : null;
		if (!on) setChar(code, 0);
		if (!outline) {
			sweeps.delete(code);
			wash(code, elapsed(), PICK_MS);
			if (on) setChar(code, 1);
			charFrame ||= requestAnimationFrame(drawCharcoal);
			return;
		}
		sweeps.set(code, { on, from, at: now, outline, seen: moves, size: `${canvas!.clientWidth}x${canvas!.clientHeight}` });
		// The ochre stays in MapLibre: it comes in under the last pass, and it goes first on an erase (ochreWindow).
		const { start, duration } = ochreWindow(on, from);
		wash(code, elapsed() + start, duration);
		charFrame ||= requestAnimationFrame(drawCharcoal);
	}

	/** The patterns of the passes on the sweep canvas, with the tiles at 2 pixels for each screen pixel. */
	function makePatterns(g: CanvasRenderingContext2D) {
		passPatterns = passTiles.flatMap((tile) => {
			const pattern = g.createPattern(tile, 'repeat');
			pattern?.setTransform(new DOMMatrix().scale(0.5));
			return pattern ? [pattern] : [];
		});
	}

	/** Draws the sweeps of this frame on the canvas over the map. */
	function drawCharcoal() {
		charFrame = 0;
		const [globe, canvas] = [map, charCanvas];
		if (!globe || !canvas) return;
		if (!sweeps.size) {
			// No sweep: the canvas gives back its memory (approximately 5 MB on a phone) and shows nothing.
			[canvas.width, canvas.height] = [0, 0];
			return;
		}
		const [w, h] = [canvas.clientWidth, canvas.clientHeight];
		const dpr = Math.min(2, devicePixelRatio || 1);
		if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) [canvas.width, canvas.height] = [Math.round(w * dpr), Math.round(h * dpr)];
		const g = canvas.getContext('2d');
		if (!g) return;
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.clearRect(0, 0, w, h);
		if (!passPatterns.length) makePatterns(g);
		const now = performance.now();
		for (const [code, s] of sweeps) {
			if (s.done) {
				sweeps.delete(code);
				continue;
			}
			const { p, moving } = shadeAt(s, now, false);
			// The outline is projected again only after a move of the map or a new size of the canvas.
			if (s.seen !== moves || s.size !== `${w}x${h}`) [s.outline, s.seen, s.size] = [globe.style ? outlineOf(globe, code, w, h) : null, moves, `${w}x${h}`];
			const outline = s.outline;
			if (!moving || !outline) {
				// The end: MapLibre shows the faint hatch from its next frame, so this frame stays once more.
				if (s.on) setChar(code, 1);
				s.done = true;
				if (!outline) continue;
			}
			const { path, box } = outline;
			const width = box.x1 - box.x0;
			g.save();
			g.clip(path, 'evenodd');
			PASSES.forEach((pass, i) => {
				const k = cover(moving ? p : s.on ? 1 : 0, i);
				const pattern = passPatterns[i];
				if (!k || !pattern) return;
				g.save();
				// A pick hatches from the west edge. The eraser keeps the east part longest, as in the chooser the owner saw.
				const edge = s.on ? box.x0 + width * k : box.x1 - width * k;
				g.beginPath();
				if (s.on) g.rect(box.x0 - 2, box.y0 - 2, edge - box.x0 + 2, box.y1 - box.y0 + 4);
				else g.rect(edge, box.y0 - 2, box.x1 - edge + 2, box.y1 - box.y0 + 4);
				g.clip();
				g.globalAlpha = pass.alpha * strength(s.on, moving ? p : s.on ? 1 : 0);
				g.fillStyle = pattern;
				g.fillRect(box.x0 - 2, box.y0 - 2, width + 4, box.y1 - box.y0 + 4);
				g.restore();
			});
			g.restore();
		}
		// One more frame after the last sweep: it gives back the memory of the canvas.
		charFrame = requestAnimationFrame(drawCharcoal);
	}

	/** Question: a pick turns ochre. A removed pick turns back to vellum. */
	let waxed = new Set<string>();
	/** True while the map shows a reveal. On the map of the day (MapHost), the answers come with Lock in and go with Next question. */
	let revealing = untrack(() => !!answers);
	// Before the DOM changes: the seals must know their stamp times (shownAt) on Lock in, and that they fade out (clearing) on Next question.
	$effect.pre(() => {
		if (!!answers !== revealing) {
			revealing = !!answers;
			untrack(revealing ? startReveal : endReveal);
		}
		if (answers) return;
		// K1: a pick hatches in, a removed pick is erased (charcoal).
		untrack(() => {
			for (const code of picked) if (!waxed.has(code)) charcoal(code, true);
			for (const code of waxed) if (!pickedSet.has(code)) charcoal(code, false);
		});
		waxed = new Set(picked);
	});

	/**
	 * Turns the globe so that `center` is in the middle of the free part. The globe keeps its size on the screen. With a
	 * `factor` (the reveal), it gets that many times as large as the whole globe at the start.
	 */
	function turnTo(center: [number, number] | null, factor?: number) {
		const globe = map;
		if (!globe || !center) return;
		stopSteps();
		const size = () => (factor ? { zoom: leastZoom(globe, center[1], factor) } : {});
		// The clicks are for the zoom of the player: none while the reveal turns (quietUntil).
		if (factor) quietUntil = performance.now() + TURN_MS + 100;
		if (!prefersReducedMotion.current) {
			steerTo(() => ({ center, ...size() }), TURN_MS);
			return;
		}
		const cos = (latitude: number) => Math.cos((latitude * Math.PI) / 180);
		if (steer) endSteer();
		globe.jumpTo({ center, zoom: globe.getZoom() + Math.log2(cos(center[1]) / cos(globe.getCenter().lat)), ...size() });
	}

	/** Moves the globe to `to()` in `duration` ms, in the free part of the screen (see steer). */
	function steerTo(to: Target, duration: number) {
		const globe = map;
		if (!globe || !padding) return;
		const move = { to, end: performance.now() + duration };
		steer = move;
		globe.easeTo({ ...to(), padding, duration });
		clearTimeout(steerTimer);
		steerTimer = setTimeout(() => steer === move && endSteer(), duration + 50);
	}

	/** The end of a move of the code: the globe gets the least size and the padding of the free part of now. */
	function endSteer() {
		steer = undefined;
		lensMove = undefined;
		clearTimeout(steerTimer);
		if (!map || !fit || !padding) return;
		leastSize = fit.size;
		map.setPadding(padding);
	}

	/** The player moves the globe: a move of the code stops. */
	function takeOver() {
		stopSteps();
		if (steer) endSteer();
	}

	/** A pick by the search box can be on the far side of the globe. The globe turns to it. */
	let lastPicks: string[] | undefined;
	$effect(() => {
		if (answers || !ready || !map) return;
		const added = lastPicks && picked.find((code) => !lastPicks!.includes(code));
		lastPicks = picked;
		const place = added && pinPlaces.get(added);
		if (place && !untrack(() => facing(map!, place))) turnTo(place);
	});

	onMount(() => {
		let gone = false;
		Promise.all([loadLibrary(), load<World>('world.json')])
			.then(([library, world]) => {
				if (gone || !container) return;
				geometries = world.objects.land.geometries;
				pinPlaces = new Map(geometries.flatMap(({ properties: p }) => (p.code && p.pin ? [[p.code, p.pin]] : [])));
				const isGroup: ExpressionSpecification = ['has', 'point_count'];
				const pip = { 'circle-radius': PIP_PX, 'circle-color': ink };
				const tap = { 'circle-radius': TAP_PX, 'circle-opacity': 0 };
				const empty: FeatureCollection = { type: 'FeatureCollection', features: [] };
				const fill: ExpressionSpecification = [
					'case',
					['==', ['get', 'code'], null],
					mix(vellum, sepia, 0.18),
					['to-color', ['coalesce', ['feature-state', 'color'], vellum]]
				];
				const town = { 'circle-radius': DOT_PX, 'circle-color': fill, 'circle-stroke-color': ink, 'circle-stroke-width': 1 };
				// Antarctica around the South Pole is a fill closed through the pole and a coast line (landFeatures): each layer takes one.
				const notPoleFill: ExpressionSpecification = ['!=', ['get', 'pole'], 'fill'];
				const notPoleLine: ExpressionSpecification = ['!=', ['get', 'pole'], 'line'];

				/** The land layers of one source: ripple lines, coast, land and borders. */
				const landLayers = (source: string, minzoom = 0): { under: LayerSpecification[]; over: LayerSpecification[] } => {
					const layers: { under: LayerSpecification[]; over: LayerSpecification[] } = {
					under: [
						// Each ripple line is a wide ink line under a narrower sea line. The land covers the inner half. Round joins:
						// a wide line with sharp (miter) joins makes spikes at sharp corners and diamonds around small islands.
						...RIPPLE_PX.flatMap((gap): LayerSpecification[] => [
							{ id: `${source}-ripple-${gap}`, type: 'line', source, filter: notPoleFill, layout: ROUND, paint: { 'line-color': mix(sea, ink, 0.5), 'line-width': 2 * gap + RIPPLE_W } },
							{ id: `${source}-wash-${gap}`, type: 'line', source, filter: notPoleFill, layout: ROUND, paint: { 'line-color': sea, 'line-width': 2 * gap - RIPPLE_W } }
						]),
						{ id: `${source}-coast`, type: 'line', source, filter: notPoleFill, layout: ROUND, paint: { 'line-color': ink, 'line-width': 2 * COAST_PX } },
						{ id: `${source}-land`, type: 'fill', source, filter: notPoleLine, paint: { 'fill-color': fill } },
						// K1: the faint hatch of a pick (feature state `char`, setChar), over the ochre and under the borders.
						{ id: `${source}-charcoal`, type: 'fill', source, filter: notPoleLine, paint: { 'fill-pattern': 'charcoal', 'fill-opacity': ['*', SETTLED, ['coalesce', ['feature-state', 'char'], 0]] } }
					],
					over: [
						{
							id: `${source}-border`,
							type: 'line',
							source,
							filter: notPoleFill,
							paint: { 'line-color': sepia, 'line-width': BORDER_PX, 'line-dasharray': DASH_PX.map((n) => n / BORDER_PX) }
						},
						// On the reveal, each missed answer gets a hatch and an edge in the colour of a right seal (showHatch).
						{ id: `${source}-hatch`, type: 'fill', source, filter: missedFilter(), paint: { 'fill-pattern': 'hatch', 'fill-opacity': 0 } },
						{ id: `${source}-hatch-edge`, type: 'line', source, filter: missedFilter(), paint: { 'line-color': rightSeal, 'line-width': 1, 'line-opacity': 0 } }
					]
					};
					const from = (list: LayerSpecification[]) =>
						list.map((layer) => {
							const key = OPACITY[layer.type as keyof typeof OPACITY];
							// A change of level shows at once. The hatch keeps its own fade.
							const paint: Record<string, unknown> = { [`${key}-transition`]: { duration: 0, delay: 0 }, ...layer.paint };
							if (source === 'detail') paint[key] = levelOpacity(source, (paint[key] as number | undefined) ?? 1);
							return { ...layer, minzoom, paint } as LayerSpecification;
						});
					return { under: from(layers.under), over: from(layers.over) };
				};
				// The detailed shapes show from DETAIL_ZOOM, when they are loaded (loadDetail). Their layers start one level before
				// with opacity 0 (levelOpacity).
				const [base, detail] = [landLayers('land'), landLayers('detail', DETAIL_ZOOM - 1)];
				const baseFeatures = landFeatures(world);
				outlines.land = outlinesOf(baseFeatures);
				const globe = new library.Map({
					container,
					attributionControl: false,
					center: START,
					zoom: 1,
					maxPitch: 0,
					dragRotate: false,
					touchPitch: false,
					keyboard: false,
					doubleClickZoom: false,
					boxZoom: false,
					clickTolerance: 4,
					style: {
						version: 8,
						projection: { type: 'globe' },
						// No sky and no air around the globe: the paper of the page shows there.
						sky: { 'atmosphere-blend': 0 },
						sources: {
							land: { type: 'geojson', data: { type: 'FeatureCollection', features: baseFeatures }, promoteId: 'code' },
							detail: { type: 'geojson', data: empty, promoteId: 'code' },
							// Small countries near each other on the screen join a group mark (MapLibre clusters). A tap on a group zooms in to it.
							dots: { type: 'geojson', data: dotsOf(false), promoteId: 'code', cluster: true, clusterRadius: GROUP_PX },
							shown: { type: 'geojson', data: dotsOf(true), promoteId: 'code' },
							// The features load when the player first zooms near them, the 10m rivers and lakes with the 10m shapes (loadOnce).
							features: { type: 'geojson', data: empty },
							features10: { type: 'geojson', data: empty },
							// The two finest levels of marks (item K, D2): they load only near the zoom where they show (showFeatures).
							featuresFine: { type: 'geojson', data: empty },
							// The rivers (item K, R1): packed files that the game unpacks (loadRivers), so they start with no data.
							rivers4: { type: 'geojson', data: empty },
							rivers16: { type: 'geojson', data: empty },
							rivers64: { type: 'geojson', data: empty },
							// The faint mountain marks of the start zoom: a small file, so it loads with the globe.
							start: { type: 'geojson', data: asset('map/start.json') },
							// The sea art shows at the start zoom, so it loads with the globe too.
							crests: { type: 'geojson', data: asset('map/sea.json') },
							'sea-art': { type: 'geojson', data: SEA_FEATURES }
						},
						layers: [
							{ id: 'sea', type: 'background', paint: { 'background-color': sea } },
							// The old-map art of the sea (owner picks, 2026-11-29): wave crests, rhumb lines, then the roses, creatures and ships.
							// It is under the land, the borders and the picks, and it keeps its size on the screen at each zoom. The crests lie
							// flat on the sea: crests that face the screen crowd at the edge of the globe and stick out past its outline.
							{
								id: 'sea-crest',
								type: 'symbol',
								source: 'crests',
								layout: { 'icon-image': 'sea-crest', 'icon-pitch-alignment': 'map', 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }
							},
							{ id: 'sea-rhumb', type: 'line', source: 'sea-art', filter: ['==', ['get', 'k'], 'rhumb'], paint: { 'line-color': ink, 'line-opacity': 0.22, 'line-width': 0.45 } },
							{
								id: 'sea-art',
								type: 'symbol',
								source: 'sea-art',
								filter: ['==', ['get', 'k'], 'art'],
								layout: { 'icon-image': ['concat', 'sea-', ['get', 'a']], 'icon-allow-overlap': true, 'icon-ignore-placement': true },
								paint: { 'icon-opacity': ['case', ['boolean', ['feature-state', 'far'], false], 0, 1] }
							},
							// Tap areas go under the land: a tap on a neighbour's land picks the neighbour.
							{ id: 'dot-tap', type: 'circle', source: 'dots', paint: tap },
							{ id: 'shown-tap', type: 'circle', source: 'shown', paint: tap },
							...base.under,
							...detail.under,
							...FEATURES.map((f) => f.layer),
							...base.over,
							...detail.over,
							// A small country is a town mark: a ring with an ink dot. A group of small countries is three small rings. The group
							// mark lies flat on the globe, as the marks (markOf), so it does not float over the globe on a quick turn.
							{ id: 'dot', type: 'circle', source: 'dots', filter: ['!', isGroup], paint: town },
							{ id: 'dot-pip', type: 'circle', source: 'dots', filter: ['!', isGroup], paint: pip },
							{
								id: 'dot-group',
								type: 'symbol',
								source: 'dots',
								filter: isGroup,
								layout: { 'icon-image': 'dot-group', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }
							},
							{ id: 'shown', type: 'circle', source: 'shown', paint: town },
							{
								id: 'dot-hatch',
								type: 'symbol',
								source: 'shown',
								filter: missedFilter(),
								layout: { 'icon-image': 'dot-hatch', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
								paint: { 'icon-opacity': 0 }
							},
							{ id: 'shown-pip', type: 'circle', source: 'shown', paint: pip }
						]
					}
				});
				globe.touchZoomRotate.disableRotation();
				// The zoom is ZOOM_SLOW times as slow (owner request, 2026-11-29): a wheel notch zooms less. A pinch stays with the
				// fingers. (The map has no double-tap zoom: a tap picks a country.)
				globe.scrollZoom.setWheelZoomRate(WHEEL_RATE / ZOOM_SLOW);
				globe.scrollZoom.setZoomRate(TRACKPAD_RATE / ZOOM_SLOW);
				// The canvas takes no focus: the page buttons and the search box do the work of a keyboard.
				globe.getCanvas().tabIndex = -1;
				globe.setMissingStyleImageResolver((id) => {
					const image = drawImage(id);
					if (image && !globe.hasImage(id)) globe.addImage(id, image, { pixelRatio: 2 });
				});
				globe.on('move', () => {
					// Only a write: a move in an effect (setPadding, jumpTo) must not make the effect depend on `moved`.
					moved = ++moves;
					showFeatures(globe);
					hideFar(globe);
					zoomMoved(globe);
				});
				// A river level starts to draw when MapLibre has made the tiles of its new files (showRivers).
				globe.on('sourcedata', (event: { sourceId?: string; isSourceLoaded?: boolean }) => {
					if (event.sourceId?.startsWith('rivers') && event.isSourceLoaded) showFeatures(globe);
				});
				globe.on('movestart', (event: { originalEvent?: Event }) => {
					// A finger, the mouse or the wheel stops a button zoom and a move of the code.
					if (event.originalEvent) takeOver();
				});
				globe.on('moveend', () => {
					// While the WebGL context is lost, there is no style.
					if (!globe.style) return;
					if (globe.getZoom() >= DETAIL_ZOOM - 1) {
						loadDetail(globe, base.under.concat(base.over));
						// When the 10m lakes are ready, they fade in over the others from DETAIL_ZOOM (lakeLevel). The 50m lakes have no
						// zoom limit: each stays until its 10m lake has drawn over it, so no lake goes while the 10m tiles load or fade
						// in, also on a fast zoom in (owner bugs, 2026-11-29 and 2026-11-30).
						loadOnce(globe, 'features10', () => showFeatures(globe));
					}
					if (globe.getZoom() >= featureBase + FEATURE_LOAD) {
						loadOnce(globe, 'features');
						// The 4× level of the rivers loads with the features, as the Natural Earth rivers did (item K, R1).
						loadRivers(globe, 4, ['']);
					}
					// The river tiles load at the end of a move, as the late files do, so a failed tile tries again only once a move.
					loadRiverTiles(globe);
				});

				const hitAt = (event: MapMouseEvent) => {
					if (!globe.style) return { shape: undefined };
					// The land outside the lens does not show: a tap there picks nothing. A drag there still turns the globe.
					const centre = globe.project(globe.getCenter());
					if (Math.hypot(event.point.x - centre.x, event.point.y - centre.y) > lensRadius(globe)) return { shape: undefined };
					// Only the land of the level that shows: the other level has its layers near DETAIL_ZOOM too, with opacity 0.
					const detailed = globe.getZoom() >= DETAIL_ZOOM;
					const land = [...(detailed && detailState === 'done' ? [] : ['land-land']), ...(detailed ? ['detail-land'] : [])];
					const layers = ['dot', 'shown', 'dot-group', ...land, 'dot-tap', 'shown-tap'].filter((id) => globe.getLayer(id));
					const hit = globe.queryRenderedFeatures(event.point, { layers })[0];
					return hit?.properties.cluster ? { group: hit } : { shape: hit?.properties as MapShape | undefined };
				};
				globe.on('click', (event: MapMouseEvent) => {
					const { group, shape } = hitAt(event);
					if (group) {
						// A tap on a group zooms in until its countries are apart: at least as far as the zoom button does.
						const center = (group.geometry as Point).coordinates as [number, number];
						(globe.getSource('dots') as GeoJSONSource)
							.getClusterExpansionZoom(group.properties.cluster_id)
							.then((zoom) => {
								// The player can leave the page before the answer comes.
								if (!gone) stepTo(Math.min(MAX_ZOOM, Math.max(zoom, (goal ?? globe.getZoom()) + Math.log2(ZOOM_FACTOR))), center);
							});
						return;
					}
					if (!shape) return;
					label = shapeLabel(shape);
					if (shape.code && onpick) onpick(shape.code);
				});
				globe.on('mousemove', (event: MapMouseEvent) => {
					const { group, shape } = hitAt(event);
					if (shape) label = shapeLabel(shape);
					globe.getCanvas().style.cursor = group || shape?.code ? 'pointer' : shape ? 'default' : '';
				});
				// After a lost WebGL context, MapLibre loads the style again without custom layers: the outline comes back here, and the
				// gates and the drawing of the marks start again.
				globe.on('style.load', () => {
					if (!globe.getLayer('edge')) globe.addLayer(edgeLayer(globe));
					showSymbols(globe);
					showFeatures(globe);
					drawMarks(globe);
					// The new style has no feature states: the colours and the faint hatch of the picks come again.
					far = [];
					hideFar(globe);
					if (ready) {
						for (const [code, color] of colours) paint(code, color);
						for (const [code, on] of chars) setChar(code, on);
					}
				});
				globe.on('load', () => {
					ready = true;
					shownAt = elapsed();
					for (const [code, color] of colours) paint(code, color);
					for (const [code, on] of chars) setChar(code, on);
					// The tiles and the patterns of the sweep are made now, so the first pick does not wait for them.
					passTiles = PASSES.map((_, i) => charTile([i]));
					const g = charCanvas?.getContext('2d');
					if (g) makePatterns(g);
					frame ||= requestAnimationFrame(tick);
					showFeatures(globe);
					hideFar(globe);
					if (answers) reveal(globe);
				});
				map = globe;
			})
			.catch((error: unknown) => {
				console.error(error);
				failed = true;
			});
		return () => {
			gone = true;
			timers.forEach(clearTimeout);
			clearTimeout(steerTimer);
			cancelAnimationFrame(frame);
			cancelAnimationFrame(drawFrame);
			cancelAnimationFrame(charFrame);
			stopSteps();
			map?.remove();
		};
	});

	/** The countries of world.json, for the dots of the small countries. */
	let geometries: World['objects']['land']['geometries'] = [];
	/** The dots of the small countries: in groups, or (`isShown`) on the reveal the picks and the answers, so their rings and the hatch show. */
	function dotsOf(isShown: boolean): FeatureCollection {
		const apart = new Set(answers ? [...answers, ...picked] : []);
		return {
			type: 'FeatureCollection',
			features: geometries.flatMap(({ properties: { dot, ...properties } }) =>
				dot && apart.has(properties.code ?? '') === isShown ? [{ type: 'Feature', properties, geometry: { type: 'Point', coordinates: dot } }] : []
			)
		};
	}

	/** Puts the dots of the small countries in groups or apart, as the answers and the picks are now (dotsOf). */
	function showDots(globe: GlobeMap) {
		(globe.getSource('dots') as GeoJSONSource).setData(dotsOf(false));
		(globe.getSource('shown') as GeoJSONSource).setData(dotsOf(true));
	}

	/** The missed answers, for the filter of the hatch layers. */
	const missedFilter = (): ExpressionSpecification => ['in', ['get', 'code'], ['literal', missed]];
	/** The hatch layers of the missed answers and their opacity properties. */
	const HATCH = [
		['land-hatch', 'fill-opacity'],
		['land-hatch-edge', 'line-opacity'],
		['detail-hatch', 'fill-opacity'],
		['detail-hatch-edge', 'line-opacity'],
		['dot-hatch', 'icon-opacity']
	] as const;
	/** Shows or hides the hatch on the missed answers in `ms`. */
	function showHatch(globe: GlobeMap, on: boolean, ms: number) {
		for (const [id, key] of HATCH) {
			globe.setPaintProperty(id, `${key}-transition`, { duration: prefersReducedMotion.current ? 0 : ms, delay: 0 });
			const source = id.split('-')[0];
			globe.setPaintProperty(id, key, !on ? 0 : source === 'dot' ? 1 : levelOpacity(source, 1));
		}
	}

	/** Lock in: the answers come. The reveal starts from the view of the player. */
	function startReveal() {
		revealFrom = elapsed();
		// The faint hatch and the sweeps of the picks go: the reveal has its own colours.
		for (const code of [...chars.keys()]) setChar(code, 0);
		sweeps.clear();
		charFrame ||= requestAnimationFrame(drawCharcoal);
		const globe = map;
		// Before the map is ready, its load starts the reveal.
		if (!globe || !ready) return;
		shownAt = revealFrom;
		// The globe waits for the first turn of the reveal: the change of the free part (the new panel) goes into that turn. With
		// reduced motion, the turn is a jump: the change of the free part comes in the same jump. If no turn comes, it ends later.
		const wait = {};
		steer = wait;
		at(revealFrom + revealAt(0), () => steer === wait && endSteer());
		reveal(globe);
	}

	/**
	 * Next question: the answers go. The picks, the seals and the hatch of the reveal fade out, then the globe moves back to the
	 * start view. With reduced motion, the globe fades out, changes and fades in again.
	 */
	function endReveal() {
		timers.forEach(clearTimeout);
		timers.length = 0;
		waxed = new Set();
		label = '';
		const still = prefersReducedMotion.current;
		const codes = new Set([...colours.keys(), ...fades.map((f) => f.code)]);
		const clear = () => {
			for (const code of codes) wash(code, elapsed(), FADE_MS);
			if (map && ready) showHatch(map, false, FADE_MS);
		};
		const [globe, box] = [map, container];
		if (!globe || !ready || !box) {
			clear();
			return;
		}
		clearing = true;
		// The globe waits until the picks have faded: the change of the free part (the new panel) goes into the move back.
		const wait = {};
		steer = wait;
		const home: Target = () => ({ center: START, zoom: leastZoom(globe, START[1]) });
		// The opacity animations of the page (Web Animations): the CSS of the page stops CSS animations with reduced motion.
		if (still) box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: CROSS_MS, fill: 'forwards' });
		else clear();
		at(elapsed() + (still ? CROSS_MS + 20 : FADE_MS), () => {
			clearing = false;
			if (still) clear();
			showDots(globe);
			// The player can take the globe in the meantime (takeOver): then it stays with the player.
			if (steer === wait && still) {
				endSteer();
				globe.jumpTo(home());
			} else if (steer === wait) {
				quietUntil = performance.now() + HOME_MS + 100;
				steerTo(home, HOME_MS);
			}
			if (!still) return;
			const shown = box.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CROSS_MS });
			for (const fade of box.getAnimations()) if (fade !== shown) fade.cancel();
		});
	}

	/** The reveal: the globe turns to each pick in turn, and its colour changes when its seal stamps. Then the missed answers show. */
	function reveal(globe: GlobeMap) {
		// The picks and the answers leave the groups of dots, and the hatch layers get the missed answers.
		showDots(globe);
		for (const [id] of HATCH) globe.setFilter(id, missedFilter());
		// With reduced motion, the colours and the hatch show at once, as the seals do (no CSS animations). The globe still jumps to each pick.
		const still = prefersReducedMotion.current;
		picked.forEach((code, step) => {
			at(revealFrom + revealAt(step) - TURN_MS, () => turnTo(pinPlaces.get(code) ?? null, REVEAL_ZOOM));
			// When its seal stamps, a right pick turns from ochre to sap green, a wrong pick to rose madder. It is ochre until then,
			// also when the map was not ready for the fade of the pick.
			if (!still) paint(code, LAND.pick);
			wash(code, revealFrom + (still ? 0 : revealAt(step)), VERIFY_MS);
		});
		const n = picked.length;
		const places = missed.flatMap((code) => {
			const place = pinPlaces.get(code);
			return place ? [place] : [];
		});
		// The missed answers: as near as REVEAL_ZOOM when they all fit, else back to the whole globe.
		const centre = middle(places);
		at(revealFrom + revealAt(n) - TURN_MS, () => {
			const { lng, lat } = globe.getCenter();
			if (centre) turnTo(centre, fitFactor(places, centre, REVEAL_ZOOM, fit?.size ?? 1, cameraDistance(globe)));
			else if (places.length) turnTo([lng, lat], 1);
		});
		// The hatch fades in.
		at(revealFrom + (still ? 0 : revealAt(n)), () => showHatch(globe, true, HATCH_MS));
	}

	/**
	 * A map feature layer that shows when the globe is `z` times as large as at the start (owner rules).
	 * A finer level of marks also has the `spacing` of its marks in degrees and the least `gap` between them in pixels.
	 * A step of marks shows `delay` MapLibre zoom levels after the start of its level.
	 */
	type Feature = {
		z: number;
		/** The layer goes away again when the globe is this many times as large as at the start zoom. */
		until?: number;
		spacing?: number;
		gap?: number;
		delay?: number;
		/** The opacity of a layer of marks when it shows. */
		opacity?: number;
		layer: FillLayerSpecification | LineLayerSpecification | SymbolLayerSpecification;
	};

	/**
	 * The lakes of one source. A lake has a light blue wash (item M), a ripple line inside its edge and an ink edge (owner pick,
	 * 2026-11-29). MapLibre turns each outer ring the same way, so a positive offset puts the ripple line inside the lake.
	 * The opacities change in each frame of a fade (drawMarks), so they have no transition of their own.
	 * The ripple line of a lake waits until the lake is wide enough on the screen (r, features.js): before that, it crosses the edge.
	 * Each value of r has its own layer, because a change of a paint value that uses the data makes MapLibre load the source again.
	 */
	function waterOf(source: 'features' | 'features10', minzoom = 0): Feature[] {
		const id = (name: string) => (source === 'features' ? name : `${name}-10m`);
		const lakes = [2, 3].map((z): Feature => ({ z, layer: { id: id(`lake-${z}`), type: 'fill', source, minzoom, filter: kindOf('lake', z), paint: { 'fill-color': lakeBlue, 'fill-opacity': 0, 'fill-opacity-transition': { duration: 0 } } } }));
		const ripples = RIPPLE_FACTORS.map((r): Feature => ({
			z: r,
			layer: { id: id(`lake-ripple-${r}`), type: 'line', source, minzoom, filter: ['all', ['==', ['get', 'k'], 'lake'], ['==', ['get', 'r'], r]], layout: { 'line-join': 'round' }, paint: { 'line-color': mix(lakeBlue, ink, 0.35), 'line-width': 0.6, 'line-offset': 2.8, 'line-opacity': 0, 'line-opacity-transition': { duration: 0 } } }
		}));
		const edges = [2, 3].map((z): Feature => ({ z, layer: { id: id(`lake-edge-${z}`), type: 'line', source, minzoom, filter: kindOf('lake', z), paint: { 'line-color': ink, 'line-width': 0.8, 'line-opacity': 0, 'line-opacity-transition': { duration: 0 } } } }));
		return [...lakes, ...ripples, ...edges];
	}
	/** The lakes of map/features.json. The 10m lakes replace them from DETAIL_ZOOM, when they are loaded. */
	const WATER = waterOf('features');
	/**
	 * The rivers (item K, owner pick R1): HydroRIVERS in three levels, from 4×, 16× and 64× of the start zoom. A level holds the
	 * rivers of the coarser levels too, with finer lines, so it replaces them (showRivers).
	 */
	const RIVER_LEVELS = [4, 16, 64] as const;
	/**
	 * The layers of the rivers: for each level, one layer of all its lines (river-z, at rest) and RIVER_BANDS layers, one for each
	 * band of the lines (bandsOf), so a level draws from the sources of its rivers to their ends (item M, riverOpacity). The width
	 * of a line comes from the file (w), and a wide river goes over a small one (line-sort-key). showFeatures does not gate
	 * them: showRivers does.
	 */
	const RIVERS = RIVER_LEVELS.flatMap((z): Feature[] =>
		[undefined, ...Array.from({ length: RIVER_BANDS }, (_, b) => b)].map((b) => ({
			z,
			layer: {
				id: b === undefined ? `river-${z}` : `river-${z}-${b}`,
				type: 'line',
				source: `rivers${z}`,
				...(b === undefined ? {} : { filter: ['==', ['get', 'b'], b] }),
				layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['get', 'w'] },
				paint: { 'line-color': riverBlue, 'line-width': ['get', 'w'], 'line-opacity': 0, 'line-opacity-transition': { duration: 0 } }
			}
		}))
	);

	/**
	 * The minzoom of the layers of a fine level of marks (features-fine.json): the floor of its screen gate (showFeatures) at 60°
	 * latitude, where 1° is half as long as at the equator. Below it, MapLibre does not cut the many fine marks into its large
	 * tiles: at 4× on a phone (CPU 4× slower) that gave frames of 300 to 500 ms. Above 60°, a fine level shows up to half a zoom
	 * level later.
	 */
	const fineMinzoom = (spacing: number, gap: number) => Math.floor(Math.log2((gap * 360 * 0.5) / (512 * MARK_MIN * spacing)));

	/** The map features, as symbols with no names. */
	const FEATURES: Feature[] = [
		// The highest and biggest ranges have faint, small mountain marks at the start zoom (owner request, 2026-11-29: the start
		// view had no marks). They go when the mountain marks of features.json start to show.
		{ z: 0.5, until: 2, opacity: 0.55, layer: markOf('peak-start', 'peak', ['==', ['get', 'k'], 'peak'], 0.75, 'start') },
		// The mountain ranges, the forests and the deserts are groups of marks. Each level adds marks between the marks before it
		// (marks.js). A level shows in MARK_STEPS steps over one zoom level, so the density changes smoothly.
		// Each forest has a tree kind t (pine, broadleaf or jungle): the name of its image.
		...(['peak', 'forest', 'dune'] as const).flatMap((kind) =>
			MARK_SPACING[kind].flatMap((spacing, level) =>
				Array.from({ length: MARK_STEPS }, (_, step): Feature => ({
					z: kind === 'peak' ? 2 : 3,
					spacing: level ? spacing : undefined,
					gap: MARK_GAP_PX[kind],
					delay: step / MARK_STEPS,
					layer: {
						...markOf(`${kind}-${level}-${step}`, kind === 'forest' ? ['get', 't'] : kind, [
							'all',
							['==', ['get', 'k'], kind],
							['==', ['get', 'l'], level],
							['==', ['get', 'b'], step]
						], MARK_SIZES[step], level < MARK_FILE_FROM ? 'features' : 'featuresFine'),
						...(level >= MARK_FILE_FROM ? { minzoom: fineMinzoom(spacing, MARK_GAP_PX[kind]) } : {})
					}
				}))
			)
		),
		// The rivers and lakes come after the marks, so no mark covers a lake (owner, 2026-11-30: "the lakes appear and
		// dissapear at different zoom levels"; under the marks of the forests, the lakes of Finland went at ×3.6 and came back at ×9).
		// The city marks stay above them. The rivers go under the lakes: HydroRIVERS has lines through the lakes (item K, R1).
		...RIVERS,
		...WATER,
		...waterOf('features10', DETAIL_ZOOM - 1),
		{ z: 4, layer: markOf('city', 'city', ['==', ['get', 'k'], 'city']) }
	];
	function kindOf(kind: string, z: number): ExpressionSpecification {
		return ['all', ['==', ['get', 'k'], kind], ['==', ['get', 'z'], z]];
	}
	/**
	 * A layer of marks with the image of MARK_ART `art`. Each layer has its own images (`art:id`), because they show how much
	 * of the layer is drawn (drawMarks). The marks show at `size` times the size of their image.
	 * The marks lie flat on the globe, so the globe cuts them at its edge in each frame (owner bug, 2026-11-29: "floating
	 * symbols when rotating the globe"). Upright marks went behind the globe only when MapLibre placed the marks again, up to
	 * 300 ms later, and then faded out over 300 ms: on a quick turn they floated over the globe. They also stuck out past the
	 * outline at the edge.
	 */
	function markOf(id: string, art: string | ExpressionSpecification, filter: ExpressionSpecification, size = 1, source = 'features'): SymbolLayerSpecification {
		return {
			id,
			type: 'symbol',
			source,
			filter,
			layout: {
				'icon-image': typeof art === 'string' ? `${art}:${id}` : ['concat', art, `:${id}`],
				'icon-size': size,
				'icon-pitch-alignment': 'map',
				'icon-allow-overlap': true,
				'icon-ignore-placement': true
			},
			paint: { 'icon-opacity': 0, 'icon-opacity-transition': { duration: 0 } }
		};
	}
	/** The opacity property of each kind of layer of lines and areas. */
	const OPACITY = { fill: 'fill-opacity', line: 'line-opacity' } as const;
	/** The tree kinds t of features.json: the arts of a layer of forest marks. */
	const TREES = ['pine', 'broadleaf', 'jungle'];
	/**
	 * The map symbols that the player can hide (owner request, 2026-11-29): the marks of the ranges, forests, deserts and cities,
	 * and the art of the sea. The land, the borders, the rivers, the lakes and the dots of the countries stay.
	 */
	const SYMBOLS = [...FEATURES.flatMap(({ layer }) => (layer.type === 'symbol' ? [layer.id] : [])), 'sea-crest', 'sea-rhumb', 'sea-art'];
	/** Shows or hides the map symbols, as `symbols` says. A change loads the tiles of the layer again, so only a real change. */
	function showSymbols(globe: GlobeMap) {
		if (!globe.style) return;
		const want = symbols ? 'visible' : 'none';
		for (const id of SYMBOLS) if (globe.getLayer(id) && (globe.getLayoutProperty(id, 'visibility') ?? 'visible') !== want) globe.setLayoutProperty(id, 'visibility', want);
	}
	$effect(() => {
		if (map && ready) showSymbols(map);
	});
	/** The features file loads 0.3 MapLibre zoom before the first features show, so it is ready when they show. */
	const FEATURE_LOAD = Math.log2(Math.min(...FEATURES.filter((f) => f.layer.source === 'features').map((f) => f.z))) - 0.3;

	/** The zoom (MapLibre) at which the features at "zoom 1" would show. It changes with the latitude of the centre. */
	let featureBase = NaN;
	/** The ids of the feature layers that show now. */
	const shown = new Set<string>();
	/**
	 * Each kind of feature shows when the globe is `z` times as large as at the start zoom.
	 * A finer level of marks also waits until its nearest two marks are `gap` pixels apart on the screen.
	 * This runs at each move with the exact zoom and latitude. A drag changes both (MapLibre keeps the size of the globe), so a
	 * gate from an older latitude made a layer near its gate turn on and off again and again.
	 */
	function showFeatures(globe: GlobeMap) {
		// Before the style loads, there are no layers yet. While the WebGL context is lost, there is no style.
		if (!globe.style || !globe.getLayer(FEATURES[0].layer.id)) return;
		const latitude = globe.getCenter().lat;
		const zoom = globe.getZoom();
		featureBase = leastZoom(globe, latitude);
		// On the globe, 1° is 512 · 2^zoom / (360 · cos(latitude of the centre)) pixels.
		const apart = (spacing: number, gap: number) => Math.log2((gap * 360 * Math.cos((latitude * Math.PI) / 180)) / (512 * MARK_MIN * spacing));
		for (const { z, until = Infinity, spacing, gap, delay = 0, opacity = 1, layer } of FEATURES) {
			if (layer.source.startsWith('rivers')) continue;
			const from = Math.max(featureBase + Math.log2(z), spacing && gap ? apart(spacing, gap) : -Infinity) + delay;
			// The fine marks load 0.3 MapLibre zoom before their first layer shows, as the features file does (FEATURE_LOAD).
			if (layer.source === 'featuresFine' && zoom >= from - 0.3) loadOnce(globe, 'featuresFine');
			// The only areas and lines are the lakes: each shows on its level (lakeLevel).
			const on = zoom >= from && zoom < featureBase + Math.log2(until) && (layer.type === 'symbol' || lakeLevel(layer.id, zoom));
			if (on === shown.has(layer.id)) continue;
			if (layer.type !== 'symbol') {
				// A 50m lake wash comes back at once under its 10m lake, and goes at once when the 10m lake has drawn over it. The
				// edge and the ripple of the two lakes are different lines, so they fade.
				const ten = drawn.get(`${layer.id}-10m`) ?? 0;
				setWater(globe, layer.id, on, layer.type === 'fill' && layer.source === 'features' && (on ? ten > 0 : ten === 1));
				continue;
			}
			if (on) shown.add(layer.id);
			else shown.delete(layer.id);
			if (on) globe.setPaintProperty(layer.id, 'icon-opacity', opacity);
			drawMarks(globe);
		}
		showRivers(globe);
	}

	/**
	 * The 10m lakes show from DETAIL_ZOOM, when they are loaded. A 50m lake shows until its 10m lake (the layer with the same id
	 * and "-10m") has drawn over it, so no lake goes while the 10m lakes fade in (owner bugs, 2026-11-29 and 2026-11-30).
	 */
	function lakeLevel(id: string, zoom: number) {
		const ten = lateState.features10 === 'done' && zoom >= DETAIL_ZOOM;
		return id.endsWith('-10m') ? ten : !(ten && shown.has(`${id}-10m`) && drawn.get(`${id}-10m`) === 1);
	}

	/**
	 * Shows each level of the rivers from its gate (riverGate), when MapLibre has made the tiles of its files of the view, so it
	 * draws from the sources of its rivers (item M). A coarser level stays under the finer levels until they have drawn
	 * (riverSteps).
	 *
	 * shortcut: the tiles that load while a level shows (on a pan) show at once, and a line across a tile edge is two lines,
	 * each drawn from its own upstream end; draw each new tile alone if the owner sees a pop.
	 */
	function showRivers(globe: GlobeMap) {
		const zoom = globe.getZoom();
		const steps = riverSteps(
			RIVER_LEVELS.map((z) => {
				const [key, ready] = [`river-${z}`, riversReady(globe, z)];
				const loaded = (z in RIVER_TILES ? ready : !!riverFiles.get(z)?.size) && globe.isSourceLoaded(`rivers${z}`);
				return { open: zoom >= riverGate(z), shown: shown.has(key), drawn: drawn.get(key) ?? 0, ready, loaded };
			})
		);
		steps.forEach(({ on, instant }, i) => {
			const key = `river-${RIVER_LEVELS[i]}`;
			if (on !== shown.has(key)) setWater(globe, key, on, instant);
		});
	}

	/** The river levels (river-z) and the lake layers: each draws in and out in DRAW_MS (drawMarks). */
	const WATER_KEYS = [...RIVER_LEVELS.map((z) => `river-${z}`), ...FEATURES.flatMap(({ layer }) => (layer.type === 'symbol' || layer.source.startsWith('rivers') ? [] : [layer.id]))];
	/** The mode of each river level that draws or erases now (drawMode). */
	const modes = new Map<string, DrawMode>();

	/** Turns a river level or a lake layer on or off: at once (`instant`, or with reduced motion), or else in DRAW_MS (drawMarks). */
	function setWater(globe: GlobeMap, key: string, on: boolean, instant: boolean) {
		if (on) shown.add(key);
		else shown.delete(key);
		if (instant || prefersReducedMotion.current) {
			drawn.set(key, on ? 1 : 0);
			paintWater(globe, key, on ? 1 : 0);
		}
		drawMarks(globe);
	}

	/**
	 * Shows `progress` of a river level (one layer at rest, or its bands from the sources: riverOpacity) or of a lake layer: the
	 * edge and the ripple first, then the wash (inkOf), as the pen draws the marks.
	 */
	function paintWater(globe: GlobeMap, key: string, progress: number) {
		if (key.startsWith('river-')) {
			const { level, bands } = riverOpacity(progress, modes.get(key) ?? 'draw');
			globe.setPaintProperty(key, 'line-opacity', level);
			bands.forEach((opacity, b) => globe.setPaintProperty(`${key}-${b}`, 'line-opacity', opacity));
			return;
		}
		const { line, fill } = inkOf(progress);
		if (globe.getLayer(key)?.type === 'fill') globe.setPaintProperty(key, 'fill-opacity', fill);
		else globe.setPaintProperty(key, 'line-opacity', line);
	}

	/** The size of the view in degrees of latitude: half its diagonal, at the scale of the centre (viewOf), `margin` times. */
	function viewDegrees(globe: GlobeMap, margin: number) {
		const canvas = globe.getCanvas();
		return (margin * Math.hypot(canvas.width, canvas.height) * 90) / globe.getPixelRatio() / Math.PI / viewOf(globe).radius;
	}
	/** The tiles of each tiled level of the rivers that have rivers (river-tiles.json). */
	const RIVER_TILE_SETS = { 16: new Set(RIVER_TILE_KEYS[16]), 64: new Set(RIVER_TILE_KEYS[64]) };
	/** The river tiles of level z that have rivers near the view. */
	function riverTiles(globe: GlobeMap, z: keyof typeof RIVER_TILES, margin: number) {
		const { lng, lat } = globe.getCenter();
		return tilesAround([lng, lat], viewDegrees(globe, margin), RIVER_TILES[z]).filter((key) => RIVER_TILE_SETS[z].has(key));
	}
	/** True when level z of the rivers has all its tiles of the view, or has no tiles. */
	function riversReady(globe: GlobeMap, z: number) {
		if (!(z in RIVER_TILES)) return true;
		const files = riverFiles.get(z);
		return riverTiles(globe, z as keyof typeof RIVER_TILES, 1).every((key) => files?.has(key));
	}
	/**
	 * The MapLibre zoom from which the river level z shows: z times the start zoom, but at the latest half a zoom level before
	 * MAX_ZOOM. A large screen starts at a larger zoom, so on a desktop the deepest zoom is only approximately 40× to 56× of the
	 * start zoom, and the 64× level showed nowhere.
	 */
	function riverGate(z: number) {
		return Math.min(featureBase + Math.log2(z), MAX_ZOOM - 0.5);
	}
	/** Loads the river tiles near the view (half a view more on each side) from 0.3 MapLibre zoom before their level shows. */
	function loadRiverTiles(globe: GlobeMap) {
		for (const z of [16, 64] as const) if (globe.getZoom() >= riverGate(z) - 0.3) loadRivers(globe, z, riverTiles(globe, z, 2));
	}

	/** The river files of each level that loaded, by tile key ('' for the one file of the 4× level), and the files that load now. */
	const riverFiles = new Map<number, Map<string, FeatureCollection['features']>>([4, 16, 64].map((z) => [z, new Map()]));
	const riverWanted = new Map<number, Set<string>>();
	const riverLoading = new Set<string>();
	/**
	 * Loads the river files `keys` of level z, unpacks them (readRivers) and gives the source of the level the files near the view.
	 * The files of the tiles that are not near the view go, so the memory does not grow while the player looks round the world.
	 * HydroRIVERS licence, clause 2.1.3: the files are packed, not GeoJSON, and no page links to them.
	 */
	function loadRivers(globe: GlobeMap, z: number, keys: string[]) {
		const files = riverFiles.get(z);
		if (!files) return;
		riverWanted.set(z, new Set(keys));
		for (const key of keys) {
			const path = key ? `map/rivers-${z}/${key}.bin` : `map/rivers-${z}.bin`;
			if (files.has(key) || riverLoading.has(path)) continue;
			riverLoading.add(path);
			fetch(asset(path as Parameters<typeof asset>[0]))
				.then((response) => {
					if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
					return response.arrayBuffer();
				})
				.then(readRivers)
				.then(({ features }) => {
					const wanted = riverWanted.get(z);
					if (!globe.style || !wanted?.has(key)) return;
					// shortcut: the band cut runs on the main thread (in node approximately 20 to 50 ms for the 4× file, 4 to 9 ms for a
					// 16× tile); move it into the river packer (scripts/map) if a phone shows a hitch when a river file loads.
					files.set(key, bandsOf(features, RIVER_BANDS));
					for (const old of files.keys()) if (!wanted.has(old)) files.delete(old);
					void globe.getSource<GeoJSONSource>(`rivers${z}`)?.setData({ type: 'FeatureCollection', features: [...files.values()].flat() });
					showFeatures(globe);
				})
				// The next move tries again.
				.catch((error: unknown) => console.error(error))
				.finally(() => riverLoading.delete(path));
		}
	}

	/** The steps of a drawing. Each art has one image for each step (markImage). */
	const DRAW_STEPS = 16;
	/** How much of each layer of marks is drawn, from 0 to 1. */
	const drawn = new Map<string, number>();
	let drawFrame = 0;
	/**
	 * Draws each layer of marks, each river level and each lake layer in or out, until it is as shown says. A frame gives the map
	 * the images of the next step of the marks (markImage) and the opacities of the water (paintWater).
	 */
	function drawMarks(globe: GlobeMap) {
		let last = performance.now();
		let lastZoom = globe.getZoom();
		const step = () => {
			// No frame is waiting now. So when a step stops early (an error, or no style while the WebGL context is lost), the next
			// drawMarks starts the drawing again (style.load does that after a lost context).
			drawFrame = 0;
			if (!globe.style) return;
			const [now, zoom] = [performance.now(), globe.getZoom()];
			const [ms, zoomOut] = [now - last, lastZoom - zoom];
			[last, lastZoom] = [now, zoom];
			let moving = false;
			for (const { layer } of FEATURES) {
				if (layer.type !== 'symbol') continue;
				const before = drawn.get(layer.id) ?? 0;
				const target = shown.has(layer.id) ? 1 : 0;
				if (before === target) continue;
				const progress = drawStep(before, target, prefersReducedMotion.current ? 1 : drawAmount(target, ms, zoomOut));
				drawn.set(layer.id, progress);
				moving ||= progress !== target;
				if (Math.round(progress * DRAW_STEPS) !== Math.round(before * DRAW_STEPS))
					for (const art of layer.id.startsWith('forest') ? TREES : [layer.id.split('-')[0]]) {
						const image = `${art}:${layer.id}`;
						if (globe.hasImage(image)) globe.updateImage(image, markImage(art, progress));
					}
				// MapLibre does not draw a layer with no opacity.
				if (!progress) globe.setPaintProperty(layer.id, 'icon-opacity', 0);
			}
			let rested = false;
			for (const key of WATER_KEYS) {
				const before = drawn.get(key) ?? 0;
				const target = shown.has(key) ? 1 : 0;
				if (before === target) continue;
				modes.set(key, drawMode(before, target, modes.get(key) ?? 'draw'));
				// The rivers erase faster on a zoom out, as the marks do. The lakes fade by time only, so they never pop (item M).
				const amount = drawAmount(target, Math.min(ms, WATER_FRAME_MS), key.startsWith('river-') ? zoomOut : 0);
				const progress = drawStep(before, target, prefersReducedMotion.current ? 1 : amount);
				drawn.set(key, progress);
				paintWater(globe, key, progress);
				if (progress === target) rested = true;
				else moving = true;
			}
			globe.triggerRepaint();
			drawFrame = moving ? requestAnimationFrame(step) : 0;
			// A level that has drawn lets the coarser level under it go (showRivers, lakeLevel).
			if (rested) showFeatures(globe);
		};
		drawFrame ||= requestAnimationFrame(step);
	}

	/** The rhumb lines of the roses and the pieces of SEA_ART. Each piece has an id, so it can hide near the edge of the globe (hideFar). */
	const SEA_FEATURES: FeatureCollection = {
		type: 'FeatureCollection',
		features: [
			{ type: 'Feature', properties: { k: 'rhumb' }, geometry: { type: 'MultiLineString', coordinates: rhumbLines(SEA_ART.filter((s) => s.art === 'rose').map((s) => s.point)) } },
			...SEA_ART.map(({ point, art }, i): FeatureCollection['features'][number] => ({ type: 'Feature', id: i + 1, properties: { k: 'art', a: art }, geometry: { type: 'Point', coordinates: point } }))
		]
	};
	/** For each piece of SEA_ART: true when it hides now. */
	let far: boolean[] = [];
	/** Hides each piece of SEA_ART near the edge of the globe or behind it, so it does not stick out of the globe (as on the chooser page). */
	function hideFar(globe: GlobeMap) {
		if (!globe.style || !globe.getSource('sea-art')) return;
		const view = viewOf(globe);
		SEA_ART.forEach(({ point, edge }, i) => {
			const hide = !isFacing(point as [number, number], view, edge);
			if (far[i] !== hide) globe.setFeatureState({ source: 'sea-art', id: i + 1 }, { far: (far[i] = hide) });
		});
	}

	/** The file of each source that loads late: most players never zoom in that far. */
	const LATE = { features: 'map/features.json', features10: 'map/features-10m.json', featuresFine: 'map/features-fine.json' } as const;
	const lateState: Record<keyof typeof LATE, 'none' | 'loading' | 'done'> = { features: 'none', features10: 'none', featuresFine: 'none' };
	/** Loads the file of a source once, then calls `ready`. After an error, the next zoom tries again. */
	function loadOnce(globe: GlobeMap, id: keyof typeof LATE, ready?: () => void) {
		if (lateState[id] !== 'none') return;
		lateState[id] = 'loading';
		const stop = () => {
			globe.off('sourcedata', done);
			globe.off('error', failed);
		};
		const done = () => {
			if (!globe.isSourceLoaded(id)) return;
			stop();
			lateState[id] = 'done';
			ready?.();
		};
		const failed = (event: { sourceId?: string; error?: unknown }) => {
			if (event.sourceId !== id) return;
			console.error(event.error);
			stop();
			lateState[id] = 'none';
		};
		globe.on('sourcedata', done);
		globe.on('error', failed);
		void globe.getSource<GeoJSONSource>(id)?.setData(asset(LATE[id]));
	}

	let detailState: 'none' | 'loading' | 'done' = 'none';

	/**
	 * The opacity of a layer of land on one source: `on` where its level shows. The detailed source (detail) shows from
	 * DETAIL_ZOOM; the base source (land) shows below it, or everywhere until the detailed source is ready. Each level keeps its
	 * layers one zoom level past the switch, at opacity 0 (MapLibre does not draw them there). So both sources keep their tiles
	 * near the switch, and the land does not vanish while tiles load (owner bug, 2026-11-29). On the globe, a plain drag north or
	 * south changes the zoom, so a drag near DETAIL_ZOOM crosses it again and again. The lakes do not use this: they fade by
	 * time (lakeLevel).
	 */
	function levelOpacity(source: string, on: number): number | ExpressionSpecification {
		if (!on) return on;
		if (source === 'detail') return ['step', ['zoom'], 0, DETAIL_ZOOM, on];
		return detailState === 'done' ? ['step', ['zoom'], on, DETAIL_ZOOM, 0] : on;
	}

	/** When the detailed source is ready, the base `layers` of `source` show only below DETAIL_ZOOM (levelOpacity). */
	function handOver(globe: GlobeMap, layers: { id: string; type: string }[], source: string) {
		for (const { id, type } of layers) {
			const key = OPACITY[type as keyof typeof OPACITY];
			globe.setPaintProperty(id, key, levelOpacity(source, (globe.getPaintProperty(id, key) as number | undefined) ?? 1));
			globe.setLayerZoomRange(id, 0, DETAIL_ZOOM + 1);
		}
	}

	/** Loads the detailed shapes once. When they are ready, they replace the base shapes from DETAIL_ZOOM. */
	function loadDetail(globe: GlobeMap, baseLayers: LayerSpecification[]) {
		if (detailState !== 'none') return;
		detailState = 'loading';
		load<World>('world-10m.json')
			.then((world) => {
				const source = globe.getSource<GeoJSONSource>('detail');
				if (!source) return;
				const done = () => {
					if (!globe.isSourceLoaded('detail')) return;
					globe.off('sourcedata', done);
					detailState = 'done';
					handOver(globe, baseLayers, 'land');
				};
				globe.on('sourcedata', done);
				const features = landFeatures(world);
				outlines.detail = outlinesOf(features);
				void source.setData({ type: 'FeatureCollection', features });
			})
			.catch((error: unknown) => {
				console.error(error);
				detailState = 'none'; // The next zoom tries again.
			});
	}

	/**
	 * The art of each mark, at 2 pixels for each screen pixel: the size of its image and a function that draws it.
	 * The owner can choose new art: change one function.
	 */
	const MARK_ART: Record<string, { size: [number, number]; draw: (g: CanvasRenderingContext2D) => void }> = {
		// Twin peaks (owner pick, 2026-11-29): a tall peak and a small peak behind it on the left. Each has a light left side,
		// a sepia shade on the right side and an ink edge. The small peak is drawn first.
		peak: {
			size: [30, 21],
			draw: (g) => {
				const base = 19.5;
				const peak = (x: number, top: number, half: number) => {
					g.fillStyle = vellum;
					g.beginPath();
					g.moveTo(x - half, base);
					g.lineTo(x, top);
					g.lineTo(x + half, base);
					g.closePath();
					g.fill();
					g.fillStyle = mix(vellum, sepia, 0.55);
					g.beginPath();
					g.moveTo(x, top);
					g.lineTo(x + half, base);
					g.lineTo(x + 0.2 * half, base);
					g.closePath();
					g.fill();
					g.strokeStyle = ink;
					g.lineWidth = 1.5;
					g.lineJoin = 'round';
					g.beginPath();
					g.moveTo(x - half, base);
					g.lineTo(x, top);
					g.lineTo(x + half, base);
					g.stroke();
				};
				peak(9.3, 7.5, 7.6);
				peak(18.3, 1.5, 10);
			}
		},
		// Boreal and mountain forests: a pine tree of two layers on a short trunk.
		pine: {
			size: [16, 22],
			draw: (g) => {
				g.strokeStyle = ink;
				g.lineWidth = 1.4;
				g.lineJoin = 'round';
				g.beginPath();
				g.moveTo(8, 17);
				g.lineTo(8, 21);
				g.stroke();
				g.fillStyle = mix(vellum, sepia, 0.35);
				for (const [half, bottom, top] of [
					[6.8, 17.4, 7],
					[5, 11, 1]
				]) {
					g.beginPath();
					g.moveTo(8 - half, bottom);
					g.lineTo(8, top);
					g.lineTo(8 + half, bottom);
					g.closePath();
					g.fill();
					g.stroke();
				}
			}
		},
		// Temperate forests: three small round trees on short trunks.
		broadleaf: {
			size: [26, 20],
			draw: (g) => {
				g.strokeStyle = ink;
				g.lineWidth = 1.4;
				for (const [x, y, r] of [
					[7, 10, 4.5],
					[19, 10, 4.5],
					[13, 7, 5]
				]) {
					g.beginPath();
					g.moveTo(x, y + r);
					g.lineTo(x, y + r + 3.5);
					g.stroke();
					g.fillStyle = mix(vellum, sepia, 0.35);
					g.beginPath();
					g.arc(x, y, r, 0, 2 * Math.PI);
					g.fill();
					g.stroke();
				}
			}
		},
		// Tropical forests: a palm with a bent trunk and four wide leaves that arch out and hang down.
		jungle: {
			size: [20, 22],
			draw: (g) => {
				const [cx, cy] = [10.5, 9.5];
				g.strokeStyle = ink;
				g.lineJoin = 'round';
				g.lineWidth = 1.6;
				g.beginPath();
				g.moveTo(9.5, 21);
				g.quadraticCurveTo(8, 15.5, cx, cy);
				g.stroke();
				g.lineWidth = 1.2;
				g.fillStyle = mix(vellum, sepia, 0.35);
				// Each leaf goes from the top of the trunk to its tip and arches up by `lift`. The upper leaves are drawn first.
				for (const [tx, ty, lift] of [
					[3, 3.5, 2.5],
					[18, 3.5, 2.5],
					[1, 13, 5],
					[19.5, 13, 5]
				]) {
					const length = Math.hypot(tx - cx, ty - cy);
					const [nx, ny] = [(cy - ty) / length, (tx - cx) / length];
					const [mx, my] = [(cx + tx) / 2, (cy + ty) / 2 - lift];
					g.beginPath();
					g.moveTo(cx, cy);
					g.quadraticCurveTo(mx + 3 * nx, my + 3 * ny, tx, ty);
					g.quadraticCurveTo(mx - 3 * nx, my - 3 * ny, cx, cy);
					g.fill();
					g.stroke();
				}
			}
		},
		// Desert (owner request, 2026-11-29): twin dunes, the same build as the twin peaks. Each dune has a long light windward
		// side, a short steep slip face in sepia and an ink crest line. The small dune is drawn first.
		dune: {
			size: [34, 13],
			draw: (g) => {
				const base = 11.5;
				const dune = (x0: number, cx: number, top: number, x1: number) => {
					const windward = () => {
						g.moveTo(x0, base);
						g.bezierCurveTo(x0 + 0.5 * (cx - x0), base - 0.1 * (base - top), cx - 0.3 * (cx - x0), top, cx, top);
					};
					const slip = () => g.quadraticCurveTo(cx + 0.45 * (x1 - cx), top + 0.2 * (base - top), x1, base);
					// The fill goes a little below the base, so it covers the end of the crest line of the small dune.
					g.fillStyle = vellum;
					g.beginPath();
					windward();
					slip();
					g.lineTo(x1, base + 1.5);
					g.lineTo(x0, base + 1.5);
					g.closePath();
					g.fill();
					g.fillStyle = mix(vellum, sepia, 0.55);
					g.beginPath();
					g.moveTo(cx, top);
					slip();
					g.lineTo(cx + 0.15 * (x1 - cx), base);
					g.quadraticCurveTo(cx, top + 0.6 * (base - top), cx, top);
					g.fill();
					g.strokeStyle = ink;
					g.lineWidth = 1.5;
					g.lineJoin = 'round';
					g.lineCap = 'round';
					g.beginPath();
					windward();
					slip();
					g.stroke();
				};
				dune(1.5, 11, 6.5, 16.5);
				dune(9, 24, 2.5, 32.5);
			}
		},
		// A city: a small ink dot with a vellum edge, smaller than the town mark of a small country.
		city: {
			size: [12, 12],
			draw: (g) => {
				g.fillStyle = ink;
				g.strokeStyle = vellum;
				g.lineWidth = 2;
				g.beginPath();
				g.arc(6, 6, 3.6, 0, 2 * Math.PI);
				g.stroke();
				g.fill();
			}
		}
	};

	/** The images of the marks at each step of a drawing, by `art:step`. They are made once. */
	const markImages = new Map<string, ImageData>();
	/** The image of a mark of MARK_ART when `progress` of it is drawn, at the nearest step. */
	function markImage(art: string, progress: number): ImageData {
		const step = Math.round(progress * DRAW_STEPS);
		const key = `${art}:${step}`;
		if (!markImages.has(key)) markImages.set(key, drawImage(art, step / DRAW_STEPS)!);
		return markImages.get(key)!;
	}

	/**
	 * Draws an image for the map: the hatch pattern, the hatch on a dot, or a mark of MARK_ART (`art:layer id`, as far as its
	 * layer is drawn; or `art` with `progress`). Each is at 2 pixels for each screen pixel.
	 */
	function drawImage(id: string, progress?: number): ImageData | undefined {
		if (id.startsWith('sea-')) return seaImage(id.slice(4));
		if (id === 'charcoal') {
			const tile = charTile(PASSES.map((_, i) => i));
			return tile.getContext('2d')!.getImageData(0, 0, tile.width, tile.height);
		}
		const [art, layer] = id.split(':');
		if (MARK_ART[art] && progress === undefined) return markImage(art, drawn.get(layer) ?? 0);
		const size = id === 'hatch' ? [HATCH_TILE, HATCH_TILE] : id === 'dot-hatch' ? [24, 24] : id === 'dot-group' ? [32, 32] : MARK_ART[art]?.size;
		if (!size) return undefined;
		const canvas = document.createElement('canvas');
		[canvas.width, canvas.height] = size;
		const g = canvas.getContext('2d')!;
		/** Lines from the bottom left to the top right in the colour of a right seal. They join the lines of the next tile. */
		const hatch = (w: number, h: number) => {
			g.strokeStyle = rightSeal;
			g.lineWidth = 2.2;
			g.beginPath();
			for (let k = 0; k <= w + h; k += HATCH_TILE) {
				g.moveTo(k - h - 1, h + 1);
				g.lineTo(k + 1, -1);
			}
			g.stroke();
		};
		if (id === 'hatch') hatch(HATCH_TILE, HATCH_TILE);
		else if (id === 'dot-hatch') {
			g.beginPath();
			g.arc(12, 12, 2 * DOT_PX, 0, 2 * Math.PI);
			g.save();
			g.clip();
			hatch(24, 24);
			g.restore();
			g.strokeStyle = rightSeal;
			g.lineWidth = 2;
			g.stroke();
		} else if (id === 'dot-group') {
			// Three small town rings, the top one last. Each has the radius 3.25 and the centre 3.5 from the middle, in screen pixels.
			for (const a of [210, 330, 90].map((deg) => (deg * Math.PI) / 180)) {
				const [x, y] = [16 + 7 * Math.cos(a), 16 - 7 * Math.sin(a)];
				g.beginPath();
				g.arc(x, y, 6.5, 0, 2 * Math.PI);
				g.fillStyle = vellum;
				g.fill();
				g.strokeStyle = ink;
				g.lineWidth = 2;
				g.stroke();
				g.beginPath();
				g.arc(x, y, 1.6 * PIP_PX, 0, 2 * Math.PI);
				g.fillStyle = ink;
				g.fill();
			}
		} else {
			// Each line shows from its start for the drawn part of a length longer than any line of the mark; then the colour.
			const { line, fill } = inkOf(progress ?? 1);
			const length = size[0] + size[1];
			const [stroke, paint] = [g.stroke.bind(g), g.fill.bind(g)];
			g.stroke = () => {
				if (!line) return;
				if (line < 1) g.setLineDash([line * length, length]);
				stroke();
				g.setLineDash([]);
			};
			g.fill = () => {
				if (!fill) return;
				g.globalAlpha = fill;
				paint();
				g.globalAlpha = 1;
			};
			MARK_ART[art].draw(g);
		}
		return g.getImageData(0, 0, size[0], size[1]);
	}

	/** The image of a piece of sea art (sea.js) at 2 pixels for each screen pixel, with its point in the middle. `-r`: it faces the other way. */
	function seaImage(name: string): ImageData | undefined {
		const art = name.replace(/-r$/, '');
		const box = ART_BOX[art];
		if (!box || !SEA_DRAW[art]) return undefined;
		const canvas = document.createElement('canvas');
		[canvas.width, canvas.height] = [4 * box[0], 4 * box[1]];
		const g = canvas.getContext('2d')!;
		g.translate(2 * box[0], 2 * box[1]);
		g.scale(name === art ? 2 : -2, 2);
		drawSvg(g, SEA_DRAW[art](0, 0));
		return g.getImageData(0, 0, canvas.width, canvas.height);
	}

	/** The zoom limits and the start view follow the free part of the screen. */
	let fitted: { size: number; distance: number } | undefined;
	/** The size of the globe at the start zoom for the zoom limit. While a move of the code waits or runs (steer), the smaller of the two. */
	let leastSize = 1;
	$effect(() => {
		if (!map || !fit || !padding) return;
		const globe = map;
		const { size } = fit;
		const latitude = globe.getCenter().lat;
		const distance = cameraDistance(globe);
		// The zoom of the player as a factor of the old start zoom at this latitude. It stays the same with the new start zoom.
		const factor = fitted ? globe.getZoom() - globeZoom(fitted.size, latitude, fitted.distance) : 0;
		// The globe is never smaller than at the start. MapLibre keeps its size on the screen when the centre moves to another latitude.
		globe.setTransformConstrain((center, zoom) => {
			const next = center.wrap();
			next.lat = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, next.lat));
			return { center: next, zoom: Math.max(globeZoom(leastSize, next.lat, cameraDistance(globe)), Math.min(MAX_ZOOM, zoom)) };
		});
		// The lens now and in the new free part, for a move into it (lensMove). Before `fitted` changes.
		const now = globe.project(globe.getCenter());
		const lensChange = { from: { x: now.x, y: now.y, r: lensRadius(globe) }, to: { x: fit.x, y: fit.y, r: size / 2 } };
		if (fitted && steer) {
			// A move of the code waits or runs: it goes to its end in the new free part, in the time that is left. A second
			// change during a fold (the box gets its height later) moves it again to the new place.
			leastSize = Math.min(leastSize, size);
			lensMove = lensChange;
			const { to, end } = steer;
			if (to && end) globe.easeTo({ ...to(), padding, duration: Math.max(0, end - performance.now()) });
		} else if (fitted && performance.now() - foldAt < FOLD_WAIT_MS && !prefersReducedMotion.current && !globe.isMoving()) {
			// After the picks box opens or closes, the globe moves smoothly into the new free part (owner bug, 2026-11-29: with the
			// box closed, the globe stayed in the small space above the open box, high and to the right).
			// The zoom factor of the player stays the same: no clicks (quietUntil).
			quietUntil = performance.now() + FOLD_MS + 100;
			leastSize = Math.min(size, fitted.size);
			lensMove = lensChange;
			steerTo(() => ({ zoom: globeZoom(fit!.size, globe.getCenter().lat, cameraDistance(globe)) + factor }), FOLD_MS);
		} else {
			leastSize = size;
			lensMove = undefined;
			globe.setPadding(padding);
			if (!fitted) globe.jumpTo({ center: START, zoom: leastZoom(globe, START[1]) });
			else if (!globe.isMoving()) globe.jumpTo({ zoom: globeZoom(size, latitude, distance) + factor });
		}
		fitted = { size, distance };
		showFeatures(globe);
	});

	function stopSteps() {
		clearTimeout(stepper);
		goal = undefined;
	}

	/** Zooms to `zoom` in held steps (stopMotion). With `center`, the globe also turns there. */
	function stepTo(zoom: number, center?: [number, number]) {
		const globe = map;
		if (!globe) return;
		const [from, start] = [globe.getZoom(), globe.getCenter().toArray()];
		// The short way round: across the 180° line when that is nearer.
		const east = center ? ((center[0] - start[0] + 540) % 360) - 180 : 0;
		const parts = prefersReducedMotion.current ? [1] : stopMotion();
		takeOver();
		goal = zoom;
		const step = (i: number) => {
			const t = parts[i];
			globe.jumpTo({
				zoom: from + (zoom - from) * t,
				center: center && [start[0] + east * t, start[1] + (center[1] - start[1]) * t]
			});
			if (i + 1 < parts.length) stepper = setTimeout(step, STEP_MS, i + 1);
			else goal = undefined;
		};
		step(0);
	}

	/** Opens the closed picks box from its bar. The bar goes away, so the focus goes to the fold button. */
	function unfold() {
		folded = false;
		foldAt = performance.now();
		void settled().then(() => foldButton?.focus());
	}

	/** The zoom of the globe in steps of the zoom ring: 0 at the start view. */
	const ringPos = (globe: GlobeMap) => (globe.getZoom() - leastZoom(globe, globe.getCenter().lat)) / STEP_ZOOM;

	/** One frame of a move of the zoom ring. The map goes a little soft and comes sharp again as the step lands (focus, owner pick C). */
	function dialMove({ pos, i, n, home }: DialMove) {
		const globe = map;
		if (!globe) return;
		if (!home) {
			takeOver();
			globe.jumpTo({ zoom: leastZoom(globe, globe.getCenter().lat) + pos * STEP_ZOOM });
		} else if (i === 0) stepTo(leastZoom(globe, START[1]), START);
		const k = n > 1 ? i / (n - 1) : 1;
		globe.getCanvas().style.filter = !prefersReducedMotion.current && k < 1 ? `blur(${[1.6, 1, 0.45][Math.min(2, Math.round(k * 2))]}px)` : '';
	}

	// The edge blur over the paper while the player zoomed (owner picks E, D and C, 2026-11-29) is gone (owner, 2026-11-30:
	// "Remove the blur from the background when zooming"). Only the map goes soft during a step of the ring (dialMove).
	/** Until this time (performance.now), a zoom from the code runs (a turn of the reveal, a fold): it makes no clicks (sync). */
	let quietUntil = 0;

	/** After a move of the globe: the zoom ring shows the zoom, and plays the clicks. */
	function zoomMoved(globe: GlobeMap) {
		// The move can come from an effect (jumpTo): the effect must not depend on the ring.
		untrack(() => {
			dialMax = (MAX_ZOOM - leastZoom(globe, globe.getCenter().lat)) / STEP_ZOOM;
			dial?.sync(ringPos(globe), performance.now() < quietUntil);
		});
	}

	/**
	 * A pin lifts out of the map when the player removes it. Most of the lift comes first, so it starts with the tap. On Next
	 * question, the seals of the reveal fade out (clearing), also with reduced motion: so it sets the opacity on each frame.
	 */
	function lift(pin: Element) {
		if (clearing) return { duration: prefersReducedMotion.current ? CROSS_MS : FADE_MS, tick: (t: number) => pin.setAttribute('opacity', String(t)) };
		const duration = prefersReducedMotion.current ? 0 : 180;
		return { duration, easing: cubicOut, css: (t: number, u: number) => `transform: translateY(${-12 * u}px); opacity: ${t}` };
	}
</script>

<div
	class="stage"
	class:stacked
	bind:clientWidth={boxWidth}
	bind:clientHeight={boxHeight}
	style:--head="{headHeight}px"
	style:--body="{bodyHeight}px"
	style:--between="{Math.max(0, between)}px"
	style:--lens={lens && `circle(${lens.r + 0.5}px at ${lens.x}px ${lens.y}px)`}
	style:--panel="{panelWidth}px"
	style:--zoom="{zoomWidth}px"
>
	{#if stacked}
		<!-- A phone shows only the question in its header (QuestionHead), so the link to the home page is here (owner, 2026-11-30). -->
		<a class="home-control" href={resolve('/')} aria-label="Home">
			<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
				<circle cx="14" cy="14" r="13" />
				<path d="M8.2 14.4 14 8.8l5.8 5.6M10 13.2v6h8v-6" />
			</svg>
		</a>
	{/if}
	<div
		class="panel"
		class:tight
		bind:offsetWidth={panelWidth}
		bind:offsetHeight={panelHeight}
		style:max-height={tight ? `${boxHeight - FOLD_ROOM - 3 * GAP_PX}px` : null}
		style:--below="{Math.max(0, below)}px"
	>
		<div class="cards" bind:offsetHeight={contentHeight}>
			<div class="card plate" bind:offsetHeight={headHeight}>{@render head()}</div>
			<div class="card plate" class:foldable bind:offsetHeight={bodyHeight}>
				{#if foldable}
					<button class="fold" bind:this={foldButton} aria-label="Picks" aria-expanded={!folded}
						onclick={() => {
							folded = !folded;
							foldAt = performance.now();
						}}
					>
						<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
							<circle cx="14" cy="14" r="13" />
							<!-- It points to where the box goes: down to close on a phone, up to close in the column at the top. -->
							<path d={folded === stacked ? 'M9 16l5-5 5 5' : 'M9 12l5 5 5-5'} />
						</svg>
					</button>
				{/if}
				{#if shut && bar}{@render bar(unfold)}{:else}{@render body()}{/if}
			</div>
		</div>
	</div>
	{#if ready}
		<!-- A compass rose with rhumb lines, as on a portolan chart. It stays still, under the map, on the paper. -->
		<svg class="rose" viewBox="-50 -62 100 112" aria-hidden="true">
			{#each RHUMBS as a (a)}
				<line class:main={a % 90 === 0} x1="-4000" x2="4000" transform="rotate({a})" />
			{/each}
			<circle r="46" />
			<circle class="gilt" r="40" />
			<g class="points">
				<polygon points="0,0 19.8,-19.8 6,0" /><polygon class="lit" points="0,0 19.8,-19.8 0,-6" />
				<polygon points="0,0 19.8,19.8 0,6" /><polygon class="lit" points="0,0 19.8,19.8 6,0" />
				<polygon points="0,0 -19.8,19.8 -6,0" /><polygon class="lit" points="0,0 -19.8,19.8 0,6" />
				<polygon points="0,0 -19.8,-19.8 0,-6" /><polygon class="lit" points="0,0 -19.8,-19.8 -6,0" />
				<polygon points="0,0 0,-44 5.66,-5.66" /><polygon class="lit" points="0,0 0,-44 -5.66,-5.66" />
				<polygon points="0,0 44,0 5.66,5.66" /><polygon class="lit" points="0,0 44,0 5.66,-5.66" />
				<polygon points="0,0 0,44 -5.66,5.66" /><polygon class="lit" points="0,0 0,44 5.66,5.66" />
				<polygon points="0,0 -44,0 -5.66,-5.66" /><polygon class="lit" points="0,0 -44,0 -5.66,5.66" />
			</g>
			<circle class="hub" r="2.8" />
			<text y="-50">N</text>
		</svg>
	{/if}
	<div
		class="globe"
		bind:this={container}
		role="img"
		aria-label={answers
			? 'World map with the correct countries'
			: 'World map. Tap a country to pick it, or use the search box.'}
	></div>
	<!-- K1: the sweep of the charcoal hatch on a pick, over the map and under the seals. -->
	<canvas class="charcoal" bind:this={charCanvas} aria-hidden="true"></canvas>
	{#if failed}
		<p class="message status">The map did not load. Use the search box to pick countries.</p>
	{:else if ready}
		<!-- The wax seals of the picks. They follow the globe and hide on its far side. -->
		<svg class="pins" aria-hidden="true">
			<!-- No block between the each and the pin, so the pin can lift out when the player removes it. -->
			{#each pins as pin (pin.code)}
				{@const state = answers ? (answerSet.has(pin.code) ? 'ok' : 'bad') : ''}
				<g transform="translate({pin.x} {pin.y})" visibility={pin.facing ? null : 'hidden'}>
					<g class="pin {state}" style:--at={answers ? `${revealFrom + revealAt(pin.step) - shownAt}ms` : undefined} out:lift>
						<ellipse class="shadow" cx={SEAL_R * 0.12} cy={SEAL_R * 0.22} rx={SEAL_R} ry={SEAL_R * 0.96} />
						<polygon class="wax" points={SEAL} />
						<circle class="ring" r={SEAL_R * 0.72} />
						<polygon class="star" points={STAR} />
						{#if state === 'bad'}<g class="x"><path class="halo" d={CROSS} /><path d={CROSS} /></g>{/if}
					</g>
				</g>
			{/each}
		</svg>
		<div class="vignette"></div>
		<!-- Before the ring, so the Tab order follows the screen: the buttons are at the top right. -->
		<div class="zoom" bind:offsetWidth={zoomWidth} bind:offsetHeight={zoomHeight}>
			<SymbolsToggle bind:on={symbols} />
			<SoundToggle />
		</div>
		{#if lens}
			<!-- The zoom ring round the lens (owner picks M and R1, 2026-11-30). It follows the lens when the free part changes. -->
			<LensRing bind:this={dial} x={lens.x} y={lens.y} r={ringOf(lens.r)} max={dialMax} onmove={dialMove} />
		{/if}
	{:else}
		<p class="muted status">Wait for the map.</p>
	{/if}
	<p class="label" aria-live="polite">{label}</p>
</div>

<style>
	/* The map fills the window. The question and the controls are on top of it.
	   Around the globe, the paper of the page shows. The vignette and the paper grain are above the map. */
	.stage {
		position: fixed;
		inset: 0;
		z-index: 1;
		overflow: hidden;
	}

	/* The globe fills the stage. */
	.globe {
		position: absolute;
		inset: 0;
	}

	/* The screen edges get darker, as on old paper. */
	.vignette {
		position: absolute;
		inset: 0;
		background: radial-gradient(ellipse at 50% 48%, transparent 55%, rgb(90 60 28 / 0.3));
		pointer-events: none;
	}

	/* Under the map, so it never covers land. Top left. */
	.rose {
		position: absolute;
		top: 24px;
		left: 24px;
		width: 88px;
		height: 99px;
		overflow: visible;
		pointer-events: none;
	}

	.rose line {
		stroke: var(--sepia);
		stroke-width: 0.7px;
		stroke-opacity: 0.3;
		vector-effect: non-scaling-stroke;
	}

	.rose line.main {
		stroke-opacity: 0.45;
	}

	.rose circle {
		fill: none;
		stroke: var(--ink);
		stroke-width: 0.9;
	}

	.rose .gilt {
		stroke: var(--gilt);
		stroke-width: 0.8;
	}

	.rose .points {
		fill: var(--ink);
		stroke: var(--ink);
		stroke-width: 0.8;
		stroke-linejoin: round;
	}

	.rose .lit {
		fill: var(--vellum);
	}

	.rose .hub {
		fill: var(--gilt);
		stroke-width: 0.6;
	}

	.rose text {
		fill: var(--ink);
		font: 13px var(--font-display);
		text-anchor: middle;
	}

	/* The question, the picks and the result are in a column at the top right. */
	.panel {
		position: absolute;
		top: 8px;
		right: 8px;
		z-index: 1;
		width: min(20rem, 100% - 16px);
		/* A pinch here must not zoom the page. A finger can still scroll the lists inside. */
		touch-action: pan-x pan-y;
	}

	/* The column scrolls, so every control stays reachable. */
	.panel.tight {
		overflow-y: auto;
	}

	.cards {
		display: grid;
		gap: 0.5rem;
	}

	.card {
		position: relative;
		display: grid;
		gap: 0.5rem;
		padding: 0.6rem 0.9rem 0.7rem;
	}

	/* Own layers: a new map frame does not paint the cards, the buttons and the name again. */
	.card,
	.zoom,
	.label {
		will-change: transform;
	}

	/* The question card is on top, so a definition under the prompt covers the card below. */
	.card:first-child {
		z-index: 1;
	}

	/* Bottom left: the column does not cover it. Stacked, it is above the picks (see .stacked .status). */
	.status {
		position: absolute;
		bottom: 8px;
		left: 8px;
		max-width: calc(100% - 16px);
		padding: 0.3rem 0.7rem;
		background: var(--card);
	}

	.charcoal {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
		clip-path: var(--lens, none);
	}

	.pins {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
		pointer-events: none;
		clip-path: var(--lens, none);
	}

	/* A seal presses into the map when the player adds a pick. The sound plays at 140 ms (PIN_HIT in sound.ts) (spec section 9.4, item 1). */
	.pin {
		transform-box: fill-box;
		transform-origin: 50% 50%;
		animation: press 0.18s ease-out;
	}

	/* On the reveal, the seals do not press again. Each seal stamps when its pick gets its points. */
	.pin.ok,
	.pin.bad {
		animation: stamp 0.4s cubic-bezier(0.16, 1, 0.3, 1) var(--at) both;
	}

	.pin .shadow {
		fill: var(--ink);
		fill-opacity: 0.35;
	}

	/* The seal of a pick is ochre. On the reveal, it turns sap green (right) or rose madder (wrong) when it stamps. */
	.pin .wax {
		fill: var(--pick-seal);
	}

	.pin.ok .wax {
		fill: var(--right-seal);
		animation: seal 0.25s ease-out var(--at) both;
	}

	.pin.bad .wax {
		fill: var(--wrong-seal);
		animation: seal 0.25s ease-out var(--at) both;
	}

	.pin .ring {
		fill: none;
		stroke: var(--on-wax);
		stroke-opacity: 0.4;
		stroke-width: 0.64;
	}

	.pin .star {
		fill: var(--on-wax);
		fill-opacity: 0.85;
	}

	/* A wrong pick: the seal looks the same until its turn on the reveal. Then an ink cross shows on it. */
	.pin .x {
		fill: none;
		stroke: var(--ink);
		stroke-width: 2.2;
		stroke-linecap: round;
		animation: show 0.25s ease-out var(--at) both;
	}

	.pin .x .halo {
		stroke: var(--on-wax);
		stroke-width: 4.2;
	}

	/* The symbols and sound buttons, at the top right of the free part: left of the column (--panel). The + and − caps of the
	   zoom ring are at the bottom right of its circle (lens ring, 2026-11-30). */
	.zoom {
		position: absolute;
		top: 8px;
		right: calc(var(--panel) + 16px);
		display: flex;
		gap: 0.4rem;
	}

	/* The name of the last tapped country, at the top, right of the rose (112 px) and left of the symbols and sound buttons. */
	.label {
		position: absolute;
		top: 8px;
		left: 120px;
		max-width: calc(100% - 120px - var(--panel) - var(--zoom) - 32px);
		margin: 0;
		padding: 0.3rem 0.7rem;
		overflow: hidden;
		border: 1px solid var(--ink);
		border-radius: 2px;
		background: var(--card);
		box-shadow: 0 4px 10px -4px rgb(43 31 22 / 0.5);
		white-space: nowrap;
		text-overflow: ellipsis;
		pointer-events: none;
	}

	.label:empty {
		visibility: hidden;
	}
	/* A narrow screen (a phone in portrait): the question at the top, the picks at the bottom, the map between them.
	   The column lets taps and pinches between the cards go to the map. */
	.stacked .panel {
		inset: 8px;
		width: auto;
		pointer-events: none;
	}
	.stacked .cards {
		height: 100%;
		align-content: space-between;
	}
	.stacked .card {
		pointer-events: auto;
	}
	/* The picks are at the bottom, so their shadow goes up. */
	.stacked .card:last-child {
		box-shadow:
			var(--rule),
			0 -6px 22px -10px rgb(43 31 22 / 0.5);
	}
	.stacked .status {
		bottom: calc(var(--body) + 16px);
	}
	/* Stacked, the symbols and sound buttons are at the top right, under the question. */
	.stacked .zoom {
		top: calc(var(--head) + 16px);
		right: 8px;
	}
	/* Stacked, the rose is at the top right, under the symbols and sound buttons. */
	.stacked .rose {
		top: calc(var(--head) + 68px);
		right: 16px;
		left: auto;
		width: 40px;
		height: 45px;
	}
	/* Between the home control at the left and the symbols and sound buttons at the right. */
	.stacked .label {
		top: calc(var(--head) + 20px);
		left: 56px;
		max-width: calc(100% - 56px - var(--zoom) - 16px);
	}
	/* The fold button of the picks box: a round tab on its edge toward the map, mostly outside the box. Its tap area is 44 × 44 px.
	   In the column at the top right it is on the bottom edge; stacked, on the top edge. */
	.card.foldable {
		padding-bottom: 1rem;
	}
	.stacked .card.foldable {
		padding-top: 1rem;
		padding-bottom: 0.7rem;
	}
	.stacked .fold {
		top: -30px;
		bottom: auto;
	}
	.fold {
		position: absolute;
		bottom: -30px;
		left: calc(50% - 22px);
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: transparent;
		color: var(--ink);
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	/* The link to the home page on a phone: a circle as the fold button, in a tap area of 44 px, at the top left of the free
	   part. The circle of the map stays clear of it (fit). */
	.home-control {
		position: absolute;
		top: calc(var(--head) + 16px);
		left: 8px;
		z-index: 1;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		color: var(--ink);
		-webkit-tap-highlight-color: transparent;
	}
	.fold circle,
	.home-control circle {
		fill: var(--card);
		stroke: var(--ink);
		stroke-width: 1;
	}
	.fold path,
	.home-control path {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.fold:focus-visible {
		outline: 2px solid var(--blue);
		outline-offset: -6px;
	}

	@keyframes press {
		from {
			transform: scale(1.25);
		}
	}

	@keyframes stamp {
		25% {
			transform: scale(1.3);
		}
	}

	@keyframes seal {
		from {
			fill: var(--pick-seal);
		}
	}

	@keyframes show {
		from {
			opacity: 0;
		}
	}
</style>
