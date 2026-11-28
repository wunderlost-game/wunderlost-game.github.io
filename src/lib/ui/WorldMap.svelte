<script module lang="ts">
	import { asset } from '$app/paths';
	import type { MapShape } from '#lib/game/map';

	type World = { width: number; height: number; shapes: MapShape[] };
	let worldFile: Promise<World> | undefined;

	/** Loads static/map/world.json once for the whole visit. */
	function loadWorld(): Promise<World> {
		worldFile ??= fetch(asset('map/world.json'))
			.then((response) => {
				if (!response.ok) throw new Error(`map/world.json: HTTP ${response.status}`);
				return response.json() as Promise<World>;
			})
			.catch((error: unknown) => {
				worldFile = undefined; // The next map tries again.
				throw error;
			});
		return worldFile;
	}
</script>

<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { select } from 'd3-selection';
	import {
		zoom,
		zoomIdentity,
		type D3ZoomEvent,
		type ZoomBehavior,
		type ZoomTransform
	} from 'd3-zoom';
	import { pinPoints, screenView, shapeLabel } from '#lib/game/map';

	/** Map units around the map. More than the largest dot radius (roadmap Plan 4, note 10). */
	const MARGIN = 16;
	/** Dot radius and tap radius in screen pixels, the same at every zoom (roadmap Plan 4, note 7). */
	const DOT_PX = 5;
	const TAP_PX = 12;
	/** The largest zoom. */
	const MAX_ZOOM = 40;
	/** Screen pixels between the overlays and the map at the start zoom. */
	const GAP_PX = 8;
	/** The height of the zoom buttons above the bottom overlay. */
	const CONTROLS_PX = 44;

	let {
		picked = [],
		answers = null,
		onpick,
		top,
		bottom
	}: {
		/** The picked countries. */
		picked?: string[];
		/** On the reveal: all correct countries. */
		answers?: string[] | null;
		/** Called with the country of a tapped shape. Leave it out on the reveal. */
		onpick?: (code: string) => void;
		/** The overlay over the top of the map. */
		top: Snippet;
		/** The overlay over the bottom of the map. */
		bottom: Snippet;
	} = $props();

	let world = $state.raw<World | null>(null);
	let failed = $state(false);
	let transform = $state<ZoomTransform>(zoomIdentity);
	let boxWidth = $state(0);
	let boxHeight = $state(0);
	let topHeight = $state(0);
	let bottomHeight = $state(0);
	let label = $state('');
	let svg = $state<SVGSVGElement>();
	let zoomer: ZoomBehavior<SVGSVGElement, unknown> | undefined;

	onMount(() => {
		loadWorld()
			.then((w) => (world = w))
			.catch((error: unknown) => {
				console.error(error);
				failed = true;
			});
	});

	const mapBox = $derived(
		world && { x: -MARGIN, y: -MARGIN, w: world.width + 2 * MARGIN, h: world.height + 2 * MARGIN }
	);
	/** Screen pixels from the top and the bottom of the screen to the free part between the overlays. */
	const insets = $derived([topHeight + 2 * GAP_PX, bottomHeight + CONTROLS_PX + 2 * GAP_PX]);
	/** The SVG fills the screen. The whole map shows between the overlays at the start zoom. */
	const view = $derived(
		mapBox && boxWidth && boxHeight ? screenView(mapBox, boxWidth, boxHeight, insets[0], insets[1]) : mapBox
	);
	/** Screen pixels for one map unit at the current zoom. */
	const scale = $derived((view && boxWidth ? boxWidth / view.w : 1) * transform.k);
	const items = $derived((world?.shapes ?? []).map((shape, i) => ({ shape, i })));
	const land = $derived(items.filter(({ shape }) => shape.d));
	const dots = $derived(
		items.flatMap(({ shape, i }) =>
			shape.dot ? [{ code: shape.code, i, x: shape.dot[0], y: shape.dot[1] }] : []
		)
	);
	const pins = $derived(world ? pinPoints(world.shapes) : new Map<string, [number, number]>());
	const answerSet = $derived(new Set(answers ?? []));
	const pickedSet = $derived(new Set(picked));
	const outlined = $derived(
		answers ? land.filter(({ shape }) => shape.code && answerSet.has(shape.code)) : []
	);

	/** The colour class of a shape. */
	function kind(code: string | null): string {
		if (!code) return 'none';
		if (answers) return answerSet.has(code) ? 'answer' : pickedSet.has(code) ? 'wrong' : '';
		return pickedSet.has(code) ? 'picked' : '';
	}

	function shapeAt(target: EventTarget | null): MapShape | undefined {
		const i = (target as Element | null)?.closest?.('[data-i]')?.getAttribute('data-i');
		return i == null ? undefined : world?.shapes[Number(i)];
	}

	$effect(() => {
		if (!svg || !view) return;
		const element = svg;
		const behaviour = zoom<SVGSVGElement, unknown>()
			.scaleExtent([1, MAX_ZOOM])
			.translateExtent([
				[view.x, view.y],
				[view.x + view.w, view.y + view.h]
			])
			.clickDistance(4)
			.on('zoom', (event: D3ZoomEvent<SVGSVGElement, unknown>) => (transform = event.transform));
		const selection = select(element).call(behaviour).on('dblclick.zoom', null);
		// A new view (a turned screen or a new overlay height) can leave the map out of bounds.
		selection.call(behaviour.translateBy, 0, 0);
		zoomer = behaviour;

		const click = (event: MouseEvent) => {
			const shape = shapeAt(event.target);
			if (!shape) return;
			label = shapeLabel(shape);
			if (shape.code && onpick) onpick(shape.code);
		};
		const over = (event: PointerEvent) => {
			const shape = shapeAt(event.target);
			if (shape && event.pointerType === 'mouse') label = shapeLabel(shape);
		};
		element.addEventListener('click', click);
		element.addEventListener('pointerover', over);
		return () => {
			selection.on('.zoom', null);
			element.removeEventListener('click', click);
			element.removeEventListener('pointerover', over);
		};
	});

	function zoomBy(factor: number) {
		if (!svg || !zoomer || !view || !boxHeight) return;
		// Zoom about the middle of the free part, not the middle of the screen.
		const middle = (insets[0] + boxHeight - insets[1]) / 2;
		select(svg).call(zoomer.scaleBy, factor, [view.x + view.w / 2, view.y + (middle / boxHeight) * view.h]);
	}

	function reset() {
		if (svg && zoomer) select(svg).call(zoomer.transform, zoomIdentity);
	}
</script>

<div class="stage" bind:clientWidth={boxWidth} bind:clientHeight={boxHeight}>
	<div class="overlay top" bind:offsetHeight={topHeight}>{@render top()}</div>
	{#if failed}
		<p class="message centre">The map did not load. Use the search box to pick countries.</p>
	{:else if world && view}
		<svg
			bind:this={svg}
			viewBox="{view.x} {view.y} {view.w} {view.h}"
			role="img"
			aria-label={answers
				? 'World map with the correct countries'
				: 'World map. Tap a country to pick it, or use the search box.'}
		>
			<g transform={transform.toString()}>
				<g class="shadow" transform="translate(1.2 0.9)">
					{#each land as { shape, i } (i)}<path d={shape.d} />{/each}
				</g>
				<!-- Tap areas go under the land: a tap on a neighbour's land picks the neighbour. -->
				{#each dots as dot (dot.i)}
					<circle class="tap" data-i={dot.i} cx={dot.x} cy={dot.y} r={TAP_PX / scale} />
				{/each}
				{#each land as { shape, i } (i)}
					<path class="land {kind(shape.code)}" data-i={i} d={shape.d} />
				{/each}
				{#each outlined as { shape, i } (i)}
					<path class="ink" d={shape.d} pathLength="1" stroke-width={1.5 / scale} />
				{/each}
				{#each dots as dot (dot.i)}
					<circle class="dot {kind(dot.code)}" data-i={dot.i} cx={dot.x} cy={dot.y} r={DOT_PX / scale} />
				{/each}
				{#each picked as code (code)}
					{@const point = pins.get(code)}
					{#if point}
						<g transform="translate({point[0]} {point[1]}) scale({1 / scale})">
							<g class="pin {answers ? (answerSet.has(code) ? 'ok' : 'bad') : ''}">
								<path d="M0 0C-6-9-9-13-9-18a9 9 0 1 1 18 0c0 5-3 9-9 18z" />
								<circle cy="-18" r="3.2" />
							</g>
						</g>
					{/if}
				{/each}
			</g>
		</svg>
		<div class="zoom" style:bottom="{bottomHeight + GAP_PX}px">
			<button class="button" onclick={() => zoomBy(1.6)} aria-label="Zoom in">+</button>
			<button class="button" onclick={() => zoomBy(1 / 1.6)} aria-label="Zoom out">−</button>
			<button class="button" onclick={reset}>Reset</button>
		</div>
	{:else}
		<p class="muted centre">Loading the map…</p>
	{/if}
	<p class="label" style:bottom="{bottomHeight + GAP_PX}px" aria-live="polite">{label}</p>
	<div class="overlay bottom" bind:offsetHeight={bottomHeight}>{@render bottom()}</div>
</div>

<style>
	/* The map fills the window. The question and the controls are on top of it. */
	.stage {
		position: fixed;
		inset: 0;
		z-index: 1;
		overflow: hidden;
		background: var(--paper);
	}

	.overlay {
		position: absolute;
		left: 50%;
		z-index: 1;
		display: grid;
		gap: 0.5rem;
		width: min(46rem, 100% - 1rem);
		padding: 0.5rem 0.8rem;
		translate: -50% 0;
		border: 1.5px solid var(--line);
		border-radius: var(--rough-alt);
		background: var(--paper);
		/* A pinch here must not zoom the page. A finger can still scroll the lists inside. */
		touch-action: pan-x pan-y;
	}

	.top {
		top: 0.5rem;
	}

	.bottom {
		bottom: 0.5rem;
	}

	.centre {
		position: absolute;
		top: 50%;
		left: 50%;
		translate: -50% -50%;
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
		cursor: grab;
	}

	.shadow path {
		fill: var(--wash-shadow);
		opacity: 0.55;
		pointer-events: none;
	}

	.land {
		fill: var(--wash-land);
		fill-opacity: 0.8;
		stroke: var(--ink);
		stroke-width: 0.6px;
		vector-effect: non-scaling-stroke;
		cursor: pointer;
	}

	.land.none {
		fill-opacity: 0.35;
		cursor: default;
	}

	.dot {
		fill: var(--wash-land);
		cursor: pointer;
		stroke: var(--ink);
		stroke-width: 0.8px;
		vector-effect: non-scaling-stroke;
	}

	.land.picked,
	.dot.picked {
		fill: var(--pick);
		fill-opacity: 1;
	}

	.land.answer,
	.dot.answer {
		fill: var(--ok);
		fill-opacity: 0.55;
	}

	.land.wrong,
	.dot.wrong {
		fill: var(--bad);
		fill-opacity: 0.6;
	}

	.tap {
		fill: transparent;
		cursor: pointer;
	}

	/* On the reveal, an ink line draws around each correct country (spec section 9.4, item 2). */
	.ink {
		fill: none;
		stroke: var(--ink);
		stroke-dasharray: 1;
		stroke-dashoffset: 0;
		animation: draw 1.4s ease-out forwards;
		pointer-events: none;
	}

	/* A pin drops when the player adds a pick (spec section 9.4, item 1). */
	.pin {
		pointer-events: none;
		animation: drop 0.35s ease-out;
	}

	.pin path {
		fill: var(--accent);
		stroke: var(--paper);
		stroke-width: 1.5;
	}

	.pin circle {
		fill: var(--paper);
	}

	.pin.ok path {
		fill: var(--ok);
	}

	.pin.bad path {
		fill: var(--bad);
	}

	.zoom {
		position: absolute;
		right: 0.5rem;
		display: flex;
		gap: 0.4rem;
	}

	/* The name of the last tapped country, left of the zoom buttons. */
	.label {
		position: absolute;
		left: 0.5rem;
		max-width: calc(100% - 13rem);
		margin: 0;
		padding: 0.3rem 0.7rem;
		overflow: hidden;
		border: 1.5px solid var(--line);
		border-radius: var(--rough);
		background: var(--paper);
		white-space: nowrap;
		text-overflow: ellipsis;
		pointer-events: none;
	}

	.label:empty {
		visibility: hidden;
	}

	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
	}

	@keyframes drop {
		from {
			transform: translateY(-14px);
			opacity: 0;
		}
	}
</style>
