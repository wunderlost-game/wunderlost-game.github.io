# Practice day Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In debug mode, a tester can play a practice day of 3 random approved questions. Practice scores are kept apart from the real game and have their own stats.

**Architecture:** New tables `private.practice_days` and `private.practice_plays`, and 4 new game functions. The functions follow the rules of `get_puzzle` and `submit_picks`. Only a player who sends the tester code can start a practice day. The database keeps only a SHA-256 hash of the code, because the repository is public. The client reuses `load`, `lockIn` and `next` of `src/lib/game/play.ts` with a second API object, and a new `/practice` page.

**Tech Stack:** Supabase Postgres (plpgsql, pgTAP), SvelteKit 3 with Svelte 5 runes, supabase-js, Node scripts with JSDoc, Vitest projects `server` and `db`.

- Date: 2026-11-28
- The owner chose these options in the chat on 2026-11-28: "All approved, tester code" and "Separate practice stats".

## Work rules

1. Work in the repository root on the `main` branch. Do not push. Commit only the files of this plan. Other files in the working tree (for example `content/questions/*.json`) belong to other work. Never stage them.
2. Each commit message ends with a blank line and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. This line is binding, also when your own instructions name another model.
3. Test first. Write each test, run it, and see it fail on an assertion (not on an import or a syntax error) before you write the code. Report each failure line.
4. Imports use `#lib/...`, never `$lib`. Public settings come from `$app/env/public`.
5. The Svelte components have no unit tests (Plan 4, decision 10). The controller checks them in a browser.
6. Never connect to the live project. The tests use the local stack only (`npx supabase start`; `npx supabase status` shows whether it runs).
7. Do not change `public.get_puzzle`, `public.submit_picks`, `public.get_my_stats`, `private.reveal` or any old migration. The live game must not change.
8. Write comments and docs in ASD-STE100 Simplified Technical English: one idea per sentence, active voice, no -ing forms.

## Decisions in this plan

1. **Tester code.** The table `private.settings (key, value)` holds the key `tester_code_sha256`. Its value is `encode(sha256(convert_to(code, 'UTF8')), 'hex')`. No migration holds a code or a hash. The script `npm run tester:code` makes a new random code, stores its hash and prints the code one time. With no stored hash, no code works.
2. **Question choice.** A practice day has one approved question of each difficulty, in the order 1, 2, 3, from 3 different categories. The choice is random among all valid triples. It can use questions of future puzzle days. If no valid triple exists, `start_practice` returns null.
3. **A day belongs to one player.** Only the player who started a day can read it or submit picks for it. A day never closes.
4. **Separate scores.** Practice picks go only into `private.practice_plays`. `get_my_stats` and the streak do not change. `get_my_practice_stats` gives `finished` (days with 3 answers), `average` (the rounded mean day total, or null) and `best` (the highest day total, or null).
5. **Practice stats belong to the player.** "New player" in the debug bar makes a new anonymous player, so the practice stats start again at zero. The tester code stays, because it is in `localStorage`.
6. **Tester link.** `?tester=CODE` stores the code in `localStorage` under `wunderlost-tester`. `?tester=off` removes it. The layout then removes the `tester` parameter from the address. The debug bar shows a "Practice day" link when a code is stored.
7. **Errors.** A new error name `not_tester` (wrong or missing code). The practice page shows "This tester link is not valid. Ask for a new one." with no Retry button. All other errors behave as on the play page.
8. **Function shapes.**
   - `start_practice(p_code text) returns bigint`: the new day id, or null.
   - `get_practice_day(p_day bigint) returns jsonb`: the `Puzzle` shape `{ date, number: 0, questions }`, with a reveal for each answered question. Null when the day is not the caller's.
   - `submit_practice_picks(p_day bigint, p_question smallint, p_picks text[]) returns jsonb`: the `Reveal` shape.
   - `get_my_practice_stats() returns jsonb`: `{ finished, average, best }`.

## Task 1: Database

**Files:** Create `supabase/migrations/20261128120000_practice.sql` and `supabase/tests/practice_test.sql`. Modify `supabase/tests/access_test.sql`.

- [ ] **Step 1: Write the pgTAP test `supabase/tests/practice_test.sql`.** Follow the style of `supabase/tests/submit_picks_test.sql` (`begin`, `plan(n)`, fixtures, `set local role`, `set local request.jwt.claims`, `throws_ok`, `finish()`, `rollback`). Fixture: empty `private.practice_plays`, `private.practice_days`, `private.settings`, `private.plays`, `private.puzzles` and `private.questions`. Then add these questions, so that exactly one valid triple exists:
  - `q1` food, difficulty 1, approved
  - `q2` animals, difficulty 2, approved
  - `q3` sports, difficulty 3, approved
  - `qd` nature, difficulty 1, **draft** (never chosen)
  - `qf` food, difficulty 2, approved (never chosen: same category as the only approved difficulty-1 question)

  Answers of each: `FRA, DEU, ITA, ESP`. Add the countries `FRA, DEU, ITA, ESP, GBR` with `on conflict do nothing`, as `submit_picks_test.sql` does. Two users, A and B. To change a question during the test, `reset role` first, then set the role and claims again. Store the hash of the code `test-code` in `private.settings`. Test these facts:
  1. anon cannot call each of the 4 functions (`42501`).
  2. With no `sub` claim, `start_practice('test-code')` raises `not_signed_in`.
  3. A wrong code, a null code, and the right code with no stored hash each raise `not_tester`.
  4. The right code returns a day id. The day has `question_ids = {q1,q2,q3}` and belongs to A.
  5. With `q3` changed to draft, `start_practice` returns null. Change it back after.
  6. `get_practice_day(day)` for A gives 3 questions in order, `number` 0, every `reveal` null, and no `answers` key anywhere.
  7. `get_practice_day(day)` for B gives null.
  8. `submit_practice_picks` for B on A's day raises `bad_question`. Question 0 and 4 raise `bad_question`. Empty picks, 5 picks, repeated picks and an unknown code raise `bad_picks`.
  9. A submits `{FRA, GBR}` on question 1: the reveal has `score` 50 and the full answers. A second submit on question 1 raises `already_submitted`.
  10. After that, `get_practice_day(day)` shows the reveal of question 1 only.
  11. `private.plays` stays empty, and `get_my_stats()` for A gives `finished` 0.
  12. After A answers questions 2 and 3 with 3 correct picks each, and starts a second day with no answers, `get_my_practice_stats()` for A gives `finished` 1, and `average` = `best` = the day total. For B it gives `finished` 0 and null `average` and `best`.

- [ ] **Step 2: Run `npx supabase test db` and see `practice_test.sql` fail** (the functions do not exist yet). This is the one task where a missing function counts as the expected failure, because SQL has no stub step. Report the failure line.

- [ ] **Step 3: Write the migration.**

  ```sql
  -- Wunderlost debug mode: practice days for testers. Practice scores stay apart from the real game.
  -- Plan: docs/plans/2026-11-28-practice-day.md.

  -- Values that only the database owner sets. The tester code is stored only as a SHA-256 hash.
  create table private.settings (
  	key text primary key,
  	value text not null
  );

  create table private.practice_days (
  	id bigint generated always as identity primary key,
  	user_id uuid not null references auth.users (id) on delete cascade,
  	question_ids text[] not null check (cardinality(question_ids) = 3),
  	created_at timestamptz not null default now()
  );
  create index practice_days_user_id on private.practice_days (user_id);

  create table private.practice_plays (
  	day_id bigint not null references private.practice_days (id) on delete cascade,
  	question smallint not null check (question between 1 and 3),
  	picks text[] not null,
  	results boolean[] not null,
  	score integer not null,
  	created_at timestamptz not null default now(),
  	primary key (day_id, question)
  );

  -- The same shape as private.reveal, for a practice play.
  create function private.practice_reveal(p_play private.practice_plays) returns jsonb
  language sql stable set search_path = pg_catalog, pg_temp
  as $$
  	select jsonb_build_object(
  		'question', p_play.question,
  		'picks', (
  			select jsonb_agg(jsonb_build_object('code', t.code, 'correct', t.correct) order by t.i)
  			from unnest(p_play.picks, p_play.results) with ordinality as t (code, correct, i)
  		),
  		'multiplier', private.multiplier(
  			cardinality(p_play.picks),
  			(select count(*)::integer from unnest(p_play.results) as r (ok) where not r.ok)
  		),
  		'score', p_play.score,
  		'answers', to_jsonb(q.answers),
  		'note', q.note,
  		'source', q.source,
  		'asOf', q.as_of
  	)
  	from private.practice_days d
  	join private.questions q on q.id = d.question_ids[p_play.question]
  	where d.id = p_play.day_id
  $$;

  create function public.start_practice(p_code text) returns bigint
  language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
  as $$
  declare
  	v_user uuid := auth.uid();
  	v_ids text[];
  	v_day bigint;
  begin
  	if v_user is null then
  		raise exception 'not_signed_in';
  	end if;
  	if p_code is null or not exists (
  		select 1 from private.settings s
  		where s.key = 'tester_code_sha256'
  			and s.value = encode(sha256(convert_to(p_code, 'UTF8')), 'hex')
  	) then
  		raise exception 'not_tester';
  	end if;
  	-- One random triple of difficulties 1, 2 and 3 from 3 different categories.
  	select array[a.id, b.id, c.id] into v_ids
  	from private.questions a, private.questions b, private.questions c
  	where a.status = 'approved' and b.status = 'approved' and c.status = 'approved'
  		and a.difficulty = 1 and b.difficulty = 2 and c.difficulty = 3
  		and a.category <> b.category and a.category <> c.category and b.category <> c.category
  	order by random()
  	limit 1;
  	if v_ids is null then
  		return null;
  	end if;
  	insert into private.practice_days (user_id, question_ids) values (v_user, v_ids)
  	returning id into v_day;
  	return v_day;
  end;
  $$;

  create function public.get_practice_day(p_day bigint) returns jsonb
  language plpgsql stable security definer set search_path = pg_catalog, pg_temp
  as $$
  declare
  	v_day private.practice_days;
  begin
  	select * into v_day from private.practice_days where id = p_day and user_id = auth.uid();
  	if not found then
  		return null;
  	end if;
  	return jsonb_build_object(
  		'date', (v_day.created_at at time zone 'utc')::date,
  		'number', 0,
  		'questions', (
  			select jsonb_agg(
  				jsonb_build_object(
  					'question', t.i,
  					'category', q.category,
  					'difficulty', q.difficulty,
  					'prompt', q.prompt,
  					'reveal', (
  						select private.practice_reveal(p) from private.practice_plays p
  						where p.day_id = v_day.id and p.question = t.i
  					)
  				)
  				order by t.i
  			)
  			from unnest(v_day.question_ids) with ordinality as t (id, i)
  			join private.questions q on q.id = t.id
  		)
  	);
  end;
  $$;

  create function public.submit_practice_picks(p_day bigint, p_question smallint, p_picks text[])
  returns jsonb
  language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
  as $$
  declare
  	v_user uuid := auth.uid();
  	v_day private.practice_days;
  	v_answers text[];
  	v_results boolean[];
  	v_play private.practice_plays;
  begin
  	if v_user is null then
  		raise exception 'not_signed_in';
  	end if;
  	select * into v_day from private.practice_days where id = p_day and user_id = v_user;
  	if not found or p_question is null or p_question not between 1 and 3 then
  		raise exception 'bad_question';
  	end if;
  	-- The same pick rules as public.submit_picks.
  	if p_picks is null or array_ndims(p_picks) <> 1
  		or cardinality(p_picks) not between 1 and 4
  		or (select count(distinct c) from unnest(p_picks) as c) <> cardinality(p_picks)
  		or exists (
  			select 1 from unnest(p_picks) as c
  			where not exists (select 1 from public.countries k where k.code = c)
  		)
  	then
  		raise exception 'bad_picks';
  	end if;

  	select q.answers into v_answers from private.questions q where q.id = v_day.question_ids[p_question];
  	if v_answers is null then
  		raise exception 'bad_question';
  	end if;
  	select array_agg(t.code = any (v_answers) order by t.i) into v_results
  	from unnest(p_picks) with ordinality as t (code, i);

  	insert into private.practice_plays (day_id, question, picks, results, score)
  	values (
  		v_day.id, p_question, p_picks, v_results,
  		private.score(
  			cardinality(p_picks),
  			(select count(*)::integer from unnest(v_results) as r (ok) where not r.ok)
  		)
  	)
  	on conflict do nothing
  	returning * into v_play;
  	if not found then
  		raise exception 'already_submitted';
  	end if;
  	return private.practice_reveal(v_play);
  end;
  $$;

  create function public.get_my_practice_stats() returns jsonb
  language sql stable security definer set search_path = pg_catalog, pg_temp
  as $$
  	with totals as (
  		select sum(p.score)::integer as total
  		from private.practice_days d
  		join private.practice_plays p on p.day_id = d.id
  		where d.user_id = auth.uid()
  		group by d.id
  		having count(*) = 3
  	)
  	select jsonb_build_object(
  		'finished', count(*),
  		'average', round(avg(total))::integer,
  		'best', max(total)
  	)
  	from totals
  $$;

  -- Only signed-in players (anonymous players included) call the practice functions.
  revoke execute on function private.practice_reveal(private.practice_plays) from public;
  revoke execute on function
  	public.start_practice(text), public.get_practice_day(bigint),
  	public.submit_practice_picks(bigint, smallint, text[]), public.get_my_practice_stats()
  from public, anon;
  grant execute on function
  	public.start_practice(text), public.get_practice_day(bigint),
  	public.submit_practice_picks(bigint, smallint, text[]), public.get_my_practice_stats()
  to authenticated;
  ```

- [ ] **Step 4: Add 3 checks to `supabase/tests/access_test.sql`:** anon and a player cannot read `private.settings`, `private.practice_days` or `private.practice_plays` (`42501`). Change `plan(12)` to match. The check "every game function puts pg_temp last" already covers the new functions.
- [ ] **Step 5: Run `npx supabase db reset`, then `npm run test:db`.** All tests pass. If the local content was there before, write it again (see README, "Play locally").
- [ ] **Step 6: Commit** `supabase/migrations/20261128120000_practice.sql`, `supabase/tests/practice_test.sql` and `supabase/tests/access_test.sql` with the message `feat: add practice days for testers in the database`.

## Task 2: `npm run tester:code`

**Files:** Create `scripts/content/tester.js`, `scripts/content/tester-code.js` and `scripts/content/tester.db.test.js`. Modify `package.json`.

- [ ] **Step 1: Write the failing db test** `scripts/content/tester.db.test.js` in the style of `scripts/content/debug.db.test.js` (local connection string, a transaction that always rolls back). It calls `setTesterCode(tx, 'abc')` and checks that `private.settings` holds `tester_code_sha256` = the SHA-256 hex of `abc` (compute it with `node:crypto`). A second call with `'xyz'` replaces the value (one row only).
- [ ] **Step 2: Make a stub `setTesterCode` that does nothing, and see the test fail on an assertion.**
- [ ] **Step 3: Write `scripts/content/tester.js`:**

  ```js
  /**
   * Stores the SHA-256 hash of a tester code. The database computes the hash, so it matches start_practice.
   * @param {import('postgres').Sql | import('postgres').TransactionSql} sql
   * @param {string} code
   */
  export async function setTesterCode(sql, code) {
  	await sql`
  		insert into private.settings (key, value)
  		values ('tester_code_sha256', encode(sha256(convert_to(${code}, 'UTF8')), 'hex'))
  		on conflict (key) do update set value = excluded.value`;
  }
  ```

- [ ] **Step 4: Write `scripts/content/tester-code.js`** in the style of `scripts/content/upload-content.js`. It stops with a message when `DATABASE_URL` is not set. It makes the code with `randomBytes(16).toString('base64url')`, calls `setTesterCode`, and prints: `New tester code: <code>`, then `Tester link: https://wunderlost-game.github.io/?debug&tester=<code>`, then `The old code no longer works.`
- [ ] **Step 5: Add to `package.json` scripts:** `"tester:code": "node --env-file-if-exists=.env scripts/content/tester-code.js"`.
- [ ] **Step 6: Run `npm run test:db`.** All tests pass. Run the script once against the local database only: `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run tester:code`. A variable in the shell has priority over `.env`, so the script uses the local database.
- [ ] **Step 7: Commit** the 3 new files and `package.json` with the message `feat: add npm run tester:code`.

## Task 3: Client API

**Files:** Modify `src/lib/api/types.ts`, `src/lib/api/game.ts`, `src/lib/api/game.test.ts`, `src/lib/api/client.ts`, `src/lib/game/play.ts` and `src/lib/game/play.test.ts`.

- [ ] **Step 1: Write the failing tests.**
  - `game.test.ts`, a new `describe('practiceApi')`, with the `fakeClient` helper of that file (extend it to give a different result for each function name if necessary):
    1. The first `getPuzzle()` calls `start_practice` with `{ p_code: 'code' }`, then `get_practice_day` with `{ p_day: 7 }`, and gives the puzzle.
    2. A second `getPuzzle()` calls only `get_practice_day` with the same day.
    3. When `start_practice` gives null, `getPuzzle()` gives null and calls nothing more.
    4. `submitPicks('2026-11-28', 2, ['FRA'])` after a `getPuzzle()` calls `submit_practice_picks` with `{ p_day: 7, p_question: 2, p_picks: ['FRA'] }`.
    5. `getMyPracticeStats()` calls `get_my_practice_stats`.
    6. The error `not_tester` becomes a `GameError` of kind `not_tester`.
  - `play.test.ts`: `load` with an API that throws `new GameError('not_tester')` gives phase `failed`, the message `MESSAGES.tester` and `retry` null.
- [ ] **Step 2: Add stubs (an empty `practiceApi`, no `not_tester` kind) and see each test fail on an assertion.**
- [ ] **Step 3: Write the code.**
  - `types.ts`: add `'not_tester'` to `ERROR_KINDS` after `'already_submitted'`. Add `export type PracticeStats = { finished: number; average: number | null; best: number | null };`.
  - `game.ts`: move the inner `call` function out of `gameApi` into a module function `caller(client)` that both APIs use. Add:

    ```ts
    /** The game functions that a day of play needs. */
    export type DayApi = Pick<GameApi, 'getPuzzle' | 'submitPicks'>;

    export type PracticeApi = DayApi & { getMyPracticeStats(): Promise<PracticeStats> };

    /** Debug mode: one practice day. The first getPuzzle starts the day, and later calls load it again. */
    export function practiceApi(client: RpcClient, code: string): PracticeApi {
    	const call = caller(client);
    	let day: number | null = null;
    	return {
    		async getPuzzle() {
    			day ??= await call<number | null>('start_practice', { p_code: code });
    			return day === null ? null : call<Puzzle | null>('get_practice_day', { p_day: day });
    		},
    		submitPicks: (_date, question, picks) =>
    			call<Reveal>('submit_practice_picks', { p_day: day, p_question: question, p_picks: picks }),
    		getMyPracticeStats: () => call<PracticeStats>('get_my_practice_stats')
    	};
    }
    ```

  - `play.ts`: `load(api: Pick<GameApi, 'getPuzzle'>)` and `lockIn(api: DayApi, play)` (types only). Add `tester: 'This tester link is not valid. Ask for a new one.'` to `MESSAGES`. In the `catch` of `load`, give `{ ...loading, phase: { kind: 'failed' }, message: MESSAGES.tester, retry: null }` for kind `not_tester`.
  - `client.ts`: add `export function practice(code: string): PracticeApi`. Each of its 3 functions waits for `signedIn()` first, the same as `api`.
- [ ] **Step 4: Run `npm test` and `npm run check`.** All pass, with no new warnings.
- [ ] **Step 5: Commit** with the message `feat: add the practice day API in the client`.

## Task 4: Tester link and debug bar

**Files:** Modify `src/lib/game/debug.ts`, `src/lib/game/debug.test.ts`, `src/routes/+layout.svelte` and `src/lib/ui/DebugBar.svelte`.

- [ ] **Step 1: Write the failing test** for `readTester(search: string, stored: string | null): string | null` in `debug.test.ts`:
  - no `tester` parameter keeps the stored value (`null` or a code);
  - `?tester=abc` gives `abc`;
  - `?tester=off` and `?tester=` give null.
- [ ] **Step 2: Add a stub that gives the stored value, and see the test fail on an assertion.**
- [ ] **Step 3: Write `readTester` and `export const TESTER_KEY = 'wunderlost-tester';`** in `debug.ts`.
- [ ] **Step 4: Change the layout.** In `onMount`, in its own `try`/`catch`: read the code with `readTester(location.search, localStorage.getItem(TESTER_KEY))`; store it with `setItem`, or `removeItem` when null; keep it in a `$state` variable `tester`. When the address has a `tester` parameter, remove that parameter from the address with `replaceState` from `$app/navigation`. If `replaceState` throws because the router is not ready, call it after `await tick()`. Pass `tester={tester !== null}` to `DebugBar`.
- [ ] **Step 5: Change `DebugBar.svelte`.** A prop `tester: boolean`. When it is true, show a link `Practice day` to `resolve('/practice')` with the `button` class, before "New player".
- [ ] **Step 6: Run `npm test` and `npm run check`.** Commit with the message `feat: store the tester code and link the practice day`.

## Task 5: The `/practice` page

**Files:** Create `src/routes/practice/+page.svelte`.

- [ ] **Step 1: Write the page.** It has the same flow as `src/routes/play/+page.svelte` (`run`, `start`, `submit`, `retry`, `QuestionView`, `RevealView`), with these changes:
  - `onMount` reads the code from `localStorage` (`TESTER_KEY`) in a `try`/`catch`. With no code, the page shows "Practice needs a tester link." and a Home link, and calls nothing.
  - It makes `let day = practice(code)` and uses `day` in place of `api`.
  - A heading "Practice day" and the line "Practice scores do not count for your streak or stats." show above each phase.
  - For the phase `empty`, it shows "There are not enough approved questions for a practice day." (no countdown).
  - For the phase `done`, it does not go home. It shows the total (`formatScore(totalScore(puzzle))`), the table of `resultLines(puzzle)` (the same markup as the home page), and the practice stats from `day.getMyPracticeStats()`: "Practice days: {finished} · Average: {average} · Best: {best}", with "–" for a null value. If the stats call fails, show the results without the stats line.
  - A "Practice again" button makes a new `practice(code)` object and calls `start` again. A Home link is next to it.
  - `<svelte:head><title>Practice · Wunderlost</title></svelte:head>`.
- [ ] **Step 2: Run `npm run check` and `npm run build`.** Both pass.
- [ ] **Step 3: Commit** with the message `feat: add the practice page`.

## Task 6: Docs

**Files:** Modify `README.md`.

- [ ] **Step 1:** In the debug mode section, add a "Practice day" item: what it does, how to get a tester link (`npm run tester:code` writes to the database in `DATABASE_URL`; with the `.env` value, that is the live project), that `?tester=off` removes the code, and that practice scores never change the real stats or streak. Add `npm run tester:code` to the command table.
- [ ] **Step 2: Commit** with the message `docs: explain the practice day`.

## Final checks

- `npm run check`, `npm test`, `npx supabase db reset` then `npm run test:db`, `npm run build`, `npm run content:check`. Report each result.
- The controller checks the page in a browser on the local stack: tester link, debug bar link, a full practice day, "Practice again", the stats line, a wrong code, and that the home page streak stays the same.
