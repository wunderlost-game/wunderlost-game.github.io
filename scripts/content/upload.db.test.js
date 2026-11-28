import { describe, it, expect, afterAll } from 'vitest';
import postgres from 'postgres';
import { uploadContent } from './upload.js';

// The local Supabase database only (npx supabase db start). Never the live project.
const sql = postgres('postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
	max: 1,
	onnotice: () => {}
});
afterAll(() => sql.end());

class Rollback extends Error {}

/**
 * Runs the test body in a transaction that starts with empty game tables and always rolls back.
 * @param {(tx: import('postgres').TransactionSql) => Promise<void>} body
 */
async function inRollback(body) {
	try {
		await sql.begin(async (tx) => {
			await tx`delete from private.plays`;
			await tx`delete from private.puzzles`;
			await tx`delete from private.questions`;
			await body(tx);
			throw new Rollback();
		});
	} catch (error) {
		if (!(error instanceof Rollback)) throw error;
	}
}

const countries = [
	{ code: 'FRA', name: 'France', aliases: [] },
	{ code: 'DEU', name: 'Germany', aliases: [] }
];
const questions = ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].map((id) => ({
	id,
	category: 'food',
	difficulty: 1,
	prompt: `Prompt ${id}`,
	answers: ['FRA', 'DEU', 'ITA', 'ESP'],
	note: '',
	source: 'https://example.org',
	asOf: '',
	status: 'approved'
}));
const schedule = [
	{ date: '2026-12-01', number: 1, questions: ['q1', 'q2', 'q3'] },
	{ date: '2026-12-02', number: 2, questions: ['q4', 'q5', 'q6'] }
];

describe('uploadContent', () => {
	it('writes the countries, the questions and the puzzle days', () =>
		inRollback(async (tx) => {
			expect(await uploadContent(tx, { countries, questions, schedule })).toEqual({
				countries: 2,
				questions: 6,
				puzzles: 2
			});
			expect([...(await tx`select code, name from public.countries where code in ('FRA', 'DEU') order by code`)]).toEqual([
				{ code: 'DEU', name: 'Germany' },
				{ code: 'FRA', name: 'France' }
			]);
			expect([...(await tx`select answers, note, as_of, terms from private.questions where id = 'q1'`)]).toEqual([
				{ answers: ['FRA', 'DEU', 'ITA', 'ESP'], note: '', as_of: null, terms: [] }
			]);
			const withTerms = questions.map((q) => (q.id === 'q2' ? { ...q, terms: [{ term: 'q2', definition: 'A test.' }] } : q));
			await uploadContent(tx, { countries, questions: withTerms, schedule });
			expect([...(await tx`select terms from private.questions where id = 'q2'`)]).toEqual([
				{ terms: [{ term: 'q2', definition: 'A test.' }] }
			]);
			expect([...(await tx`select date::text, number, question_ids from private.puzzles order by date`)]).toEqual([
				{ date: '2026-12-01', number: 1, question_ids: ['q1', 'q2', 'q3'] },
				{ date: '2026-12-02', number: 2, question_ids: ['q4', 'q5', 'q6'] }
			]);
		}));

	it('replaces the puzzle days that have no plays', () =>
		inRollback(async (tx) => {
			await uploadContent(tx, { countries, questions, schedule });
			const later = [{ date: '2026-12-05', number: 5, questions: ['q4', 'q5', 'q6'] }];
			await uploadContent(tx, { countries, questions, schedule: later });
			expect([...(await tx`select date::text from private.puzzles`)]).toEqual([{ date: '2026-12-05' }]);
		}));

	it('keeps a puzzle day that has plays, and refuses to change it', () =>
		inRollback(async (tx) => {
			await tx`insert into private.puzzles (date, number, question_ids) values ('2026-12-01', 1, ${['q1', 'q2', 'q3']})`;
			const [user] = await tx`insert into auth.users (id) values (gen_random_uuid()) returning id`;
			await tx`
				insert into private.plays (user_id, date, question, picks, results, score)
				values (${user.id}, '2026-12-01', 1, ${['FRA']}, ${[true]}, 100)`;

			await uploadContent(tx, { countries, questions, schedule });
			expect([...(await tx`select count(*)::int as n from private.puzzles`)]).toEqual([{ n: 2 }]);

			const changed = [{ ...schedule[0], questions: ['q1', 'q3', 'q2'] }, schedule[1]];
			await expect(uploadContent(tx, { countries, questions, schedule: changed })).rejects.toThrow(
				'These puzzle days have plays, so the schedule must keep them the same: 2026-12-01'
			);
			await expect(uploadContent(tx, { countries, questions, schedule: [schedule[1]] })).rejects.toThrow(
				'These puzzle days have plays, so the schedule must keep them the same: 2026-12-01'
			);
		}));

	it('refuses to change the answers of a question in a puzzle day that has plays', () =>
		inRollback(async (tx) => {
			await uploadContent(tx, { countries, questions, schedule });
			const [user] = await tx`insert into auth.users (id) values (gen_random_uuid()) returning id`;
			await tx`
				insert into private.plays (user_id, date, question, picks, results, score)
				values (${user.id}, '2026-12-01', 1, ${['FRA']}, ${[true]}, 100)`;

			// A new note and the same answers in a new order are allowed.
			const edited = questions.map((q) =>
				q.id === 'q1' ? { ...q, note: 'A better note', answers: [...q.answers].reverse() } : q
			);
			await uploadContent(tx, { countries, questions: edited, schedule });
			expect([...(await tx`select note from private.questions where id = 'q1'`)]).toEqual([
				{ note: 'A better note' }
			]);

			const changed = questions.map((q) => (q.id === 'q2' ? { ...q, answers: ['FRA', 'DEU', 'ITA', 'PRT'] } : q));
			await expect(uploadContent(tx, { countries, questions: changed, schedule })).rejects.toThrow(
				'These questions are in puzzle days that have plays, so their answers must stay the same: q2'
			);
		}));
});
