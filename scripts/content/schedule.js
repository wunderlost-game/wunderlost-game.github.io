import { CATEGORIES } from './validate.js';
import { FIVE_QUESTIONS_FROM, PLAN_AHEAD_DAYS, REUSE_AFTER_DAYS, levelsFor } from './rules.js';

/** @typedef {{ date: string, number: number, questions: string[] }} Day */
/** @typedef {import('./validate.js').Question} Question */

const DAY_MS = 86_400_000;
/** The fixed seed of the random picks: the same content always gives the same schedule. */
const SEED = 20261128;
/** Two questions are close when this part or more of all their answers is shared (Jaccard index). */
const CLOSE = 0.6;
/** A pick avoids questions that are close to a question of the same day or of the days less than this before. */
const APART_DAYS = 14;

/**
 * @param {string} date YYYY-MM-DD
 * @param {number} days
 */
export function addDays(date, days) {
	return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/**
 * The number of days from one date to a later date.
 * @param {string} from YYYY-MM-DD
 * @param {string} to YYYY-MM-DD
 */
export function daysBetween(from, to) {
	return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/**
 * Adds days to the schedule until the approved questions cannot fill another day, or until PLAN_AHEAD_DAYS after today.
 * Each new day has one question for each difficulty of levelsFor(date), in that order, from different categories.
 * It prefers the categories that were used least recently. In each category it picks at random from the pool:
 * the unused questions and the questions whose last day is REUSE_AFTER_DAYS or more days before.
 * It skips a question whose answers are CLOSE to a question of the same day or the last APART_DAYS days,
 * unless the category has no other question for that slot.
 * Today, the past days and the days that obey the rules stay the same. From the first future day with other
 * difficulties than levelsFor(date) (for example 3 questions on or after S), the schedule is planned again.
 * @param {{ schedule: Day[], questions: Question[], today: string, fiveFrom?: string }} input
 * @returns {{ schedule: Day[], added: Day[], unused: number, futureDays: number }}
 */
export function planSchedule({ schedule, questions, today, fiveFrom = FIVE_QUESTIONS_FROM }) {
	const difficultyOf = new Map(questions.map((q) => [q.id, q.difficulty]));
	const cut = schedule.findIndex(
		(day) =>
			day.date > today &&
			day.questions.map((id) => difficultyOf.get(id)).join() !== levelsFor(day.date, fiveFrom).join()
	);
	const kept = cut < 0 ? schedule : schedule.slice(0, cut);

	/** @type {Map<string, Question[]>} The approved questions of each category and difficulty, in id order. */
	const groups = new Map();
	for (const q of [...questions].sort((a, b) => a.id.localeCompare(b.id))) {
		if (q.status !== 'approved') continue;
		const key = `${q.category}:${q.difficulty}`;
		groups.set(key, [...(groups.get(key) ?? []), q]);
	}

	// The last date of each question, and the number of the last day of each category (0 means never).
	const categoryOf = new Map(questions.map((q) => [q.id, q.category]));
	/** @type {Map<string, string>} */
	const lastDate = new Map();
	/** @type {Map<string, number>} */
	const lastUsed = new Map();
	const use = (/** @type {Day} */ day) => {
		for (const id of day.questions) {
			lastDate.set(id, day.date);
			lastUsed.set(categoryOf.get(id) ?? '', day.number);
		}
	};
	kept.forEach(use);

	const answersOf = new Map(questions.map((q) => [q.id, new Set(q.answers)]));
	const close = (/** @type {string} */ a, /** @type {string} */ b) => {
		const [x, y] = [answersOf.get(a), answersOf.get(b)];
		if (!x || !y) return false;
		const shared = [...x].filter((code) => y.has(code)).length;
		return shared / (x.size + y.size - shared) >= CLOSE;
	};

	const next = cut >= 0 ? schedule[cut].date : kept.length ? addDays(kept[kept.length - 1].date, 1) : today;
	let date = next > today ? next : today;
	const first = schedule[0]?.date ?? date;
	/** @type {Day[]} */
	const added = [];

	while (date <= addDays(today, PLAN_AHEAD_DAYS)) {
		// A seed for each date: a later run that continues the schedule plans the same days.
		const random = seeded(SEED + daysBetween('2000-01-01', date));
		// A random category order, so that a tie does not always go to the same category.
		const order = [...CATEGORIES];
		for (let i = order.length - 1; i > 0; i--) {
			const j = Math.floor(random() * (i + 1));
			[order[i], order[j]] = [order[j], order[i]];
		}
		const pool = new Map(
			[...groups].map(([key, list]) => [
				key,
				list.filter((q) => {
					const last = lastDate.get(q.id);
					return !last || daysBetween(last, date) >= REUSE_AFTER_DAYS;
				})
			])
		);
		const levels = levelsFor(date, fiveFrom);
		const fits = (/** @type {string} */ c, /** @type {number} */ level) => pool.get(`${c}:${level}`) ?? [];
		const chosen = bestCategories(order, levels, (c, level) => fits(c, level).length > 0, lastUsed);
		if (!chosen) break;
		const recent = [...lastDate].filter(([, last]) => daysBetween(last, date) < APART_DAYS).map(([id]) => id);
		/** @type {string[]} */
		const ids = [];
		for (const [i, c] of chosen.entries()) {
			const list = fits(c, levels[i]);
			// A close question comes only when its category has no other question for this slot.
			const apart = list.filter((q) => ![...recent, ...ids].some((id) => close(q.id, id)));
			const from = apart.length ? apart : list;
			ids.push(from[Math.floor(random() * from.length)].id);
		}
		const day = { date, number: daysBetween(first, date) + 1, questions: ids };
		added.push(day);
		use(day);
		date = addDays(date, 1);
	}

	const result = [...kept, ...added];
	return {
		schedule: result,
		added,
		unused: [...groups.values()].flat().filter((q) => !lastDate.has(q.id)).length,
		futureDays: result.filter((day) => day.date > today).length
	};
}

/**
 * The categories for the questions of the next day, or null when no valid day is left.
 * Each question has a different category. The categories that were used least recently win.
 * When 2 choices are equal, the first in `order` wins.
 * @param {string[]} order The categories.
 * @param {number[]} levels The difficulty of each question.
 * @param {(category: string, level: number) => boolean} fits True when the category has a question of this difficulty.
 * @param {Map<string, number>} lastUsed
 * @returns {string[] | null}
 */
function bestCategories(order, levels, fits, lastUsed) {
	/** @type {string[] | null} */
	let best = null;
	let bestScore = Infinity;
	const walk = (/** @type {string[]} */ chosen, /** @type {number} */ score) => {
		// A score only goes up, so a part that is not better than the best can stop here.
		if (score >= bestScore) return;
		if (chosen.length === levels.length) {
			best = chosen;
			bestScore = score;
			return;
		}
		for (const c of order) {
			if (!chosen.includes(c) && fits(c, levels[chosen.length])) {
				walk([...chosen, c], score + (lastUsed.get(c) ?? 0));
			}
		}
	};
	walk([], 0);
	return best;
}

/**
 * Random numbers from 0 to 1 (mulberry32). The same seed always gives the same numbers.
 * @param {number} seed
 */
function seeded(seed) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}
