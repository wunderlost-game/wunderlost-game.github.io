import { describe, it, expect } from 'vitest';
import { answeredLine, streakLine } from './start';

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

describe('answeredLine', () => {
	it('says how many questions the player answered', () => {
		expect(answeredLine(2, 5)).toBe('You answered 2 of 5 questions.');
	});
	it('gives null for no answers', () => {
		expect(answeredLine(0, 5)).toBeNull();
	});
});
