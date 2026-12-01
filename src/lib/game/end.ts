// The rules of the end screen (owner picks of 2026-11-30 on the "Voyage's End" page; plan 2026-11-30-end-screen).
import type { EndScreen, Puzzle } from '../api/types';
import { category } from './categories';
import { countries } from './countries';

/** B1 "Ship": the ranks of a day, and the lowest day total of each rank. */
export const RANKS = ['Deckhand', 'Bosun', 'Navigator', 'Captain', 'Admiral'] as const;
export const RANK_FROM = [0, 60, 120, 200, 300] as const;

export type Rank = { name: string; index: number; next: { name: string; need: number } | null };

/** The rank of a day total, and the points to the next rank. A total under 0 is a Deckhand. */
export function rankOf(total: number): Rank {
	let index = 0;
	while (index + 1 < RANK_FROM.length && total >= RANK_FROM[index + 1]) index++;
	const next = index + 1 < RANKS.length ? { name: RANKS[index + 1], need: RANK_FROM[index + 1] - total } : null;
	return { name: RANKS[index], index, next };
}

/** F2: a day is −100 to 600 points, in 14 bands of 50 points. The last band also holds 600. get_end_screen uses the same rule. */
export const BAND_FROM = -100;
export const BAND_SIZE = 50;
export const BAND_COUNT = 14;

export function bandOf(total: number): number {
	return Math.min(BAND_COUNT - 1, Math.max(0, Math.floor((total - BAND_FROM) / BAND_SIZE)));
}

/** The percentage of the other players today with a lower total. Null when nobody else finished today. */
export function betterThan(end: Pick<EndScreen, 'players' | 'below'>): number | null {
	return end.players < 2 ? null : Math.floor((100 * end.below) / (end.players - 1));
}

const STAMP_KEY = 'wunderlost-stamped';

/**
 * E1: true on the first call for `date` in this browser, so the screen stamps in once a day.
 * False when the storage fails: then the screen shows at once.
 */
export function firstView(date: string, storage: () => Pick<Storage, 'getItem' | 'setItem'>, key = STAMP_KEY): boolean {
	try {
		const store = storage();
		if (store.getItem(key) === date) return false;
		store.setItem(key, date);
		return true;
	} catch {
		return false;
	}
}

const names = new Map(countries.map((c) => [c.code, c.name]));
const nameOf = (code: string) => names.get(code) ?? code;
/** The numeral of each question, as in the logbook and on the buttons of the globe. */
export const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];
/** The number word of `n`: "five", or "Five" with `capital`. */
export const numberWord = (n: number, capital = false) => {
	const word = WORDS[n] ?? String(n);
	return capital ? word[0].toUpperCase() + word.slice(1) : word;
};
/** "a voyage of five legs": the answered questions are the legs of the voyage, on the score card (item I). */
export const voyageLegs = (n: number) => `a voyage of ${numberWord(n)} leg${n === 1 ? '' : 's'}`;

export type LogEntry = {
	numeral: string;
	label: string;
	prompt: string;
	/** '', '×2', '×3', or '×0' for a lost gamble. */
	multiplier: string;
	score: number;
	picks: { code: string; name: string; correct: boolean }[];
	missed: { code: string; name: string }[];
	lost: boolean;
	note: string;
};

/** C1: one logbook entry for each answered question, in question order. The numeral is the question number. */
export function logEntries(puzzle: Puzzle): LogEntry[] {
	return puzzle.questions.flatMap((q) => {
		if (!q.reveal) return [];
		const { picks, multiplier, score, answers, note } = q.reveal;
		const picked = new Set(picks.map((p) => p.code));
		return [
			{
				numeral: NUMERALS[q.question - 1] ?? String(q.question),
				label: category(q.category).short,
				prompt: q.prompt,
				multiplier: multiplier === 1 ? '' : `×${multiplier}`,
				score,
				picks: picks.map((p) => ({ code: p.code, name: nameOf(p.code), correct: p.correct })),
				missed: answers.filter((code) => !picked.has(code)).map((code) => ({ code, name: nameOf(code) })),
				lost: multiplier === 0,
				note
			}
		];
	});
}
