import type { Puzzle } from '../api/types';
import { categories, category } from './categories';
import { NUMERALS, rankOf } from './end';
import { MAX_PICKS } from './picks';
import { formatScore } from './score';
import { dayParam } from './time';

export const SITE = 'wunderlost-game.github.io';

export type ResultLine = { label: string; marks: string; multiplier: string; score: number };

/** One line for each answered question, in question order. */
export function resultLines(puzzle: Puzzle): ResultLine[] {
	return puzzle.questions.flatMap((q) => {
		if (!q.reveal) return [];
		const { picks, multiplier, score } = q.reveal;
		return [
			{
				label: category(q.category).short,
				marks: picks.map((p) => (p.correct ? '✓' : '✗')).join(''),
				multiplier: multiplier === 1 ? '' : `×${multiplier}`,
				score
			}
		];
	});
}

/** The sum of the scores of the answered questions. */
export function totalScore(puzzle: Puzzle): number {
	return puzzle.questions.reduce((sum, q) => sum + (q.reveal?.score ?? 0), 0);
}

/** The title of a shared result: the number, the score and the rank. */
export function shareTitle(puzzle: Puzzle): string {
	const total = totalScore(puzzle);
	return `Wunderlost #${puzzle.number} · ${formatScore(total)} · ${rankOf(total).name}`;
}

/** The result of a day, as a result link holds it: no country names, so the link does not give the answers away. */
export type SharedResult = {
	date: string;
	number: number;
	score: number;
	lines: { category: string; marks: boolean[]; multiplier: number }[];
};

/**
 * B (owner pick, 2026-11-30): the link to the result page of this day. The site has no server, so the link holds the result
 * itself: `q` has a part for each answered question, with the category, 1 or 0 for each pick, and `x` with the multiplier
 * when it is not 1. Only letters, digits and `= & . -`, which every chat app keeps in a link.
 */
export function resultLink(puzzle: Puzzle): string {
	const parts = puzzle.questions.flatMap((q) => {
		if (!q.reveal) return [];
		const marks = q.reveal.picks.map((p) => (p.correct ? 1 : 0)).join('');
		return [`${q.category}${marks}${q.reveal.multiplier === 1 ? '' : `x${q.reveal.multiplier}`}`];
	});
	return `https://${SITE}/r?d=${puzzle.date}&n=${puzzle.number}&s=${totalScore(puzzle)}&q=${parts.join('.')}`;
}

const PART = new RegExp(`^([a-z]+)([01]{1,${MAX_PICKS}})(?:x([023]))?$`);

/**
 * The result in the query of a result link. Null when a part is missing or is not a possible result. Anyone can write a link, so
 * the page shows the score and the number as the link gives them: the site has no server to check them.
 */
export function readResult(search: string): SharedResult | null {
	const query = new URLSearchParams(search);
	const date = dayParam(query.get('d'));
	const [number, score] = [query.get('n') ?? '', query.get('s') ?? ''];
	const parts = (query.get('q') ?? '').split('.');
	if (!date || !/^[1-9]\d{0,4}$/.test(number) || !/^(0|-?[1-9]\d{0,3})$/.test(score) || parts.length > NUMERALS.length) return null;
	const lines = [];
	for (const part of parts) {
		const [, id, marks, multiplier = '1'] = PART.exec(part) ?? [];
		if (!id || !categories.some((c) => c.id === id)) return null;
		lines.push({ category: id, marks: [...marks].map((m) => m === '1'), multiplier: Number(multiplier) });
	}
	return { date, number: Number(number), score: Number(score), lines };
}
