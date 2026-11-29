import { describe, it, expect } from 'vitest';
import { addDays, planSchedule } from './schedule.js';
import { PLAN_AHEAD_DAYS } from './rules.js';
import { CATEGORIES } from './validate.js';

/**
 * @param {string} category
 * @param {number} difficulty
 * @param {string} [status]
 */
function question(category, difficulty, status = 'approved') {
	return {
		id: `${category}-${difficulty}`,
		category,
		difficulty,
		prompt: `${category} ${difficulty}`,
		answers: ['FRA', 'DEU', 'ITA', 'ESP'],
		note: '',
		source: 'https://example.org',
		asOf: '2026-11-27',
		status
	};
}

/** One approved question for each category and difficulty: enough for one day per category. */
const all = CATEGORIES.flatMap((category) => [1, 2, 3].map((d) => question(category, d)));
const byId = new Map(all.map((q) => [q.id, q]));
/** @param {{ questions: string[] }} day */
const categories = (day) => day.questions.map((id) => byId.get(id)?.category);
const today = '2026-12-01';
/** A switch date S far in the future: every day has 3 questions. */
const LATER = '2100-01-01';
/** @param {{ questions: string[] }} day */
const levels = (day) => day.questions.map((id) => byId.get(id)?.difficulty);

describe('addDays', () => {
	it('adds days across the end of a month and a year', () => {
		expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
	});
});

describe('planSchedule', () => {
	it('fills one day for each 3 questions while it can', () => {
		const { added, unused } = planSchedule({ schedule: [], questions: all, today, fiveFrom: LATER });
		expect(added).toHaveLength(CATEGORIES.length);
		expect(unused).toBe(0);
	});

	it('gives each day 3 different categories, with difficulty 1, 2 and 3 in that order', () => {
		const { added } = planSchedule({ schedule: [], questions: all, today, fiveFrom: LATER });
		expect(added).not.toEqual([]);
		for (const day of added) {
			expect(new Set(categories(day)).size).toBe(3);
			expect(day.questions.map((id) => byId.get(id)?.difficulty)).toEqual([1, 2, 3]);
		}
	});

	it('never uses a question twice within 92 days, including questions already in the schedule', () => {
		const schedule = [{ date: today, number: 1, questions: ['food-1', 'animals-2', 'sports-3'] }];
		const { schedule: result } = planSchedule({ schedule, questions: all, today, fiveFrom: LATER });
		const ids = result.flatMap((day) => day.questions);
		expect(result.length).toBeGreaterThan(1);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('uses only approved questions', () => {
		const questions = all.map((q) => (q.id === 'food-1' ? { ...q, status: 'draft' } : q));
		const ids = planSchedule({ schedule: [], questions, today, fiveFrom: LATER }).added.flatMap((d) => d.questions);
		expect(ids).not.toEqual([]);
		expect(ids).not.toContain('food-1');
	});

	it('starts today with number 1 when the schedule is empty', () => {
		const { added } = planSchedule({ schedule: [], questions: all, today, fiveFrom: LATER });
		expect(added.slice(0, 2).map((d) => [d.date, d.number])).toEqual([
			['2026-12-01', 1],
			['2026-12-02', 2]
		]);
	});

	it('continues the day after the last scheduled day', () => {
		const schedule = [
			{ date: '2026-12-01', number: 1, questions: ['food-1', 'animals-2', 'sports-3'] },
			{ date: '2026-12-02', number: 2, questions: ['nature-1', 'culture-2', 'landmarks-3'] }
		];
		const { added } = planSchedule({ schedule, questions: all, today, fiveFrom: LATER });
		expect(added[0]).toMatchObject({ date: '2026-12-03', number: 3 });
	});

	it('starts today after a gap, and numbers each day from the first puzzle', () => {
		const schedule = [{ date: '2026-11-20', number: 1, questions: ['food-1', 'animals-2', 'sports-3'] }];
		const { added } = planSchedule({ schedule, questions: all, today, fiveFrom: LATER });
		expect(added[0]).toMatchObject({ date: '2026-12-01', number: 12 });
	});

	it('prefers the categories that were used least recently', () => {
		const schedule = [
			{ date: today, number: 1, questions: ['food-1', 'animals-2', 'sports-3'] },
			{ date: addDays(today, 1), number: 2, questions: ['nature-1', 'culture-2', 'landmarks-3'] }
		];
		const { added } = planSchedule({ schedule, questions: all, today, fiveFrom: LATER });
		expect(added).not.toEqual([]);
		expect(new Set(categories(added[0]))).toEqual(new Set(['flags', 'music', 'tech']));
	});

	it('stops when the approved questions cannot fill a day', () => {
		const questions = all.filter((q) => q.category === 'food' || q.category === 'animals');
		const { added, unused } = planSchedule({ schedule: [], questions, today, fiveFrom: LATER });
		expect(added).toEqual([]);
		expect(unused).toBe(6);
	});

	it('counts the days after today that have a puzzle', () => {
		const { futureDays } = planSchedule({ schedule: [], questions: all, today, fiveFrom: LATER });
		expect(futureDays).toBe(CATEGORIES.length - 1);
	});

	it('keeps a question at least 14 days from a question with almost the same answers, when the category has another one', () => {
		// Each question has its own answers. Each category also has a "twin" at difficulty 1 with the answers of animals-1, which is on today's day.
		const own = all.map((q, i) => ({ ...q, answers: [`A${i}`, `B${i}`, `C${i}`] }));
		const twinAnswers = own.find((q) => q.id === 'animals-1')?.answers;
		const twins = CATEGORIES.filter((c) => c !== 'animals').map((c) => ({
			...question(c, 1),
			id: `${c}-1-twin`,
			answers: twinAnswers
		}));
		const schedule = [{ date: today, number: 1, questions: ['animals-1', 'culture-2', 'sports-3'] }];
		const { added } = planSchedule({ schedule, questions: [...own, ...twins], today, fiveFrom: LATER });
		const firstEasy = new Map();
		for (const day of added) {
			const id = day.questions[0];
			const category = id.split('-')[0];
			if (!firstEasy.has(category)) firstEasy.set(category, { id, date: day.date });
		}
		const early = [...firstEasy.values()].filter((pick) => pick.date < addDays(today, 14));
		expect(early.length).toBeGreaterThan(3);
		for (const pick of early) expect(pick.id).not.toMatch(/-twin$/);
	});
});

describe('planSchedule from the switch date S', () => {
	it('gives each day from S on 5 questions from 5 different categories, with difficulty 1, 1, 2, 2 and 3', () => {
		const { added } = planSchedule({ schedule: [], questions: all, today, fiveFrom: today });
		// 9 questions of difficulty 1 and of difficulty 2: 4 days use 8 of each.
		expect(added).toHaveLength(4);
		for (const day of added) {
			expect(new Set(categories(day)).size).toBe(5);
			expect(levels(day)).toEqual([1, 1, 2, 2, 3]);
		}
	});

	it('gives the new days before S 3 questions', () => {
		const { added } = planSchedule({ schedule: [], questions: all, today, fiveFrom: addDays(today, 2) });
		expect(added.map((day) => levels(day))).toEqual([
			[1, 2, 3],
			[1, 2, 3],
			[1, 1, 2, 2, 3],
			[1, 1, 2, 2, 3],
			[1, 1, 2, 2, 3]
		]);
	});

	const old = [
		{ date: addDays(today, -1), number: 1, questions: ['food-1', 'animals-2', 'sports-3'] },
		{ date: today, number: 2, questions: ['nature-1', 'culture-2', 'landmarks-3'] },
		{ date: addDays(today, 1), number: 3, questions: ['flags-1', 'music-2', 'tech-3'] },
		{ date: addDays(today, 2), number: 4, questions: ['animals-1', 'sports-2', 'food-3'] },
		{ date: addDays(today, 3), number: 5, questions: ['culture-1', 'landmarks-2', 'nature-3'] }
	];

	it('keeps the days before S, and plans the future days from S on again with 5 questions', () => {
		const { schedule } = planSchedule({ schedule: old, questions: all, today, fiveFrom: addDays(today, 2) });
		expect(schedule.slice(0, 3)).toEqual(old.slice(0, 3));
		expect(schedule[3]).toMatchObject({ date: addDays(today, 2), number: 4 });
		expect(schedule.slice(3).map((day) => day.questions.length)).not.toEqual([]);
		expect(schedule.slice(3).every((day) => day.questions.length === 5)).toBe(true);
	});

	it('never changes today or a past day, also when S is not in the future', () => {
		const { schedule } = planSchedule({ schedule: old, questions: all, today, fiveFrom: addDays(today, -1) });
		expect(schedule.slice(0, 2)).toEqual(old.slice(0, 2));
		expect(schedule[2]).toMatchObject({ date: addDays(today, 1), number: 3 });
		expect(schedule[2].questions).toHaveLength(5);
	});
});

describe('planSchedule with old questions', () => {
	it('puts a question back in the pool 92 or more days after the last day that used it', () => {
		const questions = ['food-1', 'nature-1', 'animals-2', 'sports-3'].map((id) => byId.get(id));
		/** @param {number} days */
		const plan = (days) => {
			const schedule = [
				{ date: addDays(today, -days), number: 1, questions: ['nature-1', 'animals-2', 'sports-3'] }
			];
			return planSchedule({ schedule, questions, today, fiveFrom: LATER }).added;
		};
		expect(plan(92).map((day) => day.questions)).toEqual([['food-1', 'animals-2', 'sports-3']]);
		expect(plan(91)).toEqual([]);
	});

	// Each question of `all` has a twin that no day used. The 9 August days used all of `all`.
	const twins = all.map((q) => ({ ...q, id: `${q.id}-new`, prompt: `${q.prompt} new` }));
	const august = CATEGORIES.map((_, i) => ({
		date: addDays('2026-08-01', i),
		number: i + 1,
		questions: [1, 2, 3].map((d, j) => `${CATEGORIES[(i + j) % CATEGORIES.length]}-${d}`)
	}));
	const input = { schedule: august, questions: [...all, ...twins], today, fiveFrom: today };

	it('picks at random, so an old question and an unused question have the same chance', () => {
		const { added } = planSchedule(input);
		// The August questions are back in the pool. A pick had a choice when no earlier new day used its twin.
		const picked = new Set();
		let oldFirst = 0;
		let newFirst = 0;
		for (const day of added) {
			for (const id of day.questions) {
				if (id.endsWith('-new') && !picked.has(id.slice(0, -4))) newFirst++;
				if (!id.endsWith('-new') && !picked.has(`${id}-new`)) oldFirst++;
			}
			for (const id of day.questions) picked.add(id);
		}
		expect(oldFirst).toBeGreaterThan(0);
		expect(newFirst).toBeGreaterThan(0);
	});

	it('gives the same schedule each time for the same content', () => {
		const first = planSchedule(input);
		expect(first.added.length).toBeGreaterThan(0);
		expect(planSchedule(input)).toEqual(first);
		expect(planSchedule({ ...input, schedule: first.schedule }).schedule).toEqual(first.schedule);
	});

	// 15 questions for each category and difficulty.
	const many = all.flatMap((q) =>
		Array.from({ length: 15 }, (_, i) => ({ ...q, id: `${q.id}-${i}`, prompt: `${q.prompt} ${i}` }))
	);

	it('plans the same days when a later run continues the schedule', () => {
		const whole = planSchedule({ schedule: [], questions: many, today, fiveFrom: today }).schedule;
		expect(whole.length).toBeGreaterThan(20);
		const later = planSchedule({ schedule: whole.slice(0, 10), questions: many, today: whole[9].date, fiveFrom: today });
		expect(later.schedule.slice(0, whole.length)).toEqual(whole);
	});

	it('gives the hardest question to each category on some days', () => {
		const { added } = planSchedule({ schedule: [], questions: many, today, fiveFrom: today });
		const categoryOf = new Map(many.map((q) => [q.id, q.category]));
		// The first 27 days, while every category has questions of each difficulty.
		const hardest = added.slice(0, 27).map((day) => categoryOf.get(day.questions[4]));
		expect(new Set(hardest).size).toBe(CATEGORIES.length);
	});

	it('plans a future day again when its difficulties do not match the rules', () => {
		const wrong = { date: addDays(today, 1), number: 2, questions: ['nature-2', 'culture-1', 'landmarks-3'] };
		const schedule = [{ date: today, number: 1, questions: ['food-1', 'animals-2', 'sports-3'] }, wrong];
		const result = planSchedule({ schedule, questions: all, today, fiveFrom: LATER }).schedule;
		expect(result[0]).toEqual(schedule[0]);
		expect(result[1].date).toBe(wrong.date);
		expect(levels(result[1])).toEqual([1, 2, 3]);
	});

	it('plans no day after PLAN_AHEAD_DAYS days from today, also when old questions can fill every day', () => {
		// 15 questions for each category and difficulty are enough to reuse questions without end.
		const { added } = planSchedule({ schedule: [], questions: many, today, fiveFrom: LATER });
		expect(added).toHaveLength(PLAN_AHEAD_DAYS + 1);
		expect(added[added.length - 1].date).toBe(addDays(today, PLAN_AHEAD_DAYS));
	});
});
