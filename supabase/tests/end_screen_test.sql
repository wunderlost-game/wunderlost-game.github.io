-- get_end_screen: the scores of all players today (F2), the last 14 days (G1) and tomorrow's categories (H1).
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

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
	'{"score": 100, "players": 3, "below": 1, "average": null, "best": null}'::jsonb,
	'only finished players count: 100, 200 and −25; with fewer than 5 players, no average and no best (owner, 2026-11-30)'
);
select is(public.get_end_screen() -> 'bands', 'null'::jsonb, 'with fewer than 5 players, no bands (owner, 2026-11-30)');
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

-- Edge cases: player 5 finishes with 600, player 6 with 5 × −30 = −150, and player 7 with the same total as player 1 (100).
reset role;
insert into auth.users (id) values
	('55555555-5555-5555-5555-555555555555'), ('66666666-6666-6666-6666-666666666666'), ('77777777-7777-7777-7777-777777777777');
insert into private.plays (user_id, date, question, picks, results, score)
select p.u::uuid, (now() at time zone 'utc')::date, q, array['FRA'], array[true], p.s
from (values
	('55555555-5555-5555-5555-555555555555', 120),
	('66666666-6666-6666-6666-666666666666', -30),
	('77777777-7777-7777-7777-777777777777', 20)
) as p (u, s), generate_series(1, 5) as q;
set local role authenticated;
select is(public.get_end_screen() -> 'bands' -> 13, '1'::jsonb, 'a total of exactly 600 goes to band 13');
select is(public.get_end_screen() -> 'bands' -> 0, '1'::jsonb, 'a total of −150 goes to band 0');
select is((public.get_end_screen() ->> 'players')::int, 6, 'the new players count');
select is((public.get_end_screen() ->> 'below')::int, 2, 'a player with the same total is not below (strict)');
select is(
	public.get_end_screen() - 'bands' - 'days' - 'tomorrow' - 'score' - 'players' - 'below',
	'{"average": 138, "best": 600}'::jsonb,
	'from 5 players, the average (825 / 6, rounded) and the best show'
);
select is(
	public.get_end_screen() -> 'bands',
	'[1, 1, 0, 0, 2, 0, 1, 0, 0, 0, 0, 0, 0, 1]'::jsonb,
	'bands of 50 points from −100: −150 in band 0, −25 in band 1, 100 twice in band 4, 200 in band 6, 600 in band 13'
);

-- Exactly 5 players: player 7 goes. Totals 100, 200, −25, 600 and −150.
reset role;
delete from private.plays where user_id = '77777777-7777-7777-7777-777777777777';
set local role authenticated;
select is(
	(public.get_end_screen() - 'days' - 'tomorrow' - 'score' - 'below') || jsonb_build_object('bands', jsonb_typeof(public.get_end_screen() -> 'bands')),
	'{"players": 5, "average": 145, "best": 600, "bands": "array"}'::jsonb,
	'exactly 5 players: the average, the best and the bands show'
);

reset role;
delete from private.puzzles where date = (now() at time zone 'utc')::date + 1;
set local role authenticated;
select is(public.get_end_screen() -> 'tomorrow', '[]'::jsonb, 'no puzzle tomorrow gives an empty list');

select * from finish();
rollback;
