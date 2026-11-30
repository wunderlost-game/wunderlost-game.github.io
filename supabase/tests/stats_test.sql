-- Spec section 8.5: get_my_stats. Finished puzzles, current streak and best streak over gaps.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

-- Fixture: start from empty game tables, then add 3 questions and today's puzzle (#5).
delete from private.plays;
delete from private.puzzles;
delete from private.questions;
insert into public.countries (code, name) values
	('FRA', 'France'), ('DEU', 'Germany'), ('ITA', 'Italy'), ('ESP', 'Spain'), ('GBR', 'United Kingdom')
on conflict do nothing;
insert into private.questions (id, category, difficulty, prompt, answers, note, source, as_of, status) values
	('q1', 'food', 1, 'Pick q1', array['FRA', 'DEU', 'ITA', 'ESP'], 'Note 1', 'https://example.org/1', '2026-11-27', 'approved'),
	('q2', 'animals', 2, 'Pick q2', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/2', null, 'approved'),
	('q3', 'sports', 3, 'Pick q3', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/3', null, 'approved');
insert into private.puzzles (date, number, question_ids)
values ((now() at time zone 'utc')::date, 5, array['q1', 'q2', 'q3']);
insert into auth.users (id) values
	('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');

-- Puzzles for the 7 days before today. Today has puzzle #5 from the fixture.
insert into private.puzzles (date, number, question_ids)
select (now() at time zone 'utc')::date - d, 100 - d, array['q1', 'q2', 'q3'] from generate_series(1, 7) as d;

-- Player 1 finishes days -7, -6 and -5 (best streak 3), skips -4 and -3, finishes -2 and -1
-- (current streak 2), and plays only 2 questions today (not finished).
-- The answers of a past day have the time of that day: answers after the day are late and not in the streak.
insert into private.plays (user_id, date, question, picks, results, score, created_at)
select '11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date - d, q, array['FRA'], array[true], 100,
	((now() at time zone 'utc')::date - d)::timestamp at time zone 'utc'
from unnest(array[7, 6, 5, 2, 1]) as d, generate_series(1, 3) as q;
insert into private.plays (user_id, date, question, picks, results, score)
select '11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date, q, array['FRA'], array[true], 100
from generate_series(1, 2) as q;

-- Player 2 last finished a puzzle 2 days ago.
insert into private.plays (user_id, date, question, picks, results, score, created_at)
select '22222222-2222-2222-2222-222222222222', (now() at time zone 'utc')::date - 2, q, array['FRA'], array[true], 100,
	((now() at time zone 'utc')::date - 2)::timestamp at time zone 'utc'
from generate_series(1, 3) as q;

set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok('select public.get_my_stats()', '42501', null, 'anon cannot call get_my_stats');

set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is(
	public.get_my_stats(), '{"finished": 5, "currentStreak": 2, "bestStreak": 3}'::jsonb,
	'a streak continues up to yesterday, and a gap ends a streak'
);

set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select is(
	public.get_my_stats(), '{"finished": 1, "currentStreak": 0, "bestStreak": 1}'::jsonb,
	'a streak that ended 2 days ago is not current'
);

set local request.jwt.claims to '{"sub": "33333333-3333-3333-3333-333333333333", "role": "authenticated"}';
select is(
	public.get_my_stats(), '{"finished": 0, "currentStreak": 0, "bestStreak": 0}'::jsonb,
	'a new player has no stats'
);

reset role;
insert into private.plays (user_id, date, question, picks, results, score)
values ('11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date, 3, array['FRA'], array[true], 100);
set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is(
	public.get_my_stats(), '{"finished": 6, "currentStreak": 3, "bestStreak": 3}'::jsonb,
	'finishing today adds today to the current streak'
);

-- A day of 5 questions is finished only after 5 plays.
reset role;
update private.puzzles set question_ids = array['q1', 'q2', 'q3', 'q1', 'q2'] where date = (now() at time zone 'utc')::date;
set local role authenticated;
select is(
	public.get_my_stats(), '{"finished": 5, "currentStreak": 2, "bestStreak": 3}'::jsonb,
	'3 plays on a day of 5 questions do not finish the day'
);
reset role;
insert into private.plays (user_id, date, question, picks, results, score)
select '11111111-1111-1111-1111-111111111111', (now() at time zone 'utc')::date, q, array['FRA'], array[true], 10
from generate_series(4, 5) as q;
set local role authenticated;
select is(
	public.get_my_stats(), '{"finished": 6, "currentStreak": 3, "bestStreak": 3}'::jsonb,
	'5 plays on a day of 5 questions finish the day'
);

select * from finish();
rollback;
