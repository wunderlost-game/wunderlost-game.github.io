// E1 "Stamps with clicks" (owner pick, 2026-11-30): the points count up, then each part stamps in with the ratchet click of
// the zoom ring. A ×3 line ([data-gilt]) clicks lower.
import { audio } from '#lib/game/sound';
import { clickPlayer } from '#lib/game/ticks';

export const COUNT_MS = 900;
export const STAMP_STEP_MS = 260;

/** The time of each stamp after the start: the count-up runs first, then the parts one by one. */
export const stampAt = (i: number) => COUNT_MS * 0.6 + i * STAMP_STEP_MS;

type Part = { box: Pick<DOMRect, 'top' | 'left'>; hidden: boolean };

/**
 * The order of the stamps: the indices of the parts from the top of the screen down, then from the left. A part in a hidden
 * tab (`hidden`) gets no slot: it shows at once when its tab opens.
 */
export function stampOrder(parts: Part[]): number[] {
	return parts
		.map((part, i) => ({ ...part, i }))
		.filter(({ hidden }) => !hidden)
		.sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
		.map((p) => p.i);
}

/**
 * Plays the stamps in `root`: the count-up of `total` through `show`, and each [data-stamp] part from the top of the screen
 * down. Returns a function that stops the animation and shows everything.
 */
export function playStamps(root: HTMLElement, total: number, show: (n: number) => void): () => void {
	const all = [...root.querySelectorAll<HTMLElement>('[data-stamp]')];
	// A hidden ancestor is a closed tab. The globe hides itself until the map file loads: it keeps its slot (item L, option B).
	const parts = stampOrder(all.map((el) => ({ box: el.getBoundingClientRect(), hidden: !!el.parentElement?.closest('[hidden]') }))).map((i) => all[i]);
	for (const p of parts) p.classList.add('stamp-wait');
	show(0); // Before the first frame, so the full total never flashes.

	const start = performance.now();
	let frame = 0;
	const count = (now: number) => {
		const k = Math.min(1, (now - start) / COUNT_MS);
		show(Math.round((1 - (1 - k) ** 3) * total));
		if (k < 1) frame = requestAnimationFrame(count);
	};
	frame = requestAnimationFrame(count);

	// The click player is made at the first click. A click is skipped when the sound is off or the audio does not run (sound.ts).
	let click: ReturnType<typeof clickPlayer> | null = null;
	const timers = parts.map((p, i) =>
		window.setTimeout(() => {
			p.classList.replace('stamp-wait', 'stamp-in');
			const ctx = audio();
			if (!ctx || ctx.state !== 'running') return;
			click ??= clickPlayer(ctx, ctx.destination);
			const gilt = p.hasAttribute('data-gilt');
			// The level is the level of the zoom ring click (ticks.ts), a little higher for gilt.
			click({ when: ctx.currentTime + 0.005, pitch: gilt ? 0.8 : 1, level: gilt ? 0.27 : 0.217, edge: 1, body: 1 });
		}, stampAt(i))
	);

	return () => {
		cancelAnimationFrame(frame);
		timers.forEach(clearTimeout);
		for (const p of parts) p.classList.remove('stamp-wait', 'stamp-in');
		show(total);
	};
}
