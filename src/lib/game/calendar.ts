// C, the calendar of past days on the score screen (owner, 2026-11-30; plan 2026-11-30-past-days).
import type { Month } from '../api/types';
import { rankOf } from './end';

export type Cell = {
	date: string;
	day: number;
	/** none: no puzzle. missed: a past puzzle that the player did not finish. */
	kind: 'none' | 'future' | 'today' | 'played' | 'missed';
	/** The puzzle number, or null. */
	number: number | null;
	/** The player's total of a finished day, or null. */
	score: number | null;
	/** The index in RANKS of a finished day, for the colour of its outline. */
	rank: number | null;
};

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** The first day of the month of a date: "2026-12-01" for "2026-12-14". */
export const monthOf = (date: string) => `${date.slice(0, 7)}-01`;

/** The first day of the month `n` months after `month`. */
export function shiftMonth(month: string, n: number): string {
	const d = new Date(`${month}T00:00:00Z`);
	d.setUTCMonth(d.getUTCMonth() + n, 1);
	return iso(d);
}

/** "December 2026". */
export const monthTitle = (month: string) =>
	new Date(`${month}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** The cells of a month: null for the days before the 1st in its week (weeks start on Monday), then one cell for each day. */
export function monthCells(month: string, today: string, days: Month['days']): (Cell | null)[] {
	const first = new Date(`${month}T00:00:00Z`);
	const lead = (first.getUTCDay() + 6) % 7;
	const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
	const byDate = new Map(days.map((d) => [d.date, d]));
	const cells: (Cell | null)[] = Array(lead).fill(null);
	for (let day = 1; day <= count; day++) {
		const date = iso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day)));
		const found = byDate.get(date);
		const score = found?.score ?? null;
		const kind = date === today ? 'today' : date > today ? 'future' : !found ? 'none' : score === null ? 'missed' : 'played';
		// get_my_month gives no day after today, so a day to come has no number and no score.
		cells.push({ date, day, kind, number: found?.number ?? null, score, rank: score === null ? null : rankOf(score).index });
	}
	return cells;
}
