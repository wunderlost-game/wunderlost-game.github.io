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
	import { cubicOut, quadOut } from 'svelte/easing';
	import { prefersReducedMotion } from 'svelte/motion';
	import { pinPoints, resetPoint, screenView, shapeLabel } from '#lib/game/map';
	import { revealAt } from '#lib/game/sound';
	import SoundToggle from './SoundToggle.svelte';

	/** Map units around the map. More than the largest dot radius (roadmap Plan 4, note 10). */
	const MARGIN = 16;
	/** Dot radius and tap radius in screen pixels, the same at every zoom (roadmap Plan 4, note 7). */
	const DOT_PX = 5;
	const TAP_PX = 12;
	/** The largest zoom. */
	const MAX_ZOOM = 40;
	/** Screen pixels between the screen edge, the overlays and the map at the start zoom. The CSS uses 8px too. */
	const GAP_PX = 8;
	/** On a portrait screen narrower than this, the question is at the top, the map in the middle and the picks at the bottom. */
	const STACK_PX = 640;
	/** The lines of the map, in screen pixels, the same at every zoom (Wayfarer).
	    The ink coast line: half of the stroke is under the land. */
	const COAST_PX = 0.95;
	/** Ripple lines on the sea side of each coast: the distance from the coast, largest first, and the line width. */
	const RIPPLE_PX = [6.2, 3.2];
	const RIPPLE_W = 0.6;
	/** The dashed sepia country borders. */
	const BORDER_PX = 0.6;
	const DASH_PX = [2.4, 1.8];
	/** The space between the lines of the blue hatch on a missed answer. */
	const HATCH_PX = 3.2;
	/** The ink dot in the middle of a town mark. */
	const PIP_PX = 1.2;
	/** A button zoom moves in 4 held steps, 12 each second, like a hand-drawn film (stop motion). The steps get smaller at the end. */
	const STOP_MOTION = [1, 2, 3, 4].map((n) => quadOut(n / 4));
	const STEP_MS = 1000 / 12;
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
		body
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
	} = $props();

	let world = $state.raw<World | null>(null);
	let failed = $state(false);
	let transform = $state<ZoomTransform>(zoomIdentity);
	let boxWidth = $state(0);
	let boxHeight = $state(0);
	let panelWidth = $state(0);
	let panelHeight = $state(0);
	let contentHeight = $state(0);
	let headHeight = $state(0);
	let bodyHeight = $state(0);
	let zoomHeight = $state(44);
	let label = $state('');
	let svg = $state<SVGSVGElement>();
	let zoomer: ZoomBehavior<SVGSVGElement, unknown> | undefined;
	let stepper: ReturnType<typeof setTimeout> | undefined;
	/** The zoom at the end of the button zoom in progress. A second tap continues from there. */
	let goal: number | undefined;
	/** The player moves the map. Until it stops, the ripple lines hide and the borders have no dashes: both make each frame slow (WebKit). */
	let moving = $state(false);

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
	// A short screen (a phone in landscape) keeps the column, which scrolls. Stacked, the cards would leave no room for the map.
	const stacked = $derived(boxWidth > 0 && boxWidth < STACK_PX && boxHeight > boxWidth);
	/** Screen pixels between the bottom of the column and the zoom buttons. */
	const below = $derived(boxHeight - panelHeight - zoomHeight - 4 * GAP_PX);
	/** Stacked: screen pixels between the question at the top and the picks at the bottom. */
	const between = $derived(boxHeight - headHeight - bodyHeight - 4 * GAP_PX);
	/** The column is too high for the screen. It stops above the zoom buttons and scrolls. */
	const tight = $derived(!stacked && boxHeight > 0 && contentHeight + zoomHeight + 3 * GAP_PX > boxHeight);
	/** The SVG fills the screen. At the start zoom, the whole map shows left of the column or below it.
	    Stacked, it shows between the question and the zoom buttons. */
	const view = $derived(
		mapBox && boxWidth && boxHeight
			? screenView(
					mapBox,
					boxWidth,
					boxHeight,
					stacked
						? [{ x: GAP_PX, y: headHeight + 2 * GAP_PX, w: boxWidth - 2 * GAP_PX, h: between - zoomHeight - GAP_PX }]
						: [
								{ x: GAP_PX, y: GAP_PX, w: boxWidth - panelWidth - 3 * GAP_PX, h: boxHeight - 2 * GAP_PX },
								{ x: GAP_PX, y: panelHeight + 2 * GAP_PX, w: boxWidth - 2 * GAP_PX, h: below }
							]
				)
			: mapBox
	);
	/** Screen pixels for one map unit at the current zoom. */
	const scale = $derived((view && boxWidth ? boxWidth / view.w : 1) * transform.k);
	const items = $derived((world?.shapes ?? []).map((shape, i) => ({ shape, i })));
	const land = $derived(items.filter(({ shape }) => shape.d));
	/** All land as one path, for the ripple lines, the coast and the borders. */
	const allLand = $derived(land.map(({ shape }) => shape.d).join(''));
	const dots = $derived(
		items.flatMap(({ shape, i }) =>
			shape.dot ? [{ code: shape.code, i, x: shape.dot[0], y: shape.dot[1] }] : []
		)
	);
	const pins = $derived(world ? pinPoints(world.shapes) : new Map<string, [number, number]>());
	const answerSet = $derived(new Set(answers ?? []));
	const pickedSet = $derived(new Set(picked));
	/** The pins in pick order. The order is the step of each pick on the reveal. */
	const pinList = $derived(
		picked.flatMap((code, step) => {
			const point = pins.get(code);
			return point ? [{ code, step, x: point[0], y: point[1] }] : [];
		})
	);
	const order = $derived(new Map(picked.map((code, step) => [code, step])));
	/** On the reveal, the land of each missed answer gets a blue hatch. */
	const missedLand = $derived(land.filter(({ shape }) => missed(shape.code)));
	const dashes = $derived(DASH_PX.map((n) => n / scale).join(' '));
	const uid = $props.id();

	/** On the reveal: a correct country that the player did not pick. */
	function missed(code: string | null): boolean {
		return !!answers && !!code && answerSet.has(code) && !pickedSet.has(code);
	}

	/** The colour class of a shape. */
	function kind(code: string | null): string {
		if (!code) return 'none';
		if (answers) return answerSet.has(code) ? (pickedSet.has(code) ? 'answer' : 'answer missed') : pickedSet.has(code) ? 'wrong' : '';
		return pickedSet.has(code) ? 'picked' : '';
	}

	/** On the reveal: when a shape changes colour. A wrong pick changes with its pin. The missed answers change after the last pin. */
	function at(code: string | null): string | undefined {
		if (!answers || !code) return undefined;
		const step = order.get(code) ?? (answerSet.has(code) ? picked.length : undefined);
		return step === undefined ? undefined : `${revealAt(step)}ms`;
	}

	/** A pin lifts out of the map when the player removes it. Most of the lift comes first, so it starts with the tap. */
	function lift(_pin: Element) {
		const duration = prefersReducedMotion.current ? 0 : 180;
		return { duration, easing: cubicOut, css: (t: number, u: number) => `transform: translateY(${-12 * u}px); opacity: ${t}` };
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
			.on('start', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
				// A finger, the mouse or the wheel stops a button zoom.
				if (event.sourceEvent) stopSteps();
			})
			.on('zoom', (event: D3ZoomEvent<SVGSVGElement, unknown>) => {
				transform = event.transform;
				// A tap does not move the map, so the ripple lines stay. A button zoom keeps them too.
				if (event.sourceEvent) moving = true;
			})
			.on('end', () => (moving = false));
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
			stopSteps();
			moving = false;
			selection.on('.zoom', null);
			element.removeEventListener('click', click);
			element.removeEventListener('pointerover', over);
		};
	});

	function stopSteps() {
		clearTimeout(stepper);
		goal = undefined;
	}

	/** Zooms to k in held steps (STOP_MOTION). The map point at the screen point stays still. */
	function stepTo(k: number, point: [number, number]) {
		if (!svg || !zoomer) return;
		const [selection, behaviour, from] = [select(svg), zoomer, transform.k];
		const parts = prefersReducedMotion.current ? [1] : STOP_MOTION;
		stopSteps();
		goal = k;
		const step = (i: number) => {
			const last = i + 1 === parts.length;
			// Zoom 1 has only one view. The last step goes there exactly, with no rounding error.
			if (last && k === 1) selection.call(behaviour.transform, zoomIdentity);
			else selection.call(behaviour.scaleTo, from * (k / from) ** parts[i], point);
			if (!last) stepper = setTimeout(step, STEP_MS, i + 1);
			else goal = undefined;
		};
		step(0);
	}

	function zoomBy(factor: number) {
		// Zoom about the middle of the free part. The centre of the map box is there (see screenView).
		const k = Math.min(MAX_ZOOM, Math.max(1, (goal ?? transform.k) * factor));
		// At a zoom limit, a tap changes nothing. A zoom in progress continues.
		if (mapBox && k !== (goal ?? transform.k)) stepTo(k, [mapBox.x + mapBox.w / 2, mapBox.y + mapBox.h / 2]);
	}

	function reset() {
		const point = resetPoint(transform);
		if (point) stepTo(1, point);
		else if (svg && zoomer) select(svg).call(zoomer.transform, zoomIdentity);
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
>
	<div
		class="panel"
		class:tight
		bind:offsetWidth={panelWidth}
		bind:offsetHeight={panelHeight}
		style:max-height={tight ? `${boxHeight - zoomHeight - 3 * GAP_PX}px` : null}
		style:--below="{Math.max(0, below)}px"
	>
		<div class="cards" bind:offsetHeight={contentHeight}>
			<div class="card plate" bind:offsetHeight={headHeight}>{@render head()}</div>
			<div class="card plate" bind:offsetHeight={bodyHeight}>{@render body()}</div>
		</div>
	</div>
	{#if failed}
		<p class="message status">The map did not load. Use the search box to pick countries.</p>
	{:else if world && view}
		<!-- A compass rose with rhumb lines, as on a portolan chart. It stays still, under the map, in free sea. -->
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
		<svg
			bind:this={svg}
			viewBox="{view.x} {view.y} {view.w} {view.h}"
			role="img"
			aria-label={answers
				? 'World map with the correct countries'
				: 'World map. Tap a country to pick it, or use the search box.'}
		>
			<defs>
				<path id="{uid}-land" d={allLand} />
				{#if answers}
					<pattern
						id="{uid}-hatch"
						patternUnits="userSpaceOnUse"
						width={HATCH_PX / scale}
						height={HATCH_PX / scale}
						patternTransform="rotate(45)"
					>
						<line
							class="hatch-line"
							x1={HATCH_PX / 2 / scale}
							x2={HATCH_PX / 2 / scale}
							y2={HATCH_PX / scale}
							stroke-width={1.1 / scale}
						/>
					</pattern>
				{/if}
			</defs>
			<g transform={transform.toString()}>
				<!-- Tap areas go under the land: a tap on a neighbour's land picks the neighbour. -->
				{#each dots as dot (dot.i)}
					<circle class="tap" data-i={dot.i} cx={dot.x} cy={dot.y} r={TAP_PX / scale} />
				{/each}
				<!-- Each ripple line is a wide ink stroke under a slightly narrower sea stroke. The land covers the inner half. -->
				<g class="ripples" style:display={moving ? 'none' : null}>
					{#each RIPPLE_PX as gap (gap)}
						<use class="ripple" href="#{uid}-land" stroke-width={(2 * gap + RIPPLE_W) / scale} />
						<use class="wash" href="#{uid}-land" stroke-width={(2 * gap - RIPPLE_W) / scale} />
					{/each}
				</g>
				<use class="coast" href="#{uid}-land" stroke-width={(2 * COAST_PX) / scale} />
				{#each land as { shape, i } (i)}
					<path class="land {kind(shape.code)}" data-i={i} d={shape.d} style:--at={at(shape.code)} />
				{/each}
				<use
					class="border"
					href="#{uid}-land"
					stroke-width={BORDER_PX / scale}
					stroke-dasharray={moving ? null : dashes}
				/>
				{#each missedLand as { shape, i } (i)}
					<path class="hatch" d={shape.d} fill="url(#{uid}-hatch)" style:--at={at(shape.code)} />
				{/each}
				<!-- A small country is a town mark: a ring with an ink dot. -->
				{#each dots as dot (dot.i)}
					<circle
						class="dot {kind(dot.code)}"
						data-i={dot.i}
						cx={dot.x}
						cy={dot.y}
						r={DOT_PX / scale}
						style:--at={at(dot.code)}
					/>
					{#if missed(dot.code)}
						<circle
							class="hatch"
							cx={dot.x}
							cy={dot.y}
							r={DOT_PX / scale}
							fill="url(#{uid}-hatch)"
							style:--at={at(dot.code)}
						/>
					{/if}
					<circle class="pip" cx={dot.x} cy={dot.y} r={PIP_PX / scale} />
				{/each}
				<!-- No block between the each and the pin, so the pin can lift out when the player removes it. -->
				{#each pinList as pin (pin.code)}
					{@const state = answers ? (answerSet.has(pin.code) ? 'ok' : 'bad') : ''}
					<g transform="translate({pin.x} {pin.y}) scale({1 / scale})">
						<g class="pin {state}" style:--at={answers ? `${revealAt(pin.step)}ms` : undefined} out:lift>
							<ellipse class="shadow" cx={SEAL_R * 0.12} cy={SEAL_R * 0.22} rx={SEAL_R} ry={SEAL_R * 0.96} />
							<polygon class="wax" points={SEAL} />
							<circle class="ring" r={SEAL_R * 0.72} />
							<polygon class="star" points={STAR} />
							{#if state === 'bad'}<g class="x"><path class="halo" d={CROSS} /><path d={CROSS} /></g>{/if}
						</g>
					</g>
				{/each}
			</g>
		</svg>
		<div class="vignette"></div>
		<div class="zoom" bind:offsetHeight={zoomHeight}>
			<SoundToggle />
			<button class="button" onclick={() => zoomBy(1.6)} aria-label="Zoom in">+</button>
			<button class="button" onclick={() => zoomBy(1 / 1.6)} aria-label="Zoom out">−</button>
			<button class="button" onclick={reset}>Reset</button>
		</div>
	{:else}
		<p class="muted status">Wait for the map.</p>
	{/if}
	<p class="label" aria-live="polite">{label}</p>
</div>

<style>
	/* The map fills the window. The question and the controls are on top of it.
	   The sea is a flat wash. The vignette and the paper grain are above the map. */
	.stage {
		position: fixed;
		inset: 0;
		z-index: 1;
		overflow: hidden;
		background: var(--sea);
		/* Picked land is a little lighter than its wax seal, so the seal shows. */
		--pick: color-mix(in srgb, var(--wax) 90%, var(--vellum));
	}

	/* The screen edges get darker, as on old paper. */
	.vignette {
		position: absolute;
		inset: 0;
		background: radial-gradient(ellipse at 50% 48%, transparent 55%, rgb(90 60 28 / 0.3));
		pointer-events: none;
	}

	/* Under the map (z-index -1), so it never covers land. Bottom left, above the country name. */
	.rose {
		position: absolute;
		bottom: 56px;
		left: 24px;
		z-index: -1;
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

	svg {
		display: block;
		width: 100%;
		height: 100%;
		cursor: grab;
	}

	/* Bevel joins draw much faster than round joins on the long land path (WebKit). */
	.ripple,
	.wash,
	.coast,
	.border {
		fill: none;
		stroke-linejoin: bevel;
		pointer-events: none;
	}

	.ripple {
		stroke: var(--ink);
		stroke-opacity: 0.5;
	}

	.wash {
		stroke: var(--sea);
	}

	.coast {
		stroke: var(--ink);
	}

	.border {
		stroke: var(--sepia);
	}

	.land {
		fill: var(--vellum);
		cursor: pointer;
		transition: fill 0.18s ease-out;
	}

	.land.none {
		fill: color-mix(in srgb, var(--sepia) 18%, var(--vellum));
		cursor: default;
	}

	.dot {
		fill: var(--vellum);
		stroke: var(--ink);
		stroke-width: 1px;
		vector-effect: non-scaling-stroke;
		cursor: pointer;
		transition: fill 0.18s ease-out;
	}

	.pip {
		fill: var(--ink);
		pointer-events: none;
	}

	/* A pick is wax red. On the reveal, a wrong pick stays red and its seal gets an ink cross. */
	.land.picked,
	.dot.picked,
	.land.wrong,
	.dot.wrong {
		fill: var(--pick);
	}

	.land.answer,
	.dot.answer {
		fill: var(--blue);
	}

	/* A missed answer stays vellum under its blue hatch. */
	.land.missed,
	.dot.missed {
		fill: var(--vellum);
	}

	/* The reveal: each right pick turns from wax red to blue-black when its seal stamps. Then the missed answers get their hatch. */
	.land.answer:not(.missed),
	.dot.answer:not(.missed) {
		animation: verify 0.4s ease-out var(--at) both;
	}

	.hatch {
		stroke: var(--blue);
		stroke-width: 1px;
		vector-effect: non-scaling-stroke;
		pointer-events: none;
		animation: show 0.6s ease-out var(--at) both;
	}

	.hatch-line {
		stroke: var(--blue);
	}

	.tap {
		fill: transparent;
		cursor: pointer;
	}

	/* A seal presses into the map when the player adds a pick. The sound plays at 140 ms (PIN_HIT in sound.ts) (spec section 9.4, item 1). */
	.pin {
		pointer-events: none;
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

	.pin .wax {
		fill: var(--wax);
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

	.zoom {
		position: absolute;
		right: 8px;
		bottom: 8px;
		display: flex;
		gap: 0.4rem;
	}

	/* The name of the last tapped country, in the bottom-left corner. */
	.label {
		position: absolute;
		bottom: 8px;
		left: 8px;
		max-width: calc(100% - 16.5rem);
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
	.stacked .zoom,
	.stacked .status {
		bottom: calc(var(--body) + 16px);
	}
	/* Stacked, the rose is left of the zoom buttons. */
	.stacked .rose {
		bottom: calc(var(--body) + 16px);
		left: 16px;
		width: 40px;
		height: 45px;
	}
	.stacked .label {
		top: calc(var(--head) + 16px);
		bottom: auto;
		max-width: calc(100% - 16px);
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

	@keyframes verify {
		from {
			fill: var(--pick);
		}
	}

	@keyframes show {
		from {
			opacity: 0;
		}
	}
</style>
