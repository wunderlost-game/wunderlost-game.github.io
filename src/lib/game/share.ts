import type { Puzzle } from '../api/types';
import { category } from './categories';
import { rankOf } from './end';
import { formatScore } from './score';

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

/** D1 (owner pick, 2026-11-30): the title with the rank, a green or red square for each pick, and the site. */
export function shareText(puzzle: Puzzle): string {
	const total = totalScore(puzzle);
	const lines = puzzle.questions.flatMap((q) => {
		if (!q.reveal) return [];
		const squares = q.reveal.picks.map((p) => (p.correct ? '🟩' : '🟥')).join('');
		const multiplier = q.reveal.multiplier === 1 ? '' : ` ×${q.reveal.multiplier}`;
		return [`${squares} ${category(q.category).short}${multiplier}`];
	});
	return [`Wunderlost #${puzzle.number} · ${formatScore(total)} · ${rankOf(total).name}`, ...lines, SITE].join('\n');
}
