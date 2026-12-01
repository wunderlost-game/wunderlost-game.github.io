import { describe, it, expect } from 'vitest';
import { newPlayer, premise, spinSpeed, startLon, streakLine } from './start';

describe('streakLine', () => {
	it('shows the streak and the best streak', () => {
		expect(streakLine({ finished: 9, currentStreak: 3, bestStreak: 5 })).toBe('Streak 3 · Best 5');
	});
	it('shows a streak of 0 when the best streak is more than 0', () => {
		expect(streakLine({ finished: 9, currentStreak: 0, bestStreak: 5 })).toBe('Streak 0 · Best 5');
	});
	it('gives null for no stats', () => {
		expect(streakLine(null)).toBeNull();
	});
	it('gives null for a best streak of 0', () => {
		expect(streakLine({ finished: 0, currentStreak: 0, bestStreak: 0 })).toBeNull();
	});
});

describe('startLon (M4: a new start longitude each day)', () => {
	it('gives (number × 137.508) mod 360 − 180', () => {
		expect(startLon(1)).toBeCloseTo(-42.492, 6);
		expect(startLon(2)).toBeCloseTo(95.016, 6);
		expect(startLon(100)).toBeCloseTo(-109.2, 6);
	});
	it('stays from −180 to 180', () => {
		for (let n = 1; n <= 400; n++) {
			expect(startLon(n), String(n)).toBeGreaterThanOrEqual(-180);
			expect(startLon(n), String(n)).toBeLessThan(180);
		}
	});
});

describe('spinSpeed (M2: the spin-down of the start globe)', () => {
	// The spec says "under 7 at 2 s", but its formula 6 + 120 e^(−t / 0.42) gives 7.03 at 2 s. The formula is the design of the chooser.
	it('starts at 126° a second and slows to the turn of 6° a second in approximately 2 s', () => {
		expect(spinSpeed(0)).toBeCloseTo(126, 9);
		expect(spinSpeed(2)).toBeCloseTo(7.03, 2);
		expect(spinSpeed(2.1)).toBeLessThan(7);
		expect(spinSpeed(2.1)).toBeGreaterThan(6);
		expect(spinSpeed(0.5)).toBeLessThan(spinSpeed(0.25));
	});
});

describe('newPlayer and premise (H1: one "How to play" line for a new player)', () => {
	const stats = { finished: 9, currentStreak: 3, bestStreak: 5 };
	it('is a new player with no streak and no answer today', () => {
		expect(newPlayer(null, 0)).toBe(true);
		expect(newPlayer({ finished: 0, currentStreak: 0, bestStreak: 0 }, 0)).toBe(true);
	});
	it('is not a new player with a streak, or with one answer today', () => {
		expect(newPlayer(stats, 0)).toBe(false);
		expect(newPlayer(null, 1)).toBe(false);
	});
	it('says the premise with the number of questions in words', () => {
		expect(premise(5)).toBe('Find the countries on the globe. Five questions a day.');
		expect(premise(3)).toBe('Find the countries on the globe. Three questions a day.');
	});
});
