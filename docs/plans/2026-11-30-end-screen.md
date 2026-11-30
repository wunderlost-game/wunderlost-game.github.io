# End Screen "Voyage's End" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the end screen (the home page after the last question) with the 8 versions that the owner picked on the "Voyage's End" page on 2026-11-30: A1, B1, C1, D1, E1, F2, G1 and H1.

**Architecture:** One new database function, `get_end_screen()`, gives the three server parts (F2, G1, H1) in one call. Pure helpers in `src/lib/game/end.ts` and `src/lib/game/voyage.ts` hold the rules (rank, bands, logbook, globe stops) and have unit tests. New components in `src/lib/ui/end/` draw the parts. `EndScreen.svelte` puts them in one column on a phone and two columns on a wide screen. If `get_end_screen` fails, the end screen still shows, without F2, the G1 bars and H1.

**Tech Stack:** SvelteKit 2 with Svelte 5 runes, TypeScript, Supabase Postgres (plpgsql, pgTAP), d3-geo 3.1.1 on a 2D canvas, Vitest.

---

## Owner decisions (2026-11-30)

The owner picked these on https://claude.ai/artifact/Kjmz3RPENtZKnUqxhJHxFX (db doc `choices/endscreen`, version 17) and said "Yes, plan it":

| Part | Pick | What it is |
|---|---|---|
| A, the voyage map | **A1 Globe tour** | A small globe turns from question to question and zooms in. A dotted line follows the voyage. A tap on the globe shows the next question. |
| B, a rank | **B1 Ship** | Deckhand, Bosun, Navigator, Captain, Admiral. The bands start at 0, 60, 120, 200 and 300 points. |
| C, the logbook | **C1 Lines that open** | The score table becomes lines that open. An open line shows the prompt, your picks, the answers you missed and the "Did you know?" note. |
| D, share | **D1 Share menu and squares** | Share opens the phone's share menu. On a computer it copies. The text has coloured squares and hides behind "Show the text". |
| E, the stamps | **E1 Stamps with clicks** | The points count up. Each part stamps in with the ratchet click of the zoom ring. A ×3 line has a gold ring. |
| F, the other players | **F2 Small bar chart** | The scores of all players today as bars, with your bar marked. Under it: "Better than 72% of …", the average and the best score. |
| G, your voyage so far | **G1 Bars** | A bar for each of the last 14 days. A day that you did not finish is a gap. |
| H, tomorrow | **H1 All five** | Tomorrow's five categories above the countdown. |

Later the same day the owner picked "B: hide, then push": with fewer than 5 players, `get_end_screen` gives null for `average`, `best` and `bands`, and the screen hides "Average · Best". The code and tests below are older than this decision.

Every version removes the duplicate title. The layout header says "Wunderlost", so the end screen heading becomes "Puzzle #N".

## Decisions in this plan

1. **One call for the server parts.** `get_end_screen()` gives F2, G1 and H1 together. It gives `null` until the player finishes today, so nothing shows the day's scores before the player has played.
2. **Bands of 50 points.** A day is −100 to 600 points (5 questions, −20 to 120 each). The chart has 14 bands from −100. Band 13 also holds 600. `bandOf` in `end.ts` and the SQL use the same rule.
3. **"Better than X%"** is the share of the *other* players who finished today with a lower total. With no other player, the line says "You are the first explorer to finish today." The bars show only from 5 players.
4. **G1 counts only finished days**, as the streak does. A day with some answers only is a gap.
5. **E1 plays once a day.** It plays on the first view of the end screen for that date in this browser (localStorage key `wunderlost-stamped`). It does not play with reduced motion. The clicks play only when the sound is on and the audio is open (`audio()` of `sound.ts`). After "See results", the audio is open.
6. **The ×3 gold seal is a gilt ring** around "×3", in ink text. `--gilt` is for ornaments only, never text.
7. **A1 draws with d3-geo on a canvas**, not with MapLibre. The globe is small, needs no tiles, and loads `static/map/world.json` from the browser cache. d3-geo has no types, so `src/lib/game/d3-geo.d.ts` declares the 6 functions that the game uses (as `topojson.d.ts` does).
8. **world.json shares codes.** Overseas parts have the code of their country (FRA 8 times, GBR 14 times). The country itself is the feature with a `pin`. `pinsOf` reads only features with a pin. A1 colours every feature with the code, as the game map does.
9. **Wide screen:** at `min-width: 46rem` (the width of `.page`), the end screen has two columns. Column 1: heading, points, rank, F2, share, G1, H1 and the countdown. Column 2: the globe and the logbook. On a phone, one column in this order: heading, points, rank, F2, globe, logbook, share, G1, H1, countdown. The markup follows the visual order, so the Tab order is correct.
10. **ShareBox goes.** Only the home page used it. `ShareMenu` replaces it.
11. **The practice page does not change.** It keeps `resultLines` and its table.

## Base and order

- Start from `main` after the globe session pushed `ee2c5d8` (the new colours, which add `--right-land`, `--wrong-seal` and the other tokens) and the one-map change. If they are not on `main` yet, start from the globe branch after the one-map commit.
- Do the tasks in order. Each task ends with a commit with explicit paths. The commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `.claude/`.
- Never run a test against the live project. `npm run test:db` uses the local database in Docker.

## Files

| File | Job |
|---|---|
| `docs/plans/2026-11-30-end-screen.md` | This plan (Task 0). |
| `supabase/migrations/20261130120000_end_screen.sql` | `public.get_end_screen()` (Task 1). |
| `supabase/tests/end_screen_test.sql` | pgTAP tests of `get_end_screen` (Task 1). |
| `src/lib/api/types.ts`, `game.ts`, `client.ts`, `game.test.ts` | The `EndScreen` type and `getEndScreen()` (Task 2). |
| `src/lib/game/play.test.ts` | The fake API gets `getEndScreen` (Task 2). |
| `src/lib/game/end.ts`, `end.test.ts` | Rank, bands, "better than", logbook entries, first view (Task 3). |
| `src/lib/game/share.ts`, `share.test.ts` | The new share text with squares and rank (Task 4). |
| `src/lib/ui/end/ShareMenu.svelte` | D1 (Task 4). |
| `src/lib/ui/ShareBox.svelte` | Deleted (Task 4). |
| `src/lib/ui/end/Logbook.svelte` | C1 (Task 5). |
| `src/lib/ui/end/stamp.ts`, `src/app.css` | E1 (Task 6). |
| `src/lib/game/d3-geo.d.ts`, `src/lib/game/voyage.ts`, `voyage.test.ts` | Globe data (Task 7). |
| `src/lib/ui/end/VoyageGlobe.svelte` | A1 (Task 7). |
| `src/lib/ui/end/OthersChart.svelte`, `DaysChart.svelte` | F2 and G1 (Task 8). |
| `src/lib/ui/end/EndScreen.svelte`, `src/routes/+page.svelte` | The end screen and its data (Task 9). |
| The probe fake server (`scripts/fake.mjs` of the globe session notes) | Answers `get_end_screen` (Task 9). |

---

### Task 0: Add this plan to the repository

**Files:**
- Create: `docs/plans/2026-11-30-end-screen.md`

- [ ] **Step 1: Copy the plan**

```bash
cp /tmp/claude-1000/-home-george--config-Claude-scratch-workspaces-de8a27f8-8801-4dbb-ace3-37436cce1902-1135c6c7-456a-4b56-bc67-1e6983882dcb-scratch-2026-11-27-235c4e/97c814dd-9db2-428e-aea6-c657a0813baf/scratchpad/end-screen/2026-11-30-end-screen.md docs/plans/2026-11-30-end-screen.md
```

- [ ] **Step 2: Commit**

```bash
git add docs/plans/2026-11-30-end-screen.md
git commit -m "docs: plan for the new end screen (owner picks A1 B1 C1 D1 E1 F2 G1 H1)"
```

---

### Task 1: The database function `get_end_screen`

**Files:**
- Create: `supabase/tests/end_screen_test.sql`
- Create: `supabase/migrations/20261130120000_end_screen.sql`

- [ ] **Step 1: Write the failing test**

Create `supabase/tests/end_screen_test.sql`:

```sql
-- get_end_screen: the scores of all players today (F2), the last 14 days (G1) and tomorrow's categories (H1).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- Fixture: empty game tables, 5 questions, and a puzzle each day from 13 days ago to tomorrow.
delete from private.plays;
delete from private.puzzles;
delete from private.questions;
insert into public.countries (code, name) values ('FRA', 'France') on conflict do nothing;
insert into private.questions (id, category, difficulty, prompt, answers, note, source, as_of, status) values
	('q1', 'food', 1, 'Pick q1', array['FRA'], '', 'https://example.org/1', null, 'approved'),
	('q2', 'animals', 1, 'Pick q2', array['FRA'], '', 'https://example.org/2', null, 'approved'),
	('q3', 'sports', 2, 'Pick q3', array['FRA'], '', 'https://example.org/3', null, 'approved'),
	('q4', 'flags', 2, 'Pick q4', array['FRA'], '', 'https://example.org/4', null, 'approved'),
	('q5', 'music', 3, 'Pick q5', array['FRA'], '', 'https://example.org/5', null, 'approved');
insert into private.puzzles (date, number, question_ids)
select (now() at time zone 'utc')::date - d, 100 - d, array['q1', 'q2', 'q3', 'q4', 'q5'] from generate_series(0, 13) as d;
-- Tomorrow has the questions in the other order.
insert into private.puzzles (date, number, question_ids)
values ((now() at time zone 'utc')::date + 1, 101, array['q5', 'q4', 'q3', 'q2', 'q1']);
insert into auth.users (id) values
	('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222'),
	('33333333-3333-3333-3333-333333333333'), ('44444444-4444-4444-4444-444444444444');

-- Today: player 1 finishes with 5 × 20 = 100, player 2 with 5 × 40 = 200, player 3 with 5 × −5 = −25.
-- Player 4 answers 2 questions only. Player 4 has not finished, so player 4 does not count.
insert into private.plays (user_id, date, question, picks, results, score)
select p.u::uuid, (now() at time zone 'utc')::date, q, array['FRA'], array[true], p.s
from (values
	('11111111-1111-1111-1111-111111111111', 20),
	('22222222-2222-2222-2222-222222222222', 40),
	('33333333-3333-3333-3333-333333333333', -5)
) as p (u, s), generate_series(1, 5) as q;
insert into private.plays (user_id, date, question, picks, results, score)
select '44444444-4444-4444-4444-444444444444', (now() at time zone 'utc')::date, q, array['FRA'], array[true], 10
from generate_series(1, 2) as q;

-- Player 1 before today: finishes yesterday with 5 × 10 = 50, and answers only 2 questions 3 days ago.
insert into private.plays (user_id, date, question, picks, results, score)
select '11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date - 1, q, array['FRA'], array[true], 10
from generate_series(1, 5) as q;
insert into private.plays (user_id, date, question, picks, results, score)
select '11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date - 3, q, array['FRA'], array[true], 10
from generate_series(1, 2) as q;

set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok('select public.get_end_screen()', '42501', null, 'anon cannot call get_end_screen');

set local role authenticated;
set local request.jwt.claims to '{"sub": "44444444-4444-4444-4444-444444444444", "role": "authenticated"}';
select is(public.get_end_screen(), null::jsonb, 'a player who has not finished today gets null');

set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is(
	public.get_end_screen() - 'bands' - 'days' - 'tomorrow',
	'{"score": 100, "players": 3, "below": 1, "average": 92, "best": 200}'::jsonb,
	'only finished players count: 100, 200 and −25'
);
select is(
	public.get_end_screen() -> 'bands',
	'[0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0]'::jsonb,
	'bands of 50 points from −100: −25 in band 1, 100 in band 4, 200 in band 6'
);
select is(jsonb_array_length(public.get_end_screen() -> 'days'), 14, 'the last 14 days');
select is(
	public.get_end_screen() -> 'days' -> 0,
	jsonb_build_object('date', (now() at time zone 'utc')::date - 13, 'score', null),
	'the first day is 13 days ago, and a day with no play is a gap'
);
select is(
	public.get_end_screen() -> 'days' -> 13,
	jsonb_build_object('date', (now() at time zone 'utc')::date, 'score', 100),
	'today is last'
);
select is(public.get_end_screen() -> 'days' -> 12 ->> 'score', '50', 'yesterday has its total');
select is(public.get_end_screen() -> 'days' -> 10 -> 'score', 'null'::jsonb, 'a day with 2 answers only is a gap');
select is(
	public.get_end_screen() -> 'tomorrow',
	'["music", "flags", "sports", "animals", "food"]'::jsonb,
	'the categories of tomorrow, in question order'
);

reset role;
delete from private.puzzles where date = (now() at time zone 'utc')::date + 1;
set local role authenticated;
select is(public.get_end_screen() -> 'tomorrow', '[]'::jsonb, 'no puzzle tomorrow gives an empty list');

select * from finish();
rollback;
```

- [ ] **Step 2: Run the test and see it fail**

Run: `npx supabase db start` (if the local database is not running), then `npx supabase test db`
Expected: FAIL in `end_screen_test.sql` with `function public.get_end_screen() does not exist`.

- [ ] **Step 3: Write the migration**

Create `supabase/migrations/20261130120000_end_screen.sql`:

```sql
-- Owner picks of 2026-11-30 on the "Voyage's End" page: F2 (the scores of all players today), G1 (the last 14 days) and
-- H1 (tomorrow's categories). One call gives the end screen all three. It gives null until the player finishes today.
-- Plan: docs/plans/2026-11-30-end-screen.md, task 1.
create function public.get_end_screen() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	v_today date := (now() at time zone 'utc')::date;
	v_size integer;
	v_score integer;
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	select cardinality(z.question_ids) into v_size from private.puzzles z where z.date = v_today;
	-- No row when the player has not answered all the questions of today (or today has no puzzle).
	select sum(p.score)::integer into v_score from private.plays p
	where p.user_id = v_user and p.date = v_today
	having count(*) = v_size;
	if v_score is null then
		return null;
	end if;
	return (
		with totals as (
			select sum(p.score)::integer as total from private.plays p
			where p.date = v_today
			group by p.user_id
			having count(*) = v_size
		),
		bands as (
			-- Bands of 50 points from −100 (a day is −100 to 600 points). The last band also holds 600.
			select b.i, (
				select count(*)::integer from totals t
				where least(13, greatest(0, floor((t.total + 100) / 50.0)::integer)) = b.i
			) as n
			from generate_series(0, 13) as b (i)
		),
		days as (
			-- A day counts only when the player answered all its questions, as for the streak.
			select v_today - 13 + k as date, (
				select sum(p.score)::integer from private.plays p
				where p.user_id = v_user and p.date = v_today - 13 + k
				having count(*) = (select cardinality(z.question_ids) from private.puzzles z where z.date = v_today - 13 + k)
			) as score
			from generate_series(0, 13) as k
		)
		select jsonb_build_object(
			'score', v_score,
			'players', (select count(*) from totals),
			'below', (select count(*) from totals where total < v_score),
			'average', (select round(avg(total))::integer from totals),
			'best', (select max(total) from totals),
			'bands', (select jsonb_agg(n order by i) from bands),
			'days', (select jsonb_agg(jsonb_build_object('date', date, 'score', score) order by date) from days),
			'tomorrow', coalesce((
				select jsonb_agg(q.category order by t.i)
				from private.puzzles z
				cross join unnest(z.question_ids) with ordinality as t (id, i)
				join private.questions q on q.id = t.id
				where z.date = v_today + 1
			), '[]'::jsonb)
		)
	);
end;
$$;

revoke execute on function public.get_end_screen() from public, anon;
grant execute on function public.get_end_screen() to authenticated;
```

- [ ] **Step 4: Run the tests and see them pass**

Run: `npx supabase db reset`, then `npm run test:db`
Expected: PASS. All pgTAP files pass, `end_screen_test.sql` with 11 tests.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261130120000_end_screen.sql supabase/tests/end_screen_test.sql
git commit -m "feat: get_end_screen gives today's scores of all players, the last 14 days and tomorrow's categories"
```

---

### Task 2: The API call `getEndScreen`

**Files:**
- Modify: `src/lib/api/types.ts`
- Modify: `src/lib/api/game.ts`
- Modify: `src/lib/api/client.ts`
- Modify: `src/lib/api/game.test.ts`
- Modify: `src/lib/game/play.test.ts:34-41`

- [ ] **Step 1: Write the failing test**

Add to the `describe('gameApi', …)` block of `src/lib/api/game.test.ts`:

```ts
	it('calls get_end_screen with no arguments and gives its data, or null', async () => {
		const end = { score: 100, players: 3, below: 1, average: 92, best: 200, bands: [], days: [], tomorrow: [] };
		const { client, calls } = fakeClient({ data: end, error: null });
		expect(await gameApi(client).getEndScreen()).toEqual(end);
		expect(calls).toEqual([['get_end_screen', undefined]]);
		expect(await gameApi(fakeClient({ data: null, error: null }).client).getEndScreen()).toBeNull();
	});
```

- [ ] **Step 2: Run the test and see it fail**

Run: `npm test -- src/lib/api/game.test.ts`
Expected: FAIL with `gameApi(...).getEndScreen is not a function`.

- [ ] **Step 3: Add the type and the call**

In `src/lib/api/types.ts`, after `export type Stats = …`, add:

```ts
/**
 * The end screen data of get_end_screen (plan 2026-11-30-end-screen): today's players (F2), the last 14 days (G1) and
 * tomorrow's categories (H1). Null until the player finishes today.
 */
export type EndScreen = {
	/** The player's total today. */
	score: number;
	/** The players who finished today, the player included. */
	players: number;
	/** The players who finished today with a lower total. */
	below: number;
	average: number;
	best: number;
	/** 14 counts of totals, in bands of 50 points from −100 (bandOf in game/end.ts). */
	bands: number[];
	/** The last 14 days, oldest first. Today is last. Null: the player did not finish that day. */
	days: { date: string; score: number | null }[];
	/** The category ids of tomorrow's questions, in order. Empty when tomorrow has no puzzle yet. */
	tomorrow: string[];
};
```

In the `GameApi` type of the same file, add a line after `getMyStats(): Promise<Stats>;`:

```ts
	getEndScreen(): Promise<EndScreen | null>;
```

In `src/lib/api/game.ts`, add `type EndScreen,` to the import list from `./types`, and add a line after `getMyStats: () => call<Stats>('get_my_stats')` (put a comma after that line):

```ts
		getEndScreen: () => call<EndScreen | null>('get_end_screen')
```

In `src/lib/api/client.ts`, add to the `api` object after `getMyStats`:

```ts
	async getEndScreen() {
		await signedIn();
		return calls().getEndScreen();
	}
```

In `src/lib/game/play.test.ts`, in `fakeApi`, add after the `getMyStats` line:

```ts
		getEndScreen: () => Promise.reject(new Error('getEndScreen is not part of this test')),
```

- [ ] **Step 4: Run the tests and the type check**

Run: `npm test` and `npm run check`
Expected: all tests PASS, and `svelte-check found 0 errors`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/api/types.ts src/lib/api/game.ts src/lib/api/client.ts src/lib/api/game.test.ts src/lib/game/play.test.ts
git commit -m "feat: the game API calls get_end_screen"
```

---

### Task 3: The rules of the end screen (`end.ts`)

**Files:**
- Create: `src/lib/game/end.ts`
- Create: `src/lib/game/end.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/game/end.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import type { Puzzle, Reveal } from '../api/types';
import { bandOf, betterThan, firstView, logEntries, rankOf } from './end';

describe('rankOf', () => {
	it.each([
		[-20, 'Deckhand', { name: 'Bosun', need: 80 }],
		[0, 'Deckhand', { name: 'Bosun', need: 60 }],
		[59, 'Deckhand', { name: 'Bosun', need: 1 }],
		[60, 'Bosun', { name: 'Navigator', need: 60 }],
		[195, 'Navigator', { name: 'Captain', need: 5 }],
		[299, 'Captain', { name: 'Admiral', need: 1 }],
		[300, 'Admiral', null],
		[600, 'Admiral', null]
	])('gives %i points the rank %s', (total, name, next) => {
		expect(rankOf(total)).toMatchObject({ name, next });
	});
});

describe('bandOf', () => {
	it.each([
		[-120, 0],
		[-100, 0],
		[-25, 1],
		[100, 4],
		[200, 6],
		[599, 13],
		[600, 13]
	])('puts %i points in band %i, as get_end_screen does', (total, band) => {
		expect(bandOf(total)).toBe(band);
	});
});

describe('betterThan', () => {
	it('is null when nobody else finished today', () => {
		expect(betterThan({ players: 1, below: 0 })).toBeNull();
	});

	it('is the share of the other players with a lower total', () => {
		expect(betterThan({ players: 3, below: 1 })).toBe(50);
		expect(betterThan({ players: 1285, below: 925 })).toBe(72);
	});
});

describe('firstView', () => {
	function memory() {
		const items = new Map<string, string>();
		return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v) };
	}

	it('is true once for each date', () => {
		const store = memory();
		expect(firstView('2026-11-30', () => store)).toBe(true);
		expect(firstView('2026-11-30', () => store)).toBe(false);
		expect(firstView('2026-12-01', () => store)).toBe(true);
	});

	it('is false when the storage fails, so the screen shows at once', () => {
		expect(firstView('2026-11-30', () => { throw new Error('blocked'); })).toBe(false);
		const full = { getItem: () => null, setItem: () => { throw new Error('full'); } };
		expect(firstView('2026-11-30', () => full)).toBe(false);
	});
});

describe('logEntries', () => {
	const reveal = (r: Partial<Reveal>): Reveal => ({
		question: 1, picks: [], multiplier: 1, score: 0, answers: [], note: '', source: '', asOf: null, ...r
	});
	const day: Puzzle = {
		date: '2026-11-30',
		number: 3,
		questions: [
			{
				question: 1, category: 'food', difficulty: 1, prompt: 'Pick the homes of these cheeses.',
				reveal: reveal({
					picks: [{ code: 'FRA', correct: true }, { code: 'DEU', correct: false }],
					score: 5, answers: ['FRA', 'ITA'], note: 'Brie is from France.'
				})
			},
			{ question: 2, category: 'sports', difficulty: 1, prompt: 'Not answered', reveal: null },
			{
				question: 3, category: 'flags', difficulty: 2, prompt: 'Pick these flags.',
				reveal: reveal({
					question: 3,
					picks: ['FRA', 'DEU', 'ITA', 'BRA'].map((code) => ({ code, correct: code !== 'BRA' })),
					multiplier: 0, score: -5, answers: ['FRA', 'DEU', 'ITA', 'JPN']
				})
			}
		]
	};

	it('gives one entry for each answered question, with names and the missed answers', () => {
		const [first, second] = logEntries(day);
		expect(first).toEqual({
			numeral: 'I', label: 'Food', prompt: 'Pick the homes of these cheeses.', multiplier: '', score: 5,
			picks: [{ code: 'FRA', name: 'France', correct: true }, { code: 'DEU', name: 'Germany', correct: false }],
			missed: [{ code: 'ITA', name: 'Italy' }],
			lost: false, note: 'Brie is from France.'
		});
		expect(second).toMatchObject({ numeral: 'III', label: 'Flags', multiplier: '×0', lost: true, missed: [{ code: 'JPN', name: 'Japan' }] });
	});
});
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npm test -- src/lib/game/end.test.ts`
Expected: FAIL with `Failed to resolve import "./end"`.

- [ ] **Step 3: Write `end.ts`**

Create `src/lib/game/end.ts`:

```ts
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
	return end.players < 2 ? null : Math.round((100 * end.below) / (end.players - 1));
}

const STAMP_KEY = 'wunderlost-stamped';

/**
 * E1: true on the first call for `date` in this browser, so the screen stamps in once a day.
 * False when the storage fails: then the screen shows at once.
 */
export function firstView(date: string, storage: () => Pick<Storage, 'getItem' | 'setItem'>): boolean {
	try {
		const store = storage();
		if (store.getItem(STAMP_KEY) === date) return false;
		store.setItem(STAMP_KEY, date);
		return true;
	} catch {
		return false;
	}
}

const names = new Map(countries.map((c) => [c.code, c.name]));
const nameOf = (code: string) => names.get(code) ?? code;
const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];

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
```

- [ ] **Step 4: Run the tests and see them pass**

Run: `npm test -- src/lib/game/end.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/game/end.ts src/lib/game/end.test.ts
git commit -m "feat: end screen rules: ship ranks, score bands, better-than share, logbook entries"
```

---

### Task 4: D1, the share text with squares and the share menu

**Files:**
- Modify: `src/lib/game/share.ts:35-44`
- Modify: `src/lib/game/share.test.ts:33-74`
- Create: `src/lib/ui/end/ShareMenu.svelte`
- Delete: `src/lib/ui/ShareBox.svelte`

- [ ] **Step 1: Change the tests to the new text**

In `src/lib/game/share.test.ts`, replace the whole `describe('shareText', …)` block with:

```ts
describe('shareText', () => {
	it('gives the title with the rank, a line of squares for each question, and the site', () => {
		const day = puzzle(
			[
				reveal(1, [true, true, true], 2, 60),
				reveal(2, [true, true, false], 1, 15),
				reveal(3, [true, true, true, true], 3, 120),
				reveal(4, [false], 1, -5),
				reveal(5, [true], 1, 10)
			],
			['sports', 'food', 'animals', 'nature', 'culture']
		);
		expect(shareText(day).split('\n')).toEqual([
			'Wunderlost #12 · 200 · Captain',
			'🟩🟩🟩 Sports ×2',
			'🟩🟩🟥 Food',
			'🟩🟩🟩🟩 Animals ×3',
			'🟥 Nature',
			'🟩 Culture',
			'wunderlost-game.github.io'
		]);
	});

	it('shows a lost gamble as ×0, and a total under 0 with a real minus sign', () => {
		const day = puzzle([
			reveal(1, [true, true, true, false], 0, -5),
			reveal(2, [false], 1, -5),
			reveal(3, [false], 1, -5)
		]);
		expect(shareText(day).split('\n')).toEqual([
			'Wunderlost #12 · −15 · Deckhand',
			'🟩🟩🟩🟥 Sports ×0',
			'🟥 Food',
			'🟥 Animals',
			'wunderlost-game.github.io'
		]);
	});
});
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npm test -- src/lib/game/share.test.ts`
Expected: FAIL. The old text has `'Wunderlost #12 · 200'` and the ✓ columns.

- [ ] **Step 3: Write the new `shareText`**

In `src/lib/game/share.ts`, add `import { rankOf } from './end';` to the imports. Replace the `lineScore` function and the `shareText` function (from the comment above `lineScore` to the end of the file) with:

```ts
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
```

- [ ] **Step 4: Run the tests and see them pass**

Run: `npm test -- src/lib/game/share.test.ts`
Expected: PASS, with the `totalScore and resultLines` test too.

- [ ] **Step 5: Write `ShareMenu.svelte`**

Create `src/lib/ui/end/ShareMenu.svelte`:

```svelte
<script lang="ts">
	let { text }: { text: string } = $props();

	let details = $state<HTMLDetailsElement>();
	let pre = $state<HTMLPreElement>();
	let status = $state('');

	/**
	 * D1: on a phone, the phone's share menu. On a computer, or when the menu fails, the game copies the text.
	 * If the browser blocks the copy, the text opens and is selected.
	 */
	async function share() {
		if (navigator.share && matchMedia('(pointer: coarse)').matches) {
			try {
				await navigator.share({ text });
				status = '';
				return;
			} catch (error) {
				// The player closed the menu.
				if (error instanceof DOMException && error.name === 'AbortError') return;
			}
		}
		try {
			await navigator.clipboard.writeText(text);
			status = 'The game copied the text. Paste it anywhere.';
		} catch {
			if (details) details.open = true;
			if (pre) getSelection()?.selectAllChildren(pre);
			status = 'Copy the selected text.';
		}
	}
</script>

<div class="share" data-stamp>
	<button class="button primary" onclick={share}>Share</button>
	<details bind:this={details}>
		<summary class="muted">Show the text</summary>
		<pre bind:this={pre}>{text}</pre>
	</details>
	<p class="muted" role="status">{status}</p>
</div>

<style>
	.share {
		display: grid;
		justify-items: start;
		gap: 0.5rem;
	}

	summary {
		cursor: pointer;
	}

	pre {
		margin: 0.4rem 0 0;
		padding: 0.5rem 0.7rem;
		border: 1.5px dashed var(--sepia);
		background: var(--paper);
		color: var(--ink);
		font: 0.95rem/1.4 ui-monospace, 'Cascadia Mono', Menlo, monospace;
		white-space: pre-wrap;
	}

	p {
		margin: 0;
		min-height: 1.4em;
	}
</style>
```

Keep `src/lib/ui/ShareBox.svelte` for now. The home page imports it until Task 9, which deletes it.

- [ ] **Step 6: Run the checks and commit**

Run: `npm test` and `npm run check`
Expected: PASS and 0 errors.

```bash
git add src/lib/game/share.ts src/lib/game/share.test.ts src/lib/ui/end/ShareMenu.svelte
git commit -m "feat: the share text has coloured squares and the rank; the share menu opens on a phone"
```

---

### Task 5: C1, the logbook

**Files:**
- Create: `src/lib/ui/end/Logbook.svelte`

The rules of the logbook are in `logEntries` (Task 3, with tests). This component only draws them. Task 9 checks it with phone shots.

- [ ] **Step 1: Write `Logbook.svelte`**

Create `src/lib/ui/end/Logbook.svelte`:

```svelte
<script lang="ts">
	import type { LogEntry } from '#lib/game/end';
	import { bonusLine, formatScore } from '#lib/game/score';

	let { entries }: { entries: LogEntry[] } = $props();
</script>

<!-- C1 (owner pick, 2026-11-30): the score table as lines that open. The first line is open. -->
<div class="log">
	{#each entries as e, i (e.numeral)}
		{@const right = e.picks.filter((p) => p.correct).length}
		<details class="entry" open={i === 0} data-stamp data-gilt={e.multiplier === '×3' ? '' : undefined}>
			<summary>
				<span class="n" aria-hidden="true">{e.numeral}</span>
				<span class="cat">{e.label}</span>
				<span class="marks">
					<span class="sr-only">{right} right, {e.picks.length - right} wrong.</span>
					<span aria-hidden="true">{#each e.picks as p (p.code)}<span class={p.correct ? 'ok' : 'bad'}>{p.correct ? '✓' : '✗'}</span>{/each}</span>
				</span>
				<span class="mult">{e.multiplier}</span>
				<span class="num">{formatScore(e.score)}</span>
			</summary>
			<div class="body">
				<p class="prompt">{e.prompt}</p>
				<ul class="picks" aria-label="Your picks">
					{#each e.picks as p (p.code)}
						<li class={p.correct ? 'ok' : 'bad'}>{p.correct ? '✓' : '✗'} {p.name}</li>
					{/each}
				</ul>
				{#if e.missed.length}
					<p class="muted">You missed:</p>
					<ul class="picks" aria-label="Answers you missed">
						{#each e.missed as m (m.code)}<li class="miss">{m.name}</li>{/each}
					</ul>
				{/if}
				{#if e.lost}<p class="muted">{bonusLine(0)}</p>{/if}
				{#if e.note}<p class="note"><b>Did you know?</b> {e.note}</p>{/if}
			</div>
		</details>
	{/each}
</div>

<style>
	.log {
		display: grid;
		gap: 0.4rem;
	}

	.entry {
		background: var(--card);
		box-shadow: var(--rule);
		padding: 0.5rem 0.8rem;
	}

	summary {
		display: grid;
		grid-template-columns: 2.2rem minmax(0, 1fr) auto 2.2rem 3rem;
		align-items: baseline;
		gap: 0.5rem;
		cursor: pointer;
		font-size: 1.15rem;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.n {
		font-family: var(--font-display);
		color: var(--sepia);
	}

	.mult {
		justify-self: start;
		font-weight: 700;
	}

	/* E1: a ×3 line has a gold seal. Gilt is an ornament, so the ring is gilt and the text stays ink. */
	.entry[data-gilt] .mult {
		padding: 0 0.35em;
		border-radius: 999px;
		box-shadow: 0 0 0 1.5px var(--gilt);
	}

	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.body {
		display: grid;
		gap: 0.4rem;
		padding: 0.5rem 0 0.2rem;
	}

	.body p {
		margin: 0;
	}

	.prompt {
		font-family: var(--font-prompt);
		font-style: italic;
	}

	.picks {
		display: flex;
		flex-wrap: wrap;
		gap: 0.3rem 0.9rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.miss {
		padding: 0 0.3em;
		background: repeating-linear-gradient(135deg, var(--right-seal) 0 1px, transparent 1px 5px);
	}
</style>
```

- [ ] **Step 2: Run the type check**

Run: `npm run check`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/ui/end/Logbook.svelte
git commit -m "feat: the logbook: lines that open with the prompt, the picks, the missed answers and the note"
```

---

### Task 6: E1, the stamps with clicks

**Files:**
- Create: `src/lib/ui/end/stamp.ts`
- Modify: `src/app.css` (add at the end)

The once-a-day rule is in `firstView` (Task 3, with tests). The timing runs in the browser. Task 9 checks it with a frame probe.

- [ ] **Step 1: Write `stamp.ts`**

Create `src/lib/ui/end/stamp.ts`:

```ts
// E1 "Stamps with clicks" (owner pick, 2026-11-30): the points count up, then each part stamps in with the ratchet click of
// the zoom ring. A ×3 line ([data-gilt]) clicks lower.
import { audio } from '#lib/game/sound';
import { clickPlayer } from '#lib/game/ticks';

export const COUNT_MS = 900;
export const STAMP_STEP_MS = 260;

/** The time of each stamp after the start: the count-up runs first, then the parts one by one. */
export const stampAt = (i: number) => COUNT_MS * 0.6 + i * STAMP_STEP_MS;

/**
 * Plays the stamps in `root`: the count-up of `total` through `show`, and each [data-stamp] part from the top of the screen
 * down. Returns a function that stops the animation and shows everything.
 */
export function playStamps(root: HTMLElement, total: number, show: (n: number) => void): () => void {
	const parts = [...root.querySelectorAll<HTMLElement>('[data-stamp]')]
		.map((el) => ({ el, box: el.getBoundingClientRect() }))
		.sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
		.map((p) => p.el);
	for (const p of parts) p.classList.add('stamp-wait');
	show(0); // Before the first frame, so the full total never flashes.

	const start = performance.now();
	let frame = 0;
	const count = (now: number) => {
		const k = Math.min(1, (now - start) / COUNT_MS);
		show(Math.round((1 - (1 - k) ** 3) * total));
		if (k < 1) frame = requestAnimationFrame(count);
	};
	frame = requestAnimationFrame(count);

	// No click when the sound is off or the audio is not open yet (sound.ts).
	const ctx = audio();
	const click = ctx ? clickPlayer(ctx, ctx.destination) : null;
	const timers = parts.map((p, i) =>
		window.setTimeout(() => {
			p.classList.replace('stamp-wait', 'stamp-in');
			if (!ctx || !click) return;
			const gilt = p.hasAttribute('data-gilt');
			click({ when: ctx.currentTime + 0.005, pitch: gilt ? 0.8 : 1, level: gilt ? 1 : 0.8, edge: 1, body: 1 });
		}, stampAt(i))
	);

	return () => {
		cancelAnimationFrame(frame);
		timers.forEach(clearTimeout);
		for (const p of parts) p.classList.remove('stamp-wait', 'stamp-in');
		show(total);
	};
}
```

- [ ] **Step 2: Add the stamp styles**

Add at the end of `src/app.css`:

```css
/* E1: the parts of the end screen stamp in (src/lib/ui/end/stamp.ts). The classes come from script, so they are global. */
.stamp-wait {
	visibility: hidden;
}

.stamp-in {
	animation: stamp-in 260ms cubic-bezier(0.2, 0.8, 0.3, 1.2) both;
}

@keyframes stamp-in {
	from {
		opacity: 0;
		transform: scale(1.12) rotate(-1deg);
	}
	to {
		opacity: 1;
		transform: none;
	}
}

@media (prefers-reduced-motion: reduce) {
	.stamp-in {
		animation: none;
	}
}
```

- [ ] **Step 3: Run the type check**

Run: `npm run check`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/ui/end/stamp.ts src/app.css
git commit -m "feat: the end screen stamps in with the ratchet click, once a day"
```

---

### Task 7: A1, the globe tour

**Files:**
- Create: `src/lib/game/d3-geo.d.ts`
- Create: `src/lib/game/voyage.ts`
- Create: `src/lib/game/voyage.test.ts`
- Create: `src/lib/ui/end/VoyageGlobe.svelte`

- [ ] **Step 1: Declare the d3-geo types**

Create `src/lib/game/d3-geo.d.ts`:

```ts
// d3-geo has no types of its own. The end screen globe (game/voyage.ts, ui/end/VoyageGlobe.svelte) uses only these.
declare module 'd3-geo' {
	type Point = [number, number];
	type GeoObject = import('geojson').GeoJsonObject | { type: 'Sphere' };
	export type GeoProjection = {
		(point: Point): Point | null;
		rotate(angles: [number, number]): GeoProjection;
		scale(scale: number): GeoProjection;
		translate(point: Point): GeoProjection;
		clipAngle(angle: number): GeoProjection;
	};
	export function geoOrthographic(): GeoProjection;
	export function geoPath(projection: GeoProjection, context: CanvasRenderingContext2D): (object: GeoObject) => void;
	export function geoGraticule10(): import('geojson').MultiLineString;
	export function geoInterpolate(a: Point, b: Point): (t: number) => Point;
	export function geoArea(object: GeoObject): number;
	export function geoDistance(a: Point, b: Point): number;
}
```

- [ ] **Step 2: Write the failing tests**

Create `src/lib/game/voyage.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { geoArea } from 'd3-geo';
import type { Puzzle, Reveal } from '../api/types';
import type { World } from './map';
import world from '../../../static/map/world.json';
import { pinsOf, sphereLand, voyageStops } from './voyage';

const land = sphereLand(world as unknown as World);
const pins = pinsOf(land);

describe('sphereLand', () => {
	it('turns the rings round for d3-geo, so a country is small and not the whole world without it', () => {
		const france = land.find((f) => f.properties.code === 'FRA' && f.properties.pin);
		expect(geoArea(france!)).toBeLessThan(0.1);
	});
});

describe('pinsOf', () => {
	it('takes the pin of the country, not of an overseas part with the same code', () => {
		expect(pins.get('FRA')).toEqual([1.71, 46.72]);
		expect(pins.get('GBR')).toEqual([-2.19, 54.33]);
	});
});

describe('voyageStops', () => {
	const reveal = (picks: [string, boolean][], answers: string[]): Reveal => ({
		question: 1, picks: picks.map(([code, correct]) => ({ code, correct })), multiplier: 1, score: 0,
		answers, note: '', source: '', asOf: null
	});
	const day = (reveals: (Reveal | null)[]): Puzzle => ({
		date: '2026-11-30',
		number: 3,
		questions: reveals.map((r, i) => ({ question: i + 1, category: 'food', difficulty: 1, prompt: '', reveal: r }))
	});

	it('colours the picks and the missed answers, and puts a seal on each pick', () => {
		const [stop] = voyageStops(day([reveal([['FRA', true], ['DEU', false]], ['FRA', 'ITA'])]), pins);
		expect([...stop.states]).toEqual([['FRA', 'ok'], ['DEU', 'bad'], ['ITA', 'miss']]);
		expect(stop.seals.map((s) => s.correct)).toEqual([true, false]);
	});

	it('zooms in on a question in one region, and not on a question around the world', () => {
		const [europe, spread] = voyageStops(
			day([reveal([['FRA', true], ['DEU', true]], ['FRA', 'DEU']), reveal([['BRA', true], ['JPN', true]], ['BRA', 'JPN'])]),
			pins
		);
		expect(europe.zoom).toBeGreaterThan(1.5);
		expect(europe.centre[1]).toBeGreaterThan(40);
		expect(europe.centre[1]).toBeLessThan(55);
		expect(spread.zoom).toBe(1);
	});

	it('has no stop for a question with no answer yet', () => {
		expect(voyageStops(day([null, reveal([['FRA', true]], ['FRA'])]), pins)).toHaveLength(1);
	});
});
```

- [ ] **Step 3: Run the tests and see them fail**

Run: `npm test -- src/lib/game/voyage.test.ts`
Expected: FAIL with `Failed to resolve import "./voyage"`.

- [ ] **Step 4: Write `voyage.ts`**

Create `src/lib/game/voyage.ts`:

```ts
// A1 "Globe tour" (owner pick, 2026-11-30): the data of the small globe on the end screen.
import { geoArea, geoDistance } from 'd3-geo';
import type { Feature, MultiPolygon, Polygon } from 'geojson';
import { feature } from 'topojson-client';
import type { Puzzle } from '../api/types';
import { middle, type MapShape, type World } from './map';

type Point = [number, number];
export type Land = Feature<MultiPolygon, MapShape>;
export type Shade = 'ok' | 'bad' | 'miss';
export type Stop = {
	question: number;
	category: string;
	centre: Point;
	zoom: number;
	/** The colour of each country code in this question. */
	states: Map<string, Shade>;
	seals: { pin: Point; correct: boolean }[];
};

/**
 * The land of world.json for d3-geo. d3-geo reads the rings the other way round from GeoJSON, so it sees a country as the
 * whole world without it (more than half the sphere). Such a polygon is turned round.
 */
export function sphereLand(world: World): Land[] {
	return feature(world, world.objects.land)
		.features.filter((f) => f.geometry)
		.map((f) => {
			const g = f.geometry as Polygon | MultiPolygon;
			const polygons = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
			const coordinates = polygons.map((rings) =>
				geoArea({ type: 'Polygon', coordinates: rings } as Polygon) > 2 * Math.PI ? rings.map((ring) => [...ring].reverse()) : rings
			);
			return { type: 'Feature' as const, properties: f.properties as MapShape, geometry: { type: 'MultiPolygon' as const, coordinates } };
		});
}

/** The pin of each country. An overseas part has the code of its country but no pin, so it never replaces the country. */
export function pinsOf(land: Land[]): Map<string, Point> {
	const pins = new Map<string, Point>();
	for (const f of land) if (f.properties.code && f.properties.pin) pins.set(f.properties.code, f.properties.pin);
	return pins;
}

/** One stop of the tour for each answered question: where the globe looks, how near, the colours and the seals. */
export function voyageStops(puzzle: Puzzle, pins: Map<string, Point>): Stop[] {
	return puzzle.questions.flatMap((q) => {
		if (!q.reveal) return [];
		const picked = new Set(q.reveal.picks.map((p) => p.code));
		const states = new Map<string, Shade>([
			...q.reveal.picks.map((p): [string, Shade] => [p.code, p.correct ? 'ok' : 'bad']),
			...q.reveal.answers.filter((code) => !picked.has(code)).map((code): [string, Shade] => [code, 'miss'])
		]);
		const points = [...states.keys()].map((code) => pins.get(code)).filter((p): p is Point => p !== undefined);
		const centre = middle(points) ?? points[0] ?? [0, 20];
		const far = Math.max(0, ...points.map((p) => geoDistance(centre, p)));
		// Near points: zoom in so that the farthest point is near the edge (at most ×3.2). Far points: the whole globe.
		const zoom = far < 1.4 ? Math.max(1, Math.min(3.2, 0.78 / Math.sin(Math.max(far, 0.05)))) : 1;
		const seals = q.reveal.picks.flatMap((p) => {
			const pin = pins.get(p.code);
			return pin ? [{ pin, correct: p.correct }] : [];
		});
		return [{ question: q.question, category: q.category, centre, zoom, states, seals }];
	});
}
```

- [ ] **Step 5: Run the tests and see them pass**

Run: `npm test -- src/lib/game/voyage.test.ts` and `npm run check`
Expected: PASS and 0 errors.

- [ ] **Step 6: Write `VoyageGlobe.svelte`**

Create `src/lib/ui/end/VoyageGlobe.svelte`:

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	import { asset } from '$app/paths';
	import { geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath } from 'd3-geo';
	import type { Puzzle } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import type { World } from '#lib/game/map';
	import { pinsOf, sphereLand, voyageStops, type Land, type Stop } from '#lib/game/voyage';

	let { puzzle }: { puzzle: Puzzle } = $props();

	/** The turn from one question to the next, and the time at each question when the tour runs by itself. */
	const TURN_MS = 1100;
	const STAY_MS = 3200;
	const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

	let canvas = $state<HTMLCanvasElement>();
	let stops = $state<Stop[]>([]);
	let index = $state(0);
	let land: Land[] = [];
	let from: Stop | null = null;
	let at = 0;
	let frame = 0;

	const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);

	function redraw() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(draw);
	}

	function next() {
		if (stops.length < 2) return;
		from = stops[index];
		index = (index + 1) % stops.length;
		// With reduced motion, the globe jumps to the next question.
		at = reduced ? -Infinity : performance.now();
		redraw();
	}

	/** The hatch of a missed answer, in the right seal colour (as on the reveal). */
	function hatch(g: CanvasRenderingContext2D, colour: string): CanvasPattern | string {
		const tile = document.createElement('canvas');
		tile.width = tile.height = 8;
		const t = tile.getContext('2d');
		if (!t) return colour;
		t.strokeStyle = colour;
		t.lineWidth = 1.2;
		t.beginPath();
		t.moveTo(0, 8);
		t.lineTo(8, 0);
		t.moveTo(-2, 2);
		t.lineTo(2, -2);
		t.moveTo(6, 10);
		t.lineTo(10, 6);
		t.stroke();
		return g.createPattern(tile, 'repeat') ?? colour;
	}

	function draw(now: number) {
		const c = canvas;
		if (!c || !stops.length) return;
		const w = c.clientWidth;
		const h = Math.round(w * 0.86);
		const dpr = Math.min(2, devicePixelRatio || 1);
		if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
			c.style.height = `${h}px`;
			c.width = Math.round(w * dpr);
			c.height = Math.round(h * dpr);
		}
		const g = c.getContext('2d');
		if (!g || !w) return;
		const css = getComputedStyle(c);
		const col = (name: string) => css.getPropertyValue(name).trim();
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.clearRect(0, 0, w, h);

		const to = stops[index];
		const k = from ? ease(Math.min(1, (now - at) / TURN_MS)) : 1;
		const centre = from && k < 1 ? geoInterpolate(from.centre, to.centre)(k) : to.centre;
		const zoom = from && k < 1 ? from.zoom + (to.zoom - from.zoom) * k : to.zoom;
		const base = Math.min(w, h) / 2 - 6;
		const proj = geoOrthographic().rotate([-centre[0], -centre[1]]).scale(base * zoom).translate([w / 2, h / 2]).clipAngle(90);
		const path = geoPath(proj, g);

		g.save();
		g.beginPath();
		g.arc(w / 2, h / 2, base, 0, 2 * Math.PI);
		g.clip();
		g.beginPath();
		path({ type: 'Sphere' });
		g.fillStyle = col('--sea');
		g.fill();
		g.beginPath();
		path(geoGraticule10());
		g.strokeStyle = col('--sepia');
		g.globalAlpha = 0.2;
		g.lineWidth = 0.5;
		g.stroke();
		g.globalAlpha = 1;
		g.beginPath();
		for (const f of land) path(f);
		g.fillStyle = col('--vellum');
		g.fill();
		const missed = hatch(g, col('--right-seal'));
		for (const f of land) {
			const shade = to.states.get(f.properties.code ?? '');
			if (!shade) continue;
			g.beginPath();
			path(f);
			g.fillStyle = shade === 'miss' ? missed : col(shade === 'ok' ? '--right-land' : '--wrong-land');
			g.fill();
		}
		g.beginPath();
		for (const f of land) path(f);
		g.strokeStyle = col('--ink');
		g.globalAlpha = 0.5;
		g.lineWidth = 0.5;
		g.stroke();
		g.globalAlpha = 1;
		// The voyage so far: a dotted line through the middle of each question up to this one.
		const line = stops.slice(0, index + 1).map((s) => s.centre);
		if (line.length > 1) {
			g.beginPath();
			path({ type: 'LineString', coordinates: line } as import('geojson').LineString);
			g.setLineDash([3, 3]);
			g.strokeStyle = col('--ink');
			g.lineWidth = 1.3;
			g.stroke();
			g.setLineDash([]);
		}
		if (k === 1)
			for (const s of to.seals) {
				if (geoDistance(s.pin, centre) > Math.PI / 2) continue;
				const p = proj(s.pin);
				if (!p) continue;
				g.beginPath();
				g.arc(p[0] + 0.8, p[1] + 1.2, 6, 0, 2 * Math.PI);
				g.fillStyle = 'rgb(43 31 22 / 0.3)';
				g.fill();
				g.beginPath();
				g.arc(p[0], p[1], 6, 0, 2 * Math.PI);
				g.fillStyle = col(s.correct ? '--right-seal' : '--wrong-seal');
				g.fill();
				g.fillStyle = col('--on-wax');
				g.font = "700 8px 'Alegreya', Georgia, serif";
				g.textAlign = 'center';
				g.textBaseline = 'middle';
				g.fillText(s.correct ? '✓' : '✗', p[0], p[1] + 0.5);
			}
		g.restore();
		g.beginPath();
		g.arc(w / 2, h / 2, base, 0, 2 * Math.PI);
		g.strokeStyle = col('--ink');
		g.lineWidth = 1.4;
		g.stroke();
		if (k < 1) frame = requestAnimationFrame(draw);
	}

	onMount(() => {
		let alive = true;
		let visible = false;
		fetch(asset('map/world.json'))
			.then((r) => r.json())
			.then((world: World) => {
				if (!alive) return;
				land = sphereLand(world);
				stops = voyageStops(puzzle, pinsOf(land));
				redraw();
			})
			.catch((error) => console.error(error));
		const watch = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
		const size = new ResizeObserver(redraw);
		if (canvas) {
			watch.observe(canvas);
			size.observe(canvas);
		}
		const timer = reduced
			? 0
			: window.setInterval(() => {
					if (visible && document.visibilityState === 'visible') next();
				}, STAY_MS);
		return () => {
			alive = false;
			watch.disconnect();
			size.disconnect();
			clearInterval(timer);
			cancelAnimationFrame(frame);
		};
	});
</script>

<!-- A1 (owner pick, 2026-11-30). The figure stays hidden when the map data does not load. -->
<figure class="voyage" data-stamp hidden={!stops.length}>
	<button type="button" class="globe" onclick={next} aria-label="Show the next question on the globe">
		<canvas bind:this={canvas} aria-hidden="true"></canvas>
	</button>
	<figcaption>
		<span aria-live="polite">
			Question {index + 1} of {stops.length}{stops[index] ? ` · ${category(stops[index].category).short}` : ''}
		</span>
		<span class="muted">Tap the globe for the next question.</span>
	</figcaption>
	<ul class="key">
		<li><i class="right"></i>Correct</li>
		<li><i class="wrong"></i>Wrong</li>
		<li><i class="miss"></i>Missed</li>
	</ul>
</figure>

<style>
	.voyage {
		display: grid;
		gap: 0.4rem;
		margin: 0;
	}

	/* The display rule above beats the browser's own [hidden] rule, so hidden needs its own rule. */
	.voyage[hidden] {
		display: none;
	}

	.globe {
		display: block;
		width: 100%;
		padding: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}

	canvas {
		display: block;
		width: 100%;
	}

	figcaption {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.2rem 1rem;
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 1rem;
		margin: 0;
		padding: 0;
		list-style: none;
		color: var(--sepia);
		font-size: 0.9rem;
	}

	.key i {
		display: inline-block;
		width: 0.9em;
		height: 0.9em;
		margin-right: 0.35em;
		vertical-align: -0.1em;
		box-shadow: inset 0 0 0 1px var(--ink);
	}

	.right {
		background: var(--right-land);
	}

	.wrong {
		background: var(--wrong-land);
	}

	.miss {
		background: repeating-linear-gradient(135deg, var(--right-seal) 0 1px, transparent 1px 4px);
	}
</style>
```

- [ ] **Step 7: Run the checks**

Run: `npm test` and `npm run check`
Expected: PASS and 0 errors.

- [ ] **Step 8: Commit**

```bash
git add src/lib/game/d3-geo.d.ts src/lib/game/voyage.ts src/lib/game/voyage.test.ts src/lib/ui/end/VoyageGlobe.svelte
git commit -m "feat: the globe tour: a small globe turns to each question of the day"
```

---

### Task 8: F2 and G1, the two charts

**Files:**
- Create: `src/lib/ui/end/OthersChart.svelte`
- Create: `src/lib/ui/end/DaysChart.svelte`

The rules (`bandOf`, `betterThan`) have tests in Task 3. Task 9 checks the charts with phone shots.

- [ ] **Step 1: Write `OthersChart.svelte`**

Create `src/lib/ui/end/OthersChart.svelte`:

```svelte
<script lang="ts">
	import type { EndScreen } from '#lib/api/types';
	import { BAND_COUNT, BAND_FROM, BAND_SIZE, bandOf, betterThan } from '#lib/game/end';
	import { formatScore } from '#lib/game/score';

	let { end }: { end: EndScreen } = $props();

	/** The bars show only from this number of players. With fewer, the line alone says enough. */
	const CHART_FROM = 5;
	const W = 320;
	const BASE = 70;
	const TALL = 60;
	const bw = W / BAND_COUNT;

	const top = $derived(Math.max(1, ...end.bands));
	const mine = $derived(bandOf(end.score));
	const share = $derived(betterThan(end));
	const height = (n: number) => (n / top) * TALL;
</script>

<!-- F2 (owner pick, 2026-11-30): the scores of all players today, with the player's bar marked. -->
<div class="others" data-stamp>
	{#if end.players >= CHART_FROM}
		<svg viewBox="0 0 {W} 90" role="img" aria-label="The scores of all {end.players} players today. Your score is in the marked bar.">
			{#each end.bands as n, i (i)}
				<rect x={i * bw + 1} y={BASE - height(n)} width={bw - 2} height={height(n)} class:mine={i === mine} />
			{/each}
			<line x1="0" x2={W} y1={BASE + 0.5} y2={BASE + 0.5} />
			{#each [0, 100, 200, 300, 400, 500] as v (v)}
				<text x={((v - BAND_FROM) / BAND_SIZE) * bw} y="84">{v}</text>
			{/each}
			<text class="you" x={mine * bw + bw / 2} y={BASE - height(end.bands[mine]) - 5}>You</text>
		</svg>
	{/if}
	<p>
		{#if share === null}
			You are the first explorer to finish today.
		{:else}
			Better than <b>{share}%</b> of the other {formatScore(end.players - 1)} explorers today. Average {formatScore(end.average)} ·
			Best {formatScore(end.best)}.
		{/if}
	</p>
</div>

<style>
	.others {
		display: grid;
		gap: 0.3rem;
	}

	svg {
		display: block;
		width: 100%;
		max-width: 26rem;
	}

	rect {
		fill: var(--sea);
		stroke: var(--ink);
		stroke-width: 0.5;
	}

	rect.mine {
		fill: var(--ink);
	}

	line {
		stroke: var(--ink);
		stroke-width: 0.8;
	}

	text {
		fill: var(--sepia);
		font: 8px var(--font-body);
		text-anchor: middle;
	}

	text.you {
		fill: var(--ink);
		font-size: 9px;
		font-weight: 700;
	}

	p {
		margin: 0;
	}
</style>
```

- [ ] **Step 2: Write `DaysChart.svelte`**

Create `src/lib/ui/end/DaysChart.svelte`:

```svelte
<script lang="ts">
	import type { EndScreen } from '#lib/api/types';

	let { days, streak, best }: { days: EndScreen['days']; streak: number; best: number } = $props();

	const W = 320;
	const BASE = 68;
	const TALL = 54;
	const bw = $derived(W / days.length);
	const top = $derived(Math.max(1, ...days.map((d) => d.score ?? 0)));
	const finished = $derived(days.filter((d) => d.score !== null).length);
	/** A day with 0 points or less still shows a thin bar: the player played that day. */
	const height = (score: number) => Math.max(2, (Math.max(0, score) / top) * TALL);
	const short = (date: string) =>
		new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
</script>

<!-- G1 (owner pick, 2026-11-30): a bar for each of the last 14 days. A day not finished is a gap. -->
<div class="days" data-stamp>
	<p><b>Streak {streak}</b> · Best {best} · Last {days.length} days</p>
	<svg viewBox="0 0 {W} 82" role="img" aria-label="Your scores in the last {days.length} days. You finished {finished} of them.">
		{#each days as d, i (d.date)}
			{#if d.score === null}
				<circle cx={i * bw + bw / 2} cy={BASE - 2} r="1.6" />
			{:else}
				<rect x={i * bw + 2} y={BASE - height(d.score)} width={bw - 4} height={height(d.score)} class:today={i === days.length - 1} />
			{/if}
		{/each}
		<line x1="0" x2={W} y1={BASE + 0.5} y2={BASE + 0.5} />
		{#if days.length}
			<text x="0" y="80">{short(days[0].date)}</text>
			<text x={W} y="80" class="end">Today</text>
		{/if}
	</svg>
</div>

<style>
	.days {
		display: grid;
		gap: 0.3rem;
	}

	p {
		margin: 0;
	}

	svg {
		display: block;
		width: 100%;
		max-width: 26rem;
	}

	rect {
		fill: var(--sepia);
		opacity: 0.7;
	}

	rect.today {
		fill: var(--pick-seal);
		opacity: 1;
	}

	circle {
		fill: var(--sepia);
		opacity: 0.6;
	}

	line {
		stroke: var(--ink);
		stroke-width: 0.8;
	}

	text {
		fill: var(--sepia);
		font: 8px var(--font-body);
	}

	text.end {
		text-anchor: end;
	}
</style>
```

- [ ] **Step 3: Run the type check**

Run: `npm run check`
Expected: 0 errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/ui/end/OthersChart.svelte src/lib/ui/end/DaysChart.svelte
git commit -m "feat: end screen charts: the scores of all players today, and your last 14 days"
```

---

### Task 9: The end screen and its data

**Files:**
- Create: `src/lib/ui/end/EndScreen.svelte`
- Modify: `src/routes/+page.svelte`
- Delete: `src/lib/ui/ShareBox.svelte`
- Modify: the probe fake server, `/home/george/.config/Claude/side-session-notes/local_5f4de96d-9139-4acf-9dc0-20cce862633b/globe/scripts/fake.mjs`

- [ ] **Step 1: Write `EndScreen.svelte`**

Create `src/lib/ui/end/EndScreen.svelte`:

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	import type { EndScreen, Puzzle, Stats } from '#lib/api/types';
	import { category } from '#lib/game/categories';
	import { RANKS, firstView, logEntries, rankOf } from '#lib/game/end';
	import { formatScore } from '#lib/game/score';
	import { shareText, totalScore } from '#lib/game/share';
	import { formatDate } from '#lib/game/time';
	import Countdown from '#lib/ui/Countdown.svelte';
	import DaysChart from './DaysChart.svelte';
	import Logbook from './Logbook.svelte';
	import OthersChart from './OthersChart.svelte';
	import ShareMenu from './ShareMenu.svelte';
	import VoyageGlobe from './VoyageGlobe.svelte';
	import { playStamps } from './stamp';

	let { puzzle, stats, end, onzero }: { puzzle: Puzzle; stats: Stats; end: EndScreen | null; onzero: () => void } = $props();

	const total = $derived(totalScore(puzzle));
	const rank = $derived(rankOf(total));
	/** The points that show now. Null: the total. */
	let shown = $state<number | null>(null);
	let root = $state<HTMLElement>();
	/** Two columns from the width of the page. Read before the first render, so the stamps see the final layout. */
	const query = typeof matchMedia === 'undefined' ? null : matchMedia('(min-width: 46rem)');
	let wide = $state(query?.matches ?? false);

	onMount(() => {
		const update = () => (wide = query?.matches ?? false);
		query?.addEventListener('change', update);
		return () => query?.removeEventListener('change', update);
	});

	// E1: the end screen stamps in once a day, and not with reduced motion.
	onMount(() => {
		if (!root || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		if (!firstView(puzzle.date, () => localStorage)) return;
		return playStamps(root, total, (n) => (shown = n));
	});
</script>

{#snippet head()}
	<header class="head">
		<h1>Puzzle #{puzzle.number}</h1>
		<p class="muted">{formatDate(puzzle.date)}</p>
	</header>
{/snippet}

{#snippet score()}
	<p class="total display">{formatScore(shown ?? total)} <span class="muted">points</span></p>
	<!-- B1 (owner pick, 2026-11-30): the rank of the day. -->
	<div class="rank" data-stamp>
		<p class="rank-name">
			<svg viewBox="0 0 26 26" width="26" height="26" aria-hidden="true">
				<circle cx="13" cy="13" r="11" class="seal" />
				<circle cx="13" cy="13" r="8" class="ring" />
				<path d="M13 6l2 5h5l-4 3 1.6 5L13 16l-4.6 3L10 14 6 11h5z" class="star" />
			</svg>
			{rank.name}
		</p>
		<p class="ladder muted">
			{#each RANKS as name, i (name)}{#if i > 0}{' · '}{/if}{#if i === rank.index}<b>{name}</b>{:else}{name}{/if}{/each}
		</p>
		{#if rank.next}<p class="muted">{rank.next.need} more points to {rank.next.name}.</p>{/if}
	</div>
{/snippet}

{#snippet others()}
	{#if end}<OthersChart {end} />{/if}
{/snippet}

{#snippet voyage()}
	<VoyageGlobe {puzzle} />
{/snippet}

{#snippet log()}
	<Logbook entries={logEntries(puzzle)} />
{/snippet}

{#snippet share()}
	<ShareMenu text={shareText(puzzle)} />
{/snippet}

{#snippet days()}
	{#if end}
		<DaysChart days={end.days} streak={stats.currentStreak} best={stats.bestStreak} />
	{:else}
		<p>Streak: {stats.currentStreak} · Best streak: {stats.bestStreak}</p>
	{/if}
{/snippet}

{#snippet next()}
	<!-- H1 (owner pick, 2026-11-30): tomorrow's five categories above the countdown. -->
	{#if end?.tomorrow.length}
		<div class="tomorrow" data-stamp>
			<p class="muted">Tomorrow</p>
			<ul class="cats">
				{#each end.tomorrow as id, i (i)}<li class="chip">{category(id).label}</li>{/each}
			</ul>
		</div>
	{/if}
	<p>The next puzzle starts in <Countdown {onzero} /></p>
{/snippet}

<div class="end" class:wide bind:this={root}>
	{#if wide}
		<div class="col">
			{@render head()}{@render score()}{@render others()}{@render share()}{@render days()}{@render next()}
		</div>
		<div class="col">{@render voyage()}{@render log()}</div>
	{:else}
		{@render head()}{@render score()}{@render others()}{@render voyage()}{@render log()}{@render share()}{@render days()}{@render next()}
	{/if}
</div>

<style>
	.end,
	.col {
		display: grid;
		gap: 1.1rem;
		align-content: start;
		min-width: 0;
	}

	.end.wide {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 1.5rem;
	}

	.end p,
	h1 {
		margin: 0;
	}

	.head p {
		margin-top: 0.2rem;
	}

	.total {
		font-size: 3rem;
		line-height: 1;
		font-variant-numeric: tabular-nums;
	}

	.rank {
		display: grid;
		gap: 0.2rem;
	}

	.rank-name {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-family: var(--font-display);
		font-size: 1.5rem;
		color: var(--pick-text);
	}

	.seal {
		fill: var(--pick-seal);
	}

	.ring {
		fill: none;
		stroke: var(--on-wax);
		stroke-width: 1;
	}

	.star {
		fill: var(--on-wax);
	}

	.ladder b {
		color: var(--ink);
	}

	.tomorrow {
		display: grid;
		gap: 0.2rem;
	}

	.cats {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.9rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
```

- [ ] **Step 2: Load the end screen data on the home page**

In `src/routes/+page.svelte`:

1. Replace the imports of `formatScore`, `resultLines, shareText, totalScore` and `ShareBox` with one import: `import EndScreenView from '#lib/ui/end/EndScreen.svelte';`. Change the type import to `import type { EndScreen, Puzzle, Stats } from '#lib/api/types';`. Keep the other imports (`category`, `MESSAGES`, `formatDate`, `Countdown`, `resolve`, `onMount`, `api`).
2. Change the `ready` case of the `Home` type to:

```ts
	| { kind: 'ready'; puzzle: Puzzle; stats: Stats | null; end: EndScreen | null };
```

3. Replace the last two lines of the `try` block of `load` (from `const finished = …` to `home = { kind: 'ready', … }`) with:

```ts
			if (!puzzle.questions.every((q) => q.reveal)) {
				home = { kind: 'ready', puzzle, stats: null, end: null };
				return;
			}
			// Without get_end_screen (an error, or a database without the migration), the end screen shows without F2, G1 and H1.
			const [stats, end] = await Promise.all([
				api.getMyStats(),
				api.getEndScreen().catch((error: unknown) => {
					console.error(error);
					return null;
				})
			]);
			home = { kind: 'ready', puzzle, stats, end };
```

4. Replace the markup from the line `{@const puzzle = home.puzzle}` to the line `{@const answered = puzzle.questions.filter((q) => q.reveal).length}` (both included; this removes the old `intro` and `results` sections) with:

```svelte
	{@const puzzle = home.puzzle}
	{#if home.stats}
		<!-- Each load replaces `home`, so the key mounts a new end screen (and countdown) after a reload. -->
		{#key home}<EndScreenView {puzzle} stats={home.stats} end={home.end} onzero={load} />{/key}
	{:else}
		{@const answered = puzzle.questions.filter((q) => q.reveal).length}
		<section class="intro">
			<h1>Wunderlost #{puzzle.number}</h1>
			<p class="muted">{formatDate(puzzle.date)}</p>
		</section>
```

   Keep the rest of the start view (`<ol class="today">`, Play, How to play) as it is. The start view keeps its heading until the start screen work (Set Sail).

5. In `<style>`, delete the rules for `.results p`, `.total`, `table`, `th, td` and `.num`, because the end screen does not use them any more. Keep `.intro p` and `.today`.

- [ ] **Step 3: Delete ShareBox**

Run: `git rm src/lib/ui/ShareBox.svelte`

- [ ] **Step 4: Run all the checks**

Run: `npm test`, `npm run check` and `npm run build`
Expected: all tests PASS, 0 errors, and the build ends with no error.

- [ ] **Step 5: Let the probe fake server answer `get_end_screen`**

In the fake server of the probes (`fake.mjs`, function `fakeServer`), add after the `submit_picks` route:

```js
	await page.route('**/rest/v1/rpc/get_my_stats', (r) => r.fulfill({ json: { finished: 9, currentStreak: 3, bestStreak: 5 } }));
	await page.route('**/rest/v1/rpc/get_end_screen', (r) => {
		const today = new Date().toISOString().slice(0, 10);
		const day = (k) => new Date(Date.now() - k * 86400000).toISOString().slice(0, 10);
		const scores = [85, 140, null, 60, 210, 175, null, 95, null, null, null, 120, 150, 50];
		r.fulfill({
			json: {
				score: 50, players: 1285, below: 925, average: 118, best: 455,
				bands: [4, 18, 96, 212, 268, 247, 182, 121, 74, 38, 18, 7, 3, 1],
				days: scores.map((score, i) => ({ date: i === 13 ? today : day(13 - i), score })),
				tomorrow: ['flags', 'animals', 'culture', 'tech', 'food']
			}
		});
	});
```

If `fakeServer` already answers `get_my_stats`, keep its answer and add only the `get_end_screen` route. The `score` of 50 must match the total of the fake day. Change it to the total that the probe day gives.

- [ ] **Step 6: Look at it on a phone and a wide screen (headless only)**

With the fake server, play the fake day to the end in headless Chromium (the GPU flags of `launch()`), never in a visible window. Take these shots:

1. 390 × 844, scale 2: the end screen at the top, in the middle of the stamps (approximately 1.2 s after "See results"), and at the end.
2. 390 × 844: scrolled to the logbook with the first line open, and with a ×3 line.
3. 1360 × 900: the two columns.
4. 390 × 844 with `reducedMotion: 'reduce'`: everything shows at once, and the globe does not turn by itself.
5. A load of the home page a second time on the same day: no stamps.
6. `get_end_screen` answers `500`: the end screen shows the old streak line, with no chart and no "Tomorrow".

Check each shot: no sideways scroll (`scrollWidth === innerWidth`), no text over text, the globe shows land and seals, the bars and labels are readable, the Tab order follows the screen order.

- [ ] **Step 7: Commit**

```bash
git add src/lib/ui/end/EndScreen.svelte src/routes/+page.svelte
git commit -m "feat: the new end screen: globe tour, ship rank, logbook, share menu, stamps, players today, 14 days, tomorrow"
```

(`git rm` in Step 3 already staged the deletion of `ShareBox.svelte`.)

---

### Task 10: Review, the live database and the release

- [ ] **Step 1: Independent review**

Give a read-only reviewer (Sonnet) the owner decisions above, the diff from the base, the test results and the shots. The reviewer must not edit files. Fix the findings that are real, and run the affected checks again.

- [ ] **Step 2: Ask the owner**

Send the owner the phone shots and ask for the OK in this session's chat. Two actions need the OK: the migration on the live database, and the push. A relayed OK does not count.

- [ ] **Step 3: Apply the migration to the live database (after the OK)**

Use the exact commands of steps 1 to 3 of "Publish" in `README.md`. Never print `DATABASE_URL`: add `2>&1 | sed -E 's#postgres(ql)?://[^ ]+#[redacted-url]#g'` to each command.

Expected from the dry run: one migration to apply, `20261130120000_end_screen.sql`. Then run the command with `--yes` in place of `--dry-run`. This plan has no new content, so step 4 of "Publish" does not apply. The client works with and without the function, so a failure here does not break the site.

- [ ] **Step 4: Push and check the release**

Push `main` only. Then check the publish workflow run, and check that the live scripts have the new strings (for example "Better than", "Tap the globe", "Show the text"). Do not lock in on the live `/play`.
