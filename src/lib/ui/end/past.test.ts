// The score screen of a past day (plan 2026-11-30-past-days): the day itself, without the parts of today.
import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import type { Puzzle } from '#lib/api/types';
import EndScreen from './EndScreen.svelte';

const puzzle: Puzzle = {
	date: '2026-11-29',
	number: 2,
	questions: [1, 2, 3].map((question) => ({
		question,
		category: 'food',
		difficulty: 1,
		prompt: `Pick ${question}`,
		reveal: {
			question,
			picks: [{ code: 'FRA', correct: true }],
			multiplier: 1,
			score: 40,
			answers: ['FRA'],
			note: '',
			source: 'https://example.org',
			asOf: null
		}
	}))
};

describe('the score screen of a past day', () => {
	it('shows the day, its rank and the rule for late days, and a way back to today', () => {
		const html = render(EndScreen, { props: { puzzle, past: true } }).body;
		expect(html).toContain('Puzzle #2');
		expect(html).toContain('Navigator');
		expect(html).toContain('They do not change your streak.');
		expect(html).toContain('Back to today');
	});

	it('does not show the share menu, the streak or the countdown of today', () => {
		const html = render(EndScreen, { props: { puzzle, past: true } }).body;
		expect(html).not.toContain('Share');
		expect(html).not.toContain('Streak');
		expect(html).not.toContain('The next puzzle starts in');
	});
});
