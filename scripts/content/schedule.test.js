import { describe, it, expect } from 'vitest';
import { addDays, planSchedule } from './schedule.js';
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

describe('addDays', () => {
	it('adds days across the end of a month and a year', () => {
		expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
	});
});

describe('planSchedule', () => {
	it('fills one day for each 3 questions while it can', () => {
		const { added, unused } = planSchedule({ schedule: [], questions: all, today });
		expect(added).toHaveLength(CATEGORIES.length);
		expect(unused).toBe(0);
	});

	it('gives each day 3 different categories, with difficulty 1, 2 and 3 in that order', () => {
		const { added } = planSchedule({ schedule: [], questions: all, today });
		expect(added).not.toEqual([]);
		for (const day of added) {
			expect(new Set(categories(day)).size).toBe(3);
			expect(day.questions.map((id) => byId.get(id)?.difficulty)).toEqual([1, 2, 3]);
		}
	});

	it('never uses a question twice, including questions already in the schedule', () => {
		const schedule = [{ date: today, number: 1, questions: ['food-1', 'animals-2', 'sports-3'] }];
		const { schedule: result } = planSchedule({ schedule, questions: all, today });
		const ids = result.flatMap((day) => day.questions);
		expect(result.length).toBeGreaterThan(1);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('uses only approved questions', () => {
		const questions = all.map((q) => (q.id === 'food-1' ? { ...q, status: 'draft' } : q));
		const ids = planSchedule({ schedule: [], questions, today }).added.flatMap((d) => d.questions);
		expect(ids).not.toEqual([]);
		expect(ids).not.toContain('food-1');
	});

	it('starts today with number 1 when the schedule is empty', () => {
		const { added } = planSchedule({ schedule: [], questions: all, today });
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
		const { added } = planSchedule({ schedule, questions: all, today });
		expect(added[0]).toMatchObject({ date: '2026-12-03', number: 3 });
	});

	it('starts today after a gap, and numbers each day from the first puzzle', () => {
		const schedule = [{ date: '2026-11-20', number: 1, questions: ['food-1', 'animals-2', 'sports-3'] }];
		const { added } = planSchedule({ schedule, questions: all, today });
		expect(added[0]).toMatchObject({ date: '2026-12-01', number: 12 });
	});

	it('prefers the categories that were used least recently', () => {
		const schedule = [{ date: today, number: 1, questions: ['food-1', 'animals-2', 'sports-3'] }];
		const { added } = planSchedule({ schedule, questions: all, today });
		expect(added).not.toEqual([]);
		expect(new Set(categories(added[0]))).toEqual(new Set(['nature', 'culture', 'landmarks']));
	});

	it('stops when the approved questions cannot fill a day', () => {
		const questions = all.filter((q) => q.category === 'food' || q.category === 'animals');
		const { added, unused } = planSchedule({ schedule: [], questions, today });
		expect(added).toEqual([]);
		expect(unused).toBe(6);
	});

	it('counts the days after today that have a puzzle', () => {
		const { futureDays } = planSchedule({ schedule: [], questions: all, today });
		expect(futureDays).toBe(CATEGORIES.length - 1);
	});
});
