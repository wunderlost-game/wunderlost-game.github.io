import { describe, it, expect } from 'vitest';
import type { Puzzle, Reveal } from '../api/types';
import { readResult, resultLines, resultLink, shareTitle, totalScore } from './share';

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

const five = () =>
	puzzle(
		[
			reveal(1, [true, true, true], 2, 60),
			reveal(2, [true, true, false], 1, 15),
			reveal(3, [true, true, true, true], 3, 120),
			reveal(4, [false], 1, -5),
			reveal(5, [true], 1, 10)
		],
		['sports', 'food', 'animals', 'nature', 'culture']
	);
const lost = () => puzzle([reveal(1, [true, true, true, false], 0, -5), reveal(2, [false], 1, -5), reveal(3, [false], 1, -5)]);

describe('shareTitle', () => {
	it('gives the number, the score and the rank', () => {
		expect(shareTitle(five())).toBe('Wunderlost #12 · 200 · Captain');
	});

	it('shows a total under 0 with a real minus sign', () => {
		expect(shareTitle(lost())).toBe('Wunderlost #12 · −15 · Deckhand');
	});
});

describe('resultLink (owner pick B, 2026-11-30)', () => {
	it('holds the day, the number, the score and a part for each question', () => {
		expect(resultLink(five())).toBe('https://wunderlost-game.github.io/r?d=2026-11-28&n=12&s=200&q=sports111x2.food110.animals1111x3.nature0.culture1');
	});

	it('holds a lost gamble as x0 and a score under 0, and leaves out a question with no answer', () => {
		expect(resultLink(lost())).toBe('https://wunderlost-game.github.io/r?d=2026-11-28&n=12&s=-15&q=sports1110x0.food0.animals0');
		expect(resultLink(puzzle([reveal(1, [true], 1, 10), null, null]))).toBe('https://wunderlost-game.github.io/r?d=2026-11-28&n=12&s=10&q=sports1');
	});

	it('has only characters that a chat app keeps in a link', () => {
		expect(resultLink(five())).toMatch(/^https:\/\/[a-z.-]+\/r\?[A-Za-z0-9=&.-]+$/);
	});
});

describe('readResult', () => {
	const query = (link: string) => new URL(link).search;

	it('reads the result of a result link', () => {
		expect(readResult(query(resultLink(five())))).toEqual({
			date: '2026-11-28',
			number: 12,
			score: 200,
			lines: [
				{ category: 'sports', marks: [true, true, true], multiplier: 2 },
				{ category: 'food', marks: [true, true, false], multiplier: 1 },
				{ category: 'animals', marks: [true, true, true, true], multiplier: 3 },
				{ category: 'nature', marks: [false], multiplier: 1 },
				{ category: 'culture', marks: [true], multiplier: 1 }
			]
		});
		expect(readResult(query(resultLink(lost())))).toMatchObject({ score: -15, lines: [{ category: 'sports', multiplier: 0 }, {}, {}] });
	});

	it.each([
		['no query', ''],
		['no questions', '?d=2026-11-28&n=12&s=200'],
		['no date', '?n=12&s=200&q=sports1'],
		['a date that does not exist', '?d=2026-02-30&n=12&s=200&q=sports1'],
		['number 0', '?d=2026-11-28&n=0&s=200&q=sports1'],
		['a number that is not a number', '?d=2026-11-28&n=1e3&s=200&q=sports1'],
		['a score that is not a number', '?d=2026-11-28&n=12&s=lots&q=sports1'],
		['a score with too many digits', '?d=2026-11-28&n=12&s=1234567&q=sports1'],
		['a score of minus zero', '?d=2026-11-28&n=12&s=-0&q=sports1'],
		['a score with zeros in front', '?d=2026-11-28&n=12&s=0040&q=sports1'],
		['a category that the game does not have', '?d=2026-11-28&n=12&s=200&q=cheese1'],
		['markup in the place of a category', '?d=2026-11-28&n=12&s=200&q=%3Cb%3Esports1'],
		['more picks than a question can have', '?d=2026-11-28&n=12&s=200&q=sports11111'],
		['a question with no picks', '?d=2026-11-28&n=12&s=200&q=sports'],
		['a multiplier that the game does not have', '?d=2026-11-28&n=12&s=200&q=sports111x5'],
		['more questions than a day has', '?d=2026-11-28&n=12&s=200&q=sports1.food1.flags1.music1.tech1.nature1']
	])('gives null for %s', (_name, search) => {
		expect(readResult(search)).toBeNull();
	});
});

describe('totalScore and resultLines', () => {
	it('count only the answered questions', () => {
		const half = puzzle([reveal(1, [true], 1, 10), null, null, null, null]);
		expect(totalScore(half)).toBe(10);
		expect(resultLines(half)).toEqual([{ label: 'Sports', marks: '✓', multiplier: '', score: 10 }]);
	});
});
