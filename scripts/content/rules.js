/**
 * The rules of a puzzle day. The owner can change each value.
 * The SQL function public.start_practice has its own copy of LEVELS.
 */

/** S: the first day with 5 questions. Days before S keep their 3 questions. The release step sets this date. */
export const FIVE_QUESTIONS_FROM = '2026-11-30';

/** The difficulty of each question of a day, in question order. Each question has a different category. */
export const LEVELS_BEFORE_S = [1, 2, 3];
export const LEVELS = [1, 1, 2, 2, 3];

/** A question goes back into the pool on the day that is this many days after the last day that used it. */
export const REUSE_AFTER_DAYS = 92;

/** The schedule stops at this many days after today. Without this limit, old questions can fill days without end. */
export const PLAN_AHEAD_DAYS = 92;

/**
 * The difficulties of the questions of the day.
 * @param {string} date YYYY-MM-DD
 * @param {string} [fiveFrom] S
 */
export function levelsFor(date, fiveFrom = FIVE_QUESTIONS_FROM) {
	return date < fiveFrom ? LEVELS_BEFORE_S : LEVELS;
}
