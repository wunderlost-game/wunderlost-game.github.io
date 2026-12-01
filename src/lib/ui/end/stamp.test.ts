// The order of the stamps on the score screen (E1, owner pick 2026-11-30).
import { describe, expect, it } from 'vitest';
import { stampOrder } from './stamp';

const part = (top: number, left: number, hidden = false, width = 100, height = 20) => ({ box: { top, left, width, height }, hidden });
/** A part with an empty box (0 × 0 at the top left of the screen). */
const empty = (hidden: boolean) => part(0, 0, hidden, 0, 0);

describe('stampOrder', () => {
	it('stamps the parts from the top of the screen down, then from the left', () => {
		expect(stampOrder([part(300, 0), part(100, 400), part(100, 20), part(200, 0)])).toEqual([2, 1, 3, 0]);
	});

	it('gives no slot to a part in a hidden tab of the right panel (item L, option B, 2026-12-01)', () => {
		// The card's rank, the hidden record tab, the share, the hidden calendar.
		expect(stampOrder([part(250, 1500), empty(true), part(300, 1500), empty(true)])).toEqual([0, 2]);
	});

	it('keeps the slot of a part with an empty box outside a hidden tab: the globe, before its map file loads, stamps first as in 0.8', () => {
		// The globe (empty, not in a tab), the card's rank, the hidden record tab, the share.
		expect(stampOrder([empty(false), part(250, 1500), empty(true), part(300, 1500)])).toEqual([0, 1, 3]);
	});
});
