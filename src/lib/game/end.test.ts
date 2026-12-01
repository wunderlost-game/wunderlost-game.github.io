import { describe, it, expect } from 'vitest';
import type { Puzzle, Reveal } from '../api/types';
import { bandOf, betterThan, firstView, logEntries, numberWord, rankOf, voyageLegs } from './end';

describe('rankOf', () => {
	it.each([
		[-20, 'Deckhand', { name: 'Bosun', need: 80 }],
		[0, 'Deckhand', { name: 'Bosun', need: 60 }],
		[59, 'Deckhand', { name: 'Bosun', need: 1 }],
		[60, 'Bosun', { name: 'Navigator', need: 60 }],
		[195, 'Navigator', { name: 'Captain', need: 5 }],
		[299, 'Captain', { name: 'Admiral', need: 1 }],
		[300, 'Admiral', null],
		[600, 'Admiral', null]
	])('gives %i points the rank %s', (total, name, next) => {
		expect(rankOf(total)).toMatchObject({ name, next });
	});
});

describe('bandOf', () => {
	it.each([
		[-120, 0],
		[-100, 0],
		[-25, 1],
		[100, 4],
		[200, 6],
		[599, 13],
		[600, 13]
	])('puts %i points in band %i, as get_end_screen does', (total, band) => {
		expect(bandOf(total)).toBe(band);
	});
});

describe('betterThan', () => {
	it('is null when nobody else finished today', () => {
		expect(betterThan({ players: 1, below: 0 })).toBeNull();
	});

	it('is the share of the other players with a lower total', () => {
		expect(betterThan({ players: 3, below: 1 })).toBe(50);
		expect(betterThan({ players: 1285, below: 925 })).toBe(72);
	});

	it('never says 100 when another player has the same or a higher total', () => {
		expect(betterThan({ players: 301, below: 299 })).toBe(99);
	});
});

describe('firstView', () => {
	function memory() {
		const items = new Map<string, string>();
		return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
	}

	it('is true once for each date', () => {
		const store = memory();
		expect(firstView('2026-11-30', () => store)).toBe(true);
		expect(firstView('2026-11-30', () => store)).toBe(false);
		expect(firstView('2026-12-01', () => store)).toBe(true);
	});

	it('is false when the storage fails, so the screen shows at once', () => {
		expect(firstView('2026-11-30', () => { throw new Error('blocked'); })).toBe(false);
		const full = { getItem: () => null, setItem: () => { throw new Error('full'); } };
		expect(firstView('2026-11-30', () => full)).toBe(false);
	});
});

describe('voyageLegs (the score card, item I)', () => {
	it('names the answered questions as the legs of a voyage, in words', () => {
		expect(voyageLegs(5)).toBe('a voyage of five legs');
		expect(voyageLegs(3)).toBe('a voyage of three legs');
		expect(voyageLegs(1)).toBe('a voyage of one leg');
	});
});

describe('logEntries', () => {
	const reveal = (r: Partial<Reveal>): Reveal => ({
		question: 1, picks: [], multiplier: 1, score: 0, answers: [], note: '', source: '', asOf: null, ...r
	});
	const day: Puzzle = {
		date: '2026-11-30',
		number: 3,
		questions: [
			{
				question: 1, category: 'food', difficulty: 1, prompt: 'Pick the homes of these cheeses.',
				reveal: reveal({
					picks: [{ code: 'FRA', correct: true }, { code: 'DEU', correct: false }],
					score: 5, answers: ['FRA', 'ITA'], note: 'Brie is from France.'
				})
			},
			{ question: 2, category: 'sports', difficulty: 1, prompt: 'Not answered', reveal: null },
			{
				question: 3, category: 'flags', difficulty: 2, prompt: 'Pick these flags.',
				reveal: reveal({
					question: 3,
					picks: ['FRA', 'DEU', 'ITA', 'BRA'].map((code) => ({ code, correct: code !== 'BRA' })),
					multiplier: 0, score: -5, answers: ['FRA', 'DEU', 'ITA', 'JPN']
				})
			}
		]
	};

	it('gives one entry for each answered question, with names and the missed answers', () => {
		const [first, second] = logEntries(day);
		expect(first).toEqual({
			numeral: 'I', label: 'Food', prompt: 'Pick the homes of these cheeses.', multiplier: '', score: 5,
			picks: [{ code: 'FRA', name: 'France', correct: true }, { code: 'DEU', name: 'Germany', correct: false }],
			missed: [{ code: 'ITA', name: 'Italy' }],
			lost: false, note: 'Brie is from France.'
		});
		expect(second).toMatchObject({ numeral: 'III', label: 'Flags', multiplier: '×0', lost: true, missed: [{ code: 'JPN', name: 'Japan' }] });
	});
});

describe('numberWord (item J: the premise line)', () => {
	it('gives the number word, with a capital on request', () => {
		expect(numberWord(5)).toBe('five');
		expect(numberWord(5, true)).toBe('Five');
		expect(numberWord(3, true)).toBe('Three');
		expect(numberWord(12)).toBe('12');
	});
});

describe('firstView with two keys (item J: the start screen has its own key)', () => {
	it('keeps the key of the end screen when the start screen uses its key', () => {
		const data = new Map<string, string>();
		const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
		expect(firstView('2026-12-01', () => store, 'wunderlost-start-stamped')).toBe(true);
		expect(data.get('wunderlost-stamped')).toBeUndefined();
		expect(firstView('2026-12-01', () => store)).toBe(true);
		expect(firstView('2026-12-01', () => store, 'wunderlost-start-stamped')).toBe(false);
		expect(firstView('2026-12-01', () => store)).toBe(false);
	});
});
