-- Spec section 8.5: submit_picks. Each error, the results, the score and one submission per question.
begin;
create extension if not exists pgtap with schema extensions;
select plan(27);

-- Fixture: start from empty game tables, then add 5 questions and today's puzzle (#5) with 3 of them.
delete from private.plays;
delete from private.puzzles;
delete from private.questions;
insert into public.countries (code, name) values
	('FRA', 'France'), ('DEU', 'Germany'), ('ITA', 'Italy'), ('ESP', 'Spain'), ('GBR', 'United Kingdom')
on conflict do nothing;
insert into private.questions (id, category, difficulty, prompt, answers, note, source, as_of, status) values
	('q1', 'food', 1, 'Pick q1', array['FRA', 'DEU', 'ITA', 'ESP'], 'Note 1', 'https://example.org/1', '2026-11-27', 'approved'),
	('q2', 'animals', 2, 'Pick q2', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/2', null, 'approved'),
	('q3', 'sports', 3, 'Pick q3', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/3', null, 'approved'),
	('q4', 'nature', 1, 'Pick q4', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/4', null, 'approved'),
	('q5', 'culture', 2, 'Pick q5', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/5', null, 'approved');
insert into private.puzzles (date, number, question_ids)
values ((now() at time zone 'utc')::date, 5, array['q1', 'q2', 'q3']);
insert into auth.users (id) values
	('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');

-- Puzzles for yesterday and tomorrow, so that only the date rule can refuse them.
insert into private.puzzles (date, number, question_ids) values
	((now() at time zone 'utc')::date - 1, 4, array['q1', 'q2', 'q3']),
	((now() at time zone 'utc')::date + 1, 6, array['q1', 'q2', 'q3']);

set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['FRA'])$$, '42501', null,
	'anon cannot call submit_picks'
);

set local role authenticated;
set local request.jwt.claims to '{"role": "authenticated"}';
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['FRA'])$$,
	'P0001', 'not_signed_in', 'no player id raises not_signed_in'
);

set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
-- Past days (plan 2026-11-30-past-days): a past day with a puzzle takes answers (past_days_test.sql).
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date - 2, 1::smallint, array['FRA'])$$,
	'P0001', 'puzzle_closed', 'a day with no puzzle raises puzzle_closed'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date + 1, 1::smallint, array['FRA'])$$,
	'P0001', 'future_puzzle', 'tomorrow raises future_puzzle'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 0::smallint, array['FRA'])$$,
	'P0001', 'bad_question', 'question 0 raises bad_question'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 4::smallint, array['FRA'])$$,
	'P0001', 'bad_question', 'question 4 raises bad_question'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, null, array['FRA'])$$,
	'P0001', 'bad_question', 'a null question raises bad_question'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array[]::text[])$$,
	'P0001', 'bad_picks', 'no picks raises bad_picks'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, null)$$,
	'P0001', 'bad_picks', 'null picks raises bad_picks'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint,
		array['FRA', 'DEU', 'ITA', 'ESP', 'GBR'])$$,
	'P0001', 'bad_picks', '5 picks raises bad_picks'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['FRA', 'FRA'])$$,
	'P0001', 'bad_picks', 'a country twice raises bad_picks'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['FRA', 'XXX'])$$,
	'P0001', 'bad_picks', 'an unknown code raises bad_picks'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array[['FRA', 'DEU'], ['ITA', 'ESP']])$$,
	'P0001', 'bad_picks', 'picks in 2 dimensions raise bad_picks'
);

select is(
	public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['FRA', 'DEU', 'GBR']),
	jsonb_build_object(
		'question', 1,
		'picks', '[{"code": "FRA", "correct": true}, {"code": "DEU", "correct": true}, {"code": "GBR", "correct": false}]'::jsonb,
		'multiplier', 1,
		'score', 15,
		'answers', '["FRA", "DEU", "ITA", "ESP"]'::jsonb,
		'note', 'Note 1',
		'source', 'https://example.org/1',
		'asOf', '2026-11-27'
	),
	'the reveal has each pick with its result, the score and the full answer'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['FRA'])$$,
	'P0001', 'already_submitted', 'a second submission raises already_submitted'
);
select is(
	public.submit_picks((now() at time zone 'utc')::date, 2::smallint, array['FRA', 'DEU', 'ITA', 'ESP']) - 'answers' - 'note' - 'source' - 'asOf' - 'picks',
	'{"question": 2, "multiplier": 3, "score": 120}'::jsonb,
	'4 right picks give x3'
);
select is(
	public.submit_picks((now() at time zone 'utc')::date, 3::smallint, array['FRA', 'DEU', 'ITA', 'GBR']) - 'answers' - 'note' - 'source' - 'asOf' - 'picks',
	'{"question": 3, "multiplier": 0, "score": -5}'::jsonb,
	'4 picks with 1 wrong lose the gamble'
);

-- From the switch date S, a day has 5 questions. A day has 3 or 5 questions.
reset role;
select throws_ok(
	$$insert into private.puzzles (date, number, question_ids) values ('2000-01-01', 77, array['q1', 'q2', 'q3', 'q4'])$$,
	'23514', null, 'a puzzle day with 4 questions is not allowed'
);
update private.puzzles set question_ids = array['q1', 'q2', 'q3', 'q4', 'q5'] where date = (now() at time zone 'utc')::date;
set local role authenticated;
select is(
	public.submit_picks((now() at time zone 'utc')::date, 5::smallint, array['FRA']) ->> 'score', '10',
	'a day of 5 questions accepts question 5'
);
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 6::smallint, array['FRA'])$$,
	'P0001', 'bad_question', 'question 6 raises bad_question on a day of 5 questions'
);

set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select lives_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['ITA'])$$,
	'another player can submit the same question'
);

reset role;
update private.questions set status = 'draft' where id = 'q3';
set local role authenticated;
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 3::smallint, array['FRA'])$$,
	'P0001', 'bad_question', 'a question that is not approved raises bad_question'
);

reset role;
delete from private.questions where id = 'q2';
set local role authenticated;
select throws_ok(
	$$select public.submit_picks((now() at time zone 'utc')::date, 2::smallint, array['FRA'])$$,
	'P0001', 'bad_question', 'a missing question raises bad_question'
);

reset role;
select is(
	(select count(*)::integer from private.plays
	where user_id = '11111111-1111-1111-1111-111111111111' and question = 1),
	1, 'the first player has one play for question 1'
);
select is(
	(select results from private.plays
	where user_id = '11111111-1111-1111-1111-111111111111' and question = 1),
	array[true, true, false], 'the play keeps the result of each pick'
);
select is(
	(select array_agg(score order by question) from private.plays
	where user_id = '11111111-1111-1111-1111-111111111111'),
	array[15, 120, -5, 10], 'the plays keep the scores'
);
select is((select count(*)::integer from private.plays), 5, 'there are 5 plays in total');

select * from finish();
rollback;
