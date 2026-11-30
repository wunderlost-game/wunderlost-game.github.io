-- Past days (plan 2026-11-30-past-days): late answers, the streak without late days, and get_my_month.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- Fixture: 3 questions, puzzles on fixed dates for get_my_month, and puzzles from 2 days ago to tomorrow.
delete from private.plays;
delete from private.puzzles;
delete from private.questions;
insert into public.countries (code, name) values ('FRA', 'France') on conflict do nothing;
insert into private.questions (id, category, difficulty, prompt, answers, note, source, as_of, status) values
	('q1', 'food', 1, 'Pick q1', array['FRA'], '', 'https://example.org/1', null, 'approved'),
	('q2', 'animals', 2, 'Pick q2', array['FRA'], '', 'https://example.org/2', null, 'approved'),
	('q3', 'sports', 3, 'Pick q3', array['FRA'], '', 'https://example.org/3', null, 'approved');
insert into private.puzzles (date, number, question_ids) values
	('2026-10-30', 1, array['q1', 'q2', 'q3']),
	('2026-10-31', 2, array['q1', 'q2', 'q3']),
	('2026-11-01', 3, array['q1', 'q2', 'q3']),
	((now() at time zone 'utc')::date - 2, 102, array['q1', 'q2', 'q3']),
	((now() at time zone 'utc')::date - 1, 103, array['q1', 'q2', 'q3']),
	((now() at time zone 'utc')::date, 104, array['q1', 'q2', 'q3']),
	((now() at time zone 'utc')::date + 1, 105, array['q1', 'q2', 'q3']);
insert into auth.users (id) values
	('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');

-- Player 1 finishes 30 October on the day (3 × 10), finishes 31 October 5 days late (3 × 20), and answers 1 question of
-- 1 November.
insert into private.plays (user_id, date, question, picks, results, score, created_at)
select '11111111-1111-1111-1111-111111111111', d.date, q, array['FRA'], array[true], d.score, d.at
from (values
	('2026-10-30'::date, 10, '2026-10-30 23:59:59+00'::timestamptz),
	('2026-10-31'::date, 20, '2026-11-05 09:00:00+00'::timestamptz)
) as d (date, score, at), generate_series(1, 3) as q;
insert into private.plays (user_id, date, question, picks, results, score, created_at)
values ('11111111-1111-1111-1111-111111111111', '2026-11-01', 1, array['FRA'], array[true], 10, '2026-11-01 08:00:00+00');

set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok($$select public.get_my_month('2026-10-01')$$, '42501', null, 'anon cannot call get_my_month');

set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is(
	public.get_my_month('2026-10-15'),
	'{"first": "2026-10-30", "days": [
		{"date": "2026-10-30", "number": 1, "score": 30},
		{"date": "2026-10-31", "number": 2, "score": 60}
	]}'::jsonb,
	'a month gives its puzzle days and the totals of the finished days, late days too'
);
select is(
	public.get_my_month('2026-11-20') -> 'days' -> 0, '{"date": "2026-11-01", "number": 3, "score": null}'::jsonb,
	'a day with some answers only has no total'
);
select is(
	(select count(*)::integer from jsonb_array_elements(public.get_my_month((now() at time zone 'utc')::date) -> 'days') as d
	where (d ->> 'date')::date > (now() at time zone 'utc')::date),
	0, 'the month of today has no day after today'
);
select is(
	public.get_my_month('2026-09-01'), '{"first": "2026-10-30", "days": []}'::jsonb, 'a month with no puzzle has no days'
);
select is(
	public.get_my_stats(), '{"finished": 2, "currentStreak": 0, "bestStreak": 1}'::jsonb,
	'a day finished late counts as finished, but not in the streak'
);

-- Player 2 answers the questions of yesterday today, with submit_picks.
set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select is(
	public.submit_picks((now() at time zone 'utc')::date - 1, 1::smallint, array['FRA']) ->> 'score',
	public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['FRA']) ->> 'score',
	'yesterday takes answers, with the score rule of today'
);
select isnt(
	public.get_puzzle((now() at time zone 'utc')::date - 1) -> 'questions' -> 0 -> 'reveal', null,
	'the puzzle of yesterday shows the late answer'
);
select lives_ok(
	$$select public.submit_picks(v.date, q::smallint, array['FRA'])
	from (values ((now() at time zone 'utc')::date - 1), ((now() at time zone 'utc')::date)) as v (date),
		generate_series(2, 3) as q$$,
	'the other questions of yesterday and today take answers'
);
select is(
	public.get_my_stats(), '{"finished": 2, "currentStreak": 1, "bestStreak": 1}'::jsonb,
	'yesterday, finished late, does not join today in the streak'
);
select isnt(
	public.get_end_screen() -> 'days' -> 12 ->> 'score', null, 'yesterday, finished late, is in the last 14 days'
);

select * from finish();
rollback;
