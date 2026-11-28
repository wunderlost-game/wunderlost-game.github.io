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
	/** The ink line and its gaps, in screen pixels, the same at every zoom (Lampblack Atlas). */
	const LINE_PX = 1.4;
	const DASH_PX = [22, 1.8, 34, 1.4, 14, 2.2];
	/** The shadow crescent on the lower right of each coast, in screen pixels. */
	const SHADE_PX = [2.4, 1.8];
	/** A button zoom moves in 4 held steps, 12 each second, like a hand-drawn film (stop motion). The steps get smaller at the end. */
	const STOP_MOTION = [1, 2, 3, 4].map((n) => quadOut(n / 4));
	const STEP_MS = 1000 / 12;
	const PIN = 'M0 0C-6-9-9-13-9-18a9 9 0 1 1 18 0c0 5-3 9-9 18z';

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
	/** All land as one path. WebKit clips with a slow mask image when a clip path has more than one child. */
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
	/** On the reveal, the land of each wrong pick gets a dotted outline. */
	const wrongLand = $derived(
		answers ? land.filter(({ shape }) => shape.code && pickedSet.has(shape.code) && !answerSet.has(shape.code)) : []
	);
	const dashes = $derived(DASH_PX.map((n) => n / scale).join(' '));
	const uid = $props.id();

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
			stopSteps();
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
		<svg
			bind:this={svg}
			viewBox="{view.x} {view.y} {view.w} {view.h}"
			role="img"
			aria-label={answers
				? 'World map with the correct countries'
				: 'World map. Tap a country to pick it, or use the search box.'}
		>
			<defs>
				<g id="{uid}-coasts">{#each land as { shape, i } (i)}<path d={shape.d} />{/each}</g>
				<clipPath id="{uid}-land"><path d={allLand} /></clipPath>
			</defs>
			<g transform={transform.toString()}>
				<!-- Tap areas go under the land: a tap on a neighbour's land picks the neighbour. -->
				{#each dots as dot (dot.i)}
					<circle class="tap" data-i={dot.i} cx={dot.x} cy={dot.y} r={TAP_PX / scale} />
				{/each}
				<!-- The land is black under its colours, and the colours move up and left a little.
				     The black that stays is a crescent of shadow on the lower right of each coast. -->
				<use class="shade" href="#{uid}-coasts" />
				<g clip-path="url(#{uid}-land)">
					<g transform="translate({-SHADE_PX[0] / scale} {-SHADE_PX[1] / scale})">
						{#each land as { shape, i } (i)}
							<path class="land {kind(shape.code)}" data-i={i} d={shape.d} style:--at={at(shape.code)} />
						{/each}
					</g>
				</g>
				<use class="coast" href="#{uid}-coasts" stroke-width={LINE_PX / scale} stroke-dasharray={dashes} />
				{#each wrongLand as { shape, i } (i)}
					<path
						class="scar"
						d={shape.d}
						stroke-width={1.2 / scale}
						stroke-dasharray="{2.5 / scale} {2 / scale}"
						style:--at={at(shape.code)}
					/>
				{/each}
				{#each dots as dot (dot.i)}
					<circle
						class="dot {kind(dot.code)}"
						data-i={dot.i}
						cx={dot.x}
						cy={dot.y}
						r={DOT_PX / scale}
						style:--at={at(dot.code)}
					/>
				{/each}
				<!-- No block between the each and the pin, so the pin can lift out when the player removes it. -->
				{#each pinList as pin (pin.code)}
					{@const state = answers ? (answerSet.has(pin.code) ? 'ok' : 'bad') : ''}
					<g transform="translate({pin.x} {pin.y}) scale({1 / scale})">
						<g class="pin {state}" style:--at={answers ? `${revealAt(pin.step)}ms` : undefined} out:lift>
							<path class="rim" d={PIN} transform="translate(-2.2 -1.6)" />
							<path class="body" d={PIN} />
							<circle cy="-18" r="3.4" />
							{#if state === 'bad'}<path class="x" d="M-4-22l8 8M4-22l-8 8" />{/if}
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
	   The sea is oxblood, with small sparks. The sparks stay still when the map moves. */
	.stage {
		position: fixed;
		inset: 0;
		z-index: 1;
		overflow: hidden;
		/* Tiles of different prime sizes, so the sparks do not make a grid. */
		background:
			radial-gradient(circle at 37px 61px, var(--ember) 0.9px, transparent 1.5px) 0 0 / 149px 113px,
			radial-gradient(circle at 101px 23px, var(--blood) 0.9px, transparent 1.5px) 0 0 / 173px 131px,
			radial-gradient(circle at 13px 89px, #ffb347 0.7px, transparent 1.3px) 0 0 / 211px 157px,
			radial-gradient(circle at 71px 140px, var(--ember) 0.6px, transparent 1.2px) 0 0 / 239px 181px,
			radial-gradient(circle at 160px 40px, #ffb347 0.6px, transparent 1.2px) 0 0 / 197px 223px,
			radial-gradient(circle at 20px 20px, var(--ember) 0.7px, transparent 1.3px) 0 0 / 263px 107px,
			radial-gradient(ellipse at 40% 55%, var(--oxblood), #220d0f 55%, #070405);
	}

	/* The screen edges fall to black. */
	.vignette {
		position: absolute;
		inset: 0;
		background: radial-gradient(ellipse at 40% 55%, transparent 50%, rgb(5 3 4 / 0.9));
		pointer-events: none;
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
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
		cursor: grab;
	}

	.shade {
		fill: var(--abyss);
		pointer-events: none;
	}

	.land {
		fill: var(--bone);
		cursor: pointer;
		transition: fill 0.18s ease-out;
	}

	.land.none {
		fill: var(--quiet);
		cursor: default;
	}

	/* One line weight of black ink, with small gaps. */
	.coast {
		fill: none;
		stroke: var(--abyss);
		stroke-linejoin: round;
		pointer-events: none;
	}

	.dot {
		fill: var(--bone);
		stroke: var(--abyss);
		stroke-width: 1px;
		vector-effect: non-scaling-stroke;
		cursor: pointer;
		transition: fill 0.18s ease-out;
	}

	.land.picked,
	.dot.picked,
	.land.answer,
	.dot.answer {
		fill: var(--blood);
	}

	/* A wrong pick turns black, with a dotted outline. */
	.land.wrong,
	.dot.wrong {
		fill: var(--abyss);
	}

	.dot.wrong {
		stroke: var(--bone);
		stroke-dasharray: 2 1.5;
	}

	.scar {
		fill: none;
		stroke: var(--bone);
		pointer-events: none;
		animation: show 0.3s ease-out var(--at) both;
	}

	/* The reveal: each wrong pick turns black when its pin changes. Then the missed answers fill with blood. */
	.land.wrong,
	.dot.wrong {
		animation: char 0.4s ease-out var(--at) both;
	}

	.land.missed,
	.dot.missed {
		animation: bleed 0.6s ease-out var(--at) both;
	}

	.tap {
		fill: transparent;
		cursor: pointer;
	}

	/* A pin drops when the player adds a pick, and the tip hits the map at 140 ms (PIN_HIT in sound.ts) (spec section 9.4, item 1). */
	.pin {
		pointer-events: none;
		transform-box: fill-box;
		transform-origin: 50% 100%;
		animation: drop 0.28s ease-in;
	}

	/* On the reveal, the pins do not drop again. Each pin stamps when its pick gets its points. */
	.pin.ok,
	.pin.bad {
		animation: stamp 0.4s cubic-bezier(0.16, 1, 0.3, 1) var(--at) both;
	}

	.pin .body {
		fill: var(--abyss);
	}

	.pin circle {
		fill: var(--bone);
	}

	/* A wrong pick: the pin looks the same until its turn on the reveal. Then the centre goes and an X shows. */
	.pin.bad circle {
		animation: hide 0.25s ease-out var(--at) both;
	}

	.pin .rim {
		fill: var(--acid);
		opacity: 0;
	}

	/* A right pick: the acid rim flares once when the answers show. */
	.pin.ok .rim {
		opacity: 1;
		animation: flare 1.1s cubic-bezier(0.16, 1, 0.3, 1) var(--at) both;
	}

	.pin.bad .body {
		fill: var(--bone);
		stroke: var(--abyss);
		stroke-width: 1.8;
		animation: turn 0.3s ease-out var(--at) both;
	}

	.pin .x {
		fill: none;
		stroke: var(--blood);
		stroke-width: 2.6;
		stroke-linecap: round;
		animation: show 0.25s ease-out var(--at) both;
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
		border: 1px solid var(--line);
		background: var(--surface);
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
	.stacked .zoom,
	.stacked .status {
		bottom: calc(var(--body) + 16px);
	}
	.stacked .label {
		top: calc(var(--head) + 16px);
		bottom: auto;
		max-width: calc(100% - 16px);
	}

	@keyframes drop {
		0% {
			transform: translateY(-16px);
			opacity: 0;
		}
		50% {
			transform: none;
			opacity: 1;
			animation-timing-function: ease-out;
		}
		70% {
			transform: scale(1.12, 0.86);
			animation-timing-function: ease-out;
		}
	}

	@keyframes stamp {
		25% {
			transform: scale(1.3);
		}
	}

	@keyframes turn {
		from {
			fill: var(--abyss);
		}
	}

	@keyframes char {
		from {
			fill: var(--blood);
		}
	}

	@keyframes bleed {
		from {
			fill: var(--bone);
		}
	}

	@keyframes show {
		from {
			opacity: 0;
		}
	}

	@keyframes hide {
		to {
			opacity: 0;
		}
	}

	@keyframes flare {
		0% {
			opacity: 0;
		}
		30% {
			opacity: 1;
			filter: drop-shadow(0 0 6px var(--acid));
		}
	}
</style>
