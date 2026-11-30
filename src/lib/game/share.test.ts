import { describe, it, expect } from 'vitest';
import type { Puzzle, Reveal } from '../api/types';
import { resultLines, shareText, totalScore } from './share';

function reveal(question: number, results: boolean[], multiplier: number, score: number): Reveal {
	return {
		question,
		picks: results.map((correct, i) => ({ code: `C${i}`, correct })),
		multiplier,
		score,
		answers: [],
		note: '',
		source: '',
		asOf: null
	};
}

function puzzle(reveals: (Reveal | null)[], categories = ['sports', 'food', 'animals']): Puzzle {
	return {
		date: '2026-11-28',
		number: 12,
		questions: reveals.map((r, i) => ({
			question: i + 1,
			category: categories[i],
			difficulty: i + 1,
			prompt: `Question ${i + 1}`,
			reveal: r
		}))
	};
}

describe('shareText', () => {
	it('gives the title with the rank, a line of squares for each question, and the site', () => {
		const day = puzzle(
			[
				reveal(1, [true, true, true], 2, 60),
				reveal(2, [true, true, false], 1, 15),
				reveal(3, [true, true, true, true], 3, 120),
				reveal(4, [false], 1, -5),
				reveal(5, [true], 1, 10)
			],
			['sports', 'food', 'animals', 'nature', 'culture']
		);
		expect(shareText(day).split('\n')).toEqual([
			'Wunderlost #12 · 200 · Captain',
			'🟩🟩🟩 Sports ×2',
			'🟩🟩🟥 Food',
			'🟩🟩🟩🟩 Animals ×3',
			'🟥 Nature',
			'🟩 Culture',
			'wunderlost-game.github.io'
		]);
	});

	it('shows a lost gamble as ×0, and a total under 0 with a real minus sign', () => {
		const day = puzzle([
			reveal(1, [true, true, true, false], 0, -5),
			reveal(2, [false], 1, -5),
			reveal(3, [false], 1, -5)
		]);
		expect(shareText(day).split('\n')).toEqual([
			'Wunderlost #12 · −15 · Deckhand',
			'🟩🟩🟩🟥 Sports ×0',
			'🟥 Food',
			'🟥 Animals',
			'wunderlost-game.github.io'
		]);
	});
});

describe('totalScore and resultLines', () => {
	it('count only the answered questions', () => {
		const half = puzzle([reveal(1, [true], 1, 10), null, null, null, null]);
		expect(totalScore(half)).toBe(10);
		expect(resultLines(half)).toEqual([{ label: 'Sports', marks: '✓', multiplier: '', score: 10 }]);
	});
});
