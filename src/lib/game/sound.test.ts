import { describe, it, expect } from 'vitest';
import { REVEAL_LEAD, REVEAL_STEP, SCORE_MS, TURN_MS, pickCue, revealAt, revealCues } from './sound';

const picks = (...results: boolean[]) => results.map((correct, i) => ({ code: `C${i}`, correct }));

describe('pickCue', () => {
	it('gives place for a new pick, remove for a removed pick, and nothing for no change', () => {
		expect(pickCue([], ['FRA'])).toBe('place');
		expect(pickCue(['FRA', 'DEU'], ['DEU'])).toBe('remove');
		// A 5th tap when the 4 slots are full changes nothing.
		expect(pickCue(['FRA', 'DEU', 'ITA', 'ESP'], ['FRA', 'DEU', 'ITA', 'ESP'])).toBeNull();
	});
});

describe('revealAt', () => {
	it('gives the globe time to turn to each pick before its seal stamps (owner decision, 2026-11-28)', () => {
		// The globe starts to turn TURN_MS before each step. The old reveal had 250 ms before the first step and 300 ms for each step.
		expect(revealAt(0) - TURN_MS).toBeGreaterThanOrEqual(250);
		expect(REVEAL_STEP - TURN_MS).toBeGreaterThanOrEqual(300);
		// Approximately 0.8 s for each step.
		expect(REVEAL_STEP).toBeGreaterThanOrEqual(700);
		expect(REVEAL_STEP).toBeLessThanOrEqual(900);
	});
});

describe('revealCues', () => {
	it('gives a cue for each pick in order, at the time its pin changes on the map', () => {
		expect(revealCues({ picks: picks(true, false, true), multiplier: 1 })).toEqual([
			{ cue: 'right', at: revealAt(0), step: 0 },
			{ cue: 'wrong', at: revealAt(1), step: 1 },
			{ cue: 'right', at: revealAt(2), step: 2 }
		]);
		expect(revealAt(2)).toBe(REVEAL_LEAD + 2 * REVEAL_STEP);
	});

	it('adds the bonus cue when the score stops, only for a ×2 or ×3', () => {
		expect(revealCues({ picks: picks(true, true, true), multiplier: 2 }).at(-1)).toEqual({
			cue: 'bonus',
			at: revealAt(3) + SCORE_MS,
			step: 3
		});
		expect(revealCues({ picks: picks(true, true, true, false), multiplier: 0 }).map((c) => c.cue)).toEqual([
			'right',
			'right',
			'right',
			'wrong'
		]);
	});
});
