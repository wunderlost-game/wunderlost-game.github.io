-- Spec section 8.5: get_puzzle. Answers stay hidden until the player submits.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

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
update private.questions set terms = '[{"term": "q1", "definition": "A test term."}]' where id = 'q1';
insert into private.puzzles (date, number, question_ids)
values ((now() at time zone 'utc')::date, 5, array['q1', 'q2', 'q3']);
insert into auth.users (id) values
	('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');

set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok('select public.get_puzzle()', '42501', null, 'anon cannot call get_puzzle');

set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select throws_ok(
	$$select public.get_puzzle((now() at time zone 'utc')::date + 1)$$, 'P0001', 'future_puzzle',
	'a future date raises future_puzzle'
);
select is(public.get_puzzle((now() at time zone 'utc')::date - 30), null, 'a date with no puzzle gives null');
select is(public.get_puzzle() ->> 'number', '5', 'no date gives the puzzle of today (UTC)');
select is(
	jsonb_path_query_array(public.get_puzzle(), '$.questions[*].category'),
	'["food", "animals", "sports"]'::jsonb,
	'the 3 questions come in order'
);
select is(
	(public.get_puzzle() -> 'questions' -> 0) - 'reveal',
	'{"question": 1, "category": "food", "difficulty": 1, "prompt": "Pick q1",
		"terms": [{"term": "q1", "definition": "A test term."}]}'::jsonb,
	'each question has its number, category, difficulty, prompt and terms'
);
select ok(not jsonb_path_exists(public.get_puzzle(), '$.**.answers'), 'no answers before a submission');

select public.submit_picks((now() at time zone 'utc')::date, 1::smallint, array['FRA']);
select ok(
	public.get_puzzle() -> 'questions' -> 0 -> 'reveal' -> 'answers' = '["FRA", "DEU", "ITA", "ESP"]'::jsonb,
	'a submitted question has its reveal'
);
select is(public.get_puzzle() -> 'questions' -> 1 -> 'reveal', 'null'::jsonb, 'other questions stay hidden');

set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select ok(
	not jsonb_path_exists(public.get_puzzle(), '$.**.answers'),
	'another player does not see the reveal of the first player'
);

select * from finish();
rollback;
