import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import { api } from './client';
import { gameApi } from './game';

// The local Supabase stack only (npx supabase start). Never the live project.
const LOCAL_URL = 'http://127.0.0.1:54321';
const sql = postgres('postgresql://postgres:postgres@127.0.0.1:54322/postgres', {
	max: 1,
	onnotice: () => {}
});
const supabase = createClient(LOCAL_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
	auth: { persistSession: false }
});
const game = gameApi({ rpc: (fn, args) => supabase.rpc(fn, args) });
const today = new Date().toISOString().slice(0, 10);
const TEST_IDS = ['api-test-1', 'api-test-2', 'api-test-3'];
let addedPuzzle = false;
let started: Date | undefined;

beforeAll(async () => {
	if (PUBLIC_SUPABASE_URL !== LOCAL_URL) {
		throw new Error(`PUBLIC_SUPABASE_URL in .env must be ${LOCAL_URL} for this test.`);
	}
	[{ started }] = await sql`select now() as started`;
	const [{ count }] = await sql`select count(*)::integer as count from public.countries`;
	if (count !== 197) {
		throw new Error('Write the content to the local database first. See the README.');
	}
	const [found] = await sql`select 1 from private.puzzles where date = ${today}`;
	if (!found) {
		await sql`
			insert into private.questions (id, category, difficulty, prompt, answers, source, status)
			select id, 'food', d::smallint, 'API test ' || id, array['FRA', 'DEU', 'ITA', 'ESP'],
				'https://example.org', 'approved'
			from unnest(${TEST_IDS}::text[]) with ordinality as t (id, d)`;
		await sql`insert into private.puzzles (date, number, question_ids) values (${today}, 999999, ${TEST_IDS})`;
		addedPuzzle = true;
	}
	const { error } = await supabase.auth.signInAnonymously();
	if (error) throw error;
});

afterAll(async () => {
	// The 2 test players: one from this file and one from client.ts. Their plays go too (on delete cascade).
	// Local database only, so the time window is safe enough.
	if (started) await sql`delete from auth.users where is_anonymous and created_at >= ${started}`;
	if (addedPuzzle) {
		await sql`delete from private.puzzles where date = ${today}`;
		await sql`delete from private.questions where id in ${sql(TEST_IDS)}`;
	}
	await sql.end();
});

describe('the api object of client.ts', () => {
	it('signs in a new anonymous player who has no finished puzzles', async () => {
		expect(await api.getMyStats()).toEqual({ finished: 0, currentStreak: 0, bestStreak: 0 });
	});
});

describe('the game functions on the local stack', () => {
	it("gives today's puzzle with no reveals to a new player", async () => {
		const puzzle = await game.getPuzzle();
		expect(puzzle?.date).toBe(today);
		// A day has 3 or 5 questions. No question has a reveal.
		expect([3, 5]).toContain(puzzle?.questions.length);
		expect(puzzle?.questions.every((q) => q.reveal === null)).toBe(true);
	});

	it('gives the reveal after a submission, and only one submission for each question', async () => {
		const reveal = await game.submitPicks(today, 1, ['FRA']);
		expect(reveal.question).toBe(1);
		expect(reveal.picks).toEqual([{ code: 'FRA', correct: expect.any(Boolean) }]);
		expect(reveal.answers.length).toBeGreaterThanOrEqual(4);
		await expect(game.submitPicks(today, 1, ['DEU'])).rejects.toMatchObject({
			kind: 'already_submitted'
		});
		const puzzle = await game.getPuzzle();
		expect(puzzle?.questions[0].reveal?.picks).toEqual(reveal.picks);
	});

	it('refuses a submission for another day', async () => {
		await expect(game.submitPicks('2000-01-01', 1, ['FRA'])).rejects.toMatchObject({
			kind: 'puzzle_closed'
		});
	});

	it('reports offline when no server answers', async () => {
		const nowhere = createClient('http://127.0.0.1:9', PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
			auth: { persistSession: false }
		});
		const lost = gameApi({ rpc: (fn, args) => nowhere.rpc(fn, args) });
		await expect(lost.getPuzzle()).rejects.toMatchObject({ kind: 'offline' });
	});
});
