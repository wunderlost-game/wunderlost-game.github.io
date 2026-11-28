-- Practice days: the tester code, the question choice, the access rules and the separate stats.
begin;
create extension if not exists pgtap with schema extensions;
select plan(39);

-- Fixture: empty tables, then 7 questions. Only q1 to q5 make a valid day of difficulty 1, 1, 2, 2 and 3.
delete from private.practice_plays;
delete from private.practice_days;
delete from private.settings;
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
	('q4', 'nature', 1, 'Pick q4', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/6', null, 'approved'),
	('q5', 'culture', 2, 'Pick q5', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/7', null, 'approved'),
	('qd', 'nature', 1, 'Pick qd', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/4', null, 'draft'),
	('qf', 'food', 2, 'Pick qf', array['FRA', 'DEU', 'ITA', 'ESP'], '', 'https://example.org/5', null, 'approved');
insert into auth.users (id) values
	('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222');
create temp table ctx (day bigint, day2 bigint, ids text[]);
grant all on ctx to authenticated;

set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok($$select public.start_practice('test-code')$$, '42501', null, 'anon cannot call start_practice');
select throws_ok($$select public.get_practice_day(1)$$, '42501', null, 'anon cannot call get_practice_day');
select throws_ok(
	$$select public.submit_practice_picks(1, 1::smallint, array['FRA'])$$, '42501', null,
	'anon cannot call submit_practice_picks'
);
select throws_ok($$select public.get_my_practice_stats()$$, '42501', null, 'anon cannot call get_my_practice_stats');

set local role authenticated;
set local request.jwt.claims to '{"role": "authenticated"}';
select throws_ok(
	$$select public.start_practice('test-code')$$, 'P0001', 'not_signed_in', 'no player id raises not_signed_in'
);

set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select throws_ok(
	$$select public.start_practice('test-code')$$, 'P0001', 'not_tester', 'no stored hash raises not_tester'
);
reset role;
insert into private.settings (key, value)
values ('tester_code_sha256', encode(sha256(convert_to('test-code', 'UTF8')), 'hex'));
set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select throws_ok(
	$$select public.start_practice('wrong')$$, 'P0001', 'not_tester', 'a wrong code raises not_tester'
);
select throws_ok(
	$$select public.start_practice(null)$$, 'P0001', 'not_tester', 'a null code raises not_tester'
);

insert into ctx (day) select public.start_practice('test-code');
select isnt((select day from ctx), null, 'the right code returns a day id');
reset role;
update ctx set ids = (select question_ids from private.practice_days where id = ctx.day);
select is(
	(select array_agg(t.id order by t.id) from private.practice_days d, unnest(d.question_ids) as t (id)
		where d.id = (select day from ctx) and d.user_id = '11111111-1111-1111-1111-111111111111'),
	array['q1', 'q2', 'q3', 'q4', 'q5'], 'the day has the 5 questions of the only valid set and belongs to player A'
);
select is(
	(select array_agg(q.difficulty order by t.i) from unnest((select ids from ctx)) with ordinality as t (id, i)
		join private.questions q on q.id = t.id),
	array[1, 1, 2, 2, 3]::smallint[], 'the questions go from easy to hard: 1, 1, 2, 2, 3'
);

-- No valid day: q3 is a draft, so no approved question has difficulty 3.
update private.questions set status = 'draft' where id = 'q3';
set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is(public.start_practice('test-code'), null, 'no valid day gives null');
reset role;
update private.questions set status = 'approved' where id = 'q3';
set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';

select is(
	(select array_agg(x ->> 'prompt' order by t.i)
		from jsonb_array_elements(public.get_practice_day((select day from ctx))->'questions') with ordinality t (x, i)),
	(select array_agg('Pick ' || t.id order by t.i) from unnest((select ids from ctx)) with ordinality as t (id, i)),
	'get_practice_day gives the 5 questions in order'
);
select is((public.get_practice_day((select day from ctx))->>'number')::integer, 0, 'the number is 0');
select is(
	public.get_practice_day((select day from ctx)) -> 'questions' -> 0 -> 'terms', '[]'::jsonb,
	'each question has its terms, an empty list when it has none'
);
select is(
	(select count(*)::integer
		from jsonb_array_elements(public.get_practice_day((select day from ctx))->'questions') x
		where x->'reveal' <> 'null'::jsonb),
	0, 'no reveal before an answer'
);
select is(
	position('answers' in public.get_practice_day((select day from ctx))::text), 0, 'no answers key before an answer'
);

set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select is(public.get_practice_day((select day from ctx)), null, 'player B cannot read the day of player A');
select throws_ok(
	$$select public.submit_practice_picks((select day from ctx), 1::smallint, array['FRA'])$$,
	'P0001', 'bad_question', 'player B cannot submit on the day of player A'
);

set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select throws_ok(
	$$select public.submit_practice_picks((select day from ctx), 0::smallint, array['FRA'])$$,
	'P0001', 'bad_question', 'question 0 raises bad_question'
);
select throws_ok(
	$$select public.submit_practice_picks((select day from ctx), 6::smallint, array['FRA'])$$,
	'P0001', 'bad_question', 'question 6 raises bad_question'
);
select throws_ok(
	$$select public.submit_practice_picks((select day from ctx), 1::smallint, array[]::text[])$$,
	'P0001', 'bad_picks', 'no picks raises bad_picks'
);
select throws_ok(
	$$select public.submit_practice_picks((select day from ctx), 1::smallint,
		array['FRA', 'DEU', 'ITA', 'ESP', 'GBR'])$$,
	'P0001', 'bad_picks', '5 picks raises bad_picks'
);
select throws_ok(
	$$select public.submit_practice_picks((select day from ctx), 1::smallint, array['FRA', 'FRA'])$$,
	'P0001', 'bad_picks', 'a country twice raises bad_picks'
);
select throws_ok(
	$$select public.submit_practice_picks((select day from ctx), 1::smallint, array['FRA', 'XXX'])$$,
	'P0001', 'bad_picks', 'an unknown code raises bad_picks'
);

create temp table rev (r jsonb);
grant all on rev to authenticated;
insert into rev select public.submit_practice_picks((select day from ctx), 1::smallint, array['FRA', 'GBR']);
select is((select r->>'score' from rev), '5', 'the reveal has the score');
select is(
	(select r->'answers' from rev), '["FRA", "DEU", "ITA", "ESP"]'::jsonb, 'the reveal has the full answers'
);
select throws_ok(
	$$select public.submit_practice_picks((select day from ctx), 1::smallint, array['FRA'])$$,
	'P0001', 'already_submitted', 'a second submit raises already_submitted'
);
select is(
	(select array_agg(x->'reveal' <> 'null'::jsonb order by t.i)
		from jsonb_array_elements(public.get_practice_day((select day from ctx))->'questions') with ordinality t (x, i)),
	array[true, false, false, false, false], 'only question 1 shows a reveal'
);

reset role;
select is_empty('select * from private.plays', 'practice picks leave private.plays empty');
set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select is((public.get_my_stats()->>'finished')::integer, 0, 'practice picks leave get_my_stats unchanged');

-- Day 1 totals 5 + 60 + 60 + 10 - 5 = 130. Day 2 totals 10 - 5 + 15 + 120 - 5 = 135.
select public.submit_practice_picks((select day from ctx), 2::smallint, array['FRA', 'DEU', 'ITA']);
select public.submit_practice_picks((select day from ctx), 3::smallint, array['FRA', 'DEU', 'ITA']);
select public.submit_practice_picks((select day from ctx), 4::smallint, array['FRA']);
select public.submit_practice_picks((select day from ctx), 5::smallint, array['GBR']);
update ctx set day2 = public.start_practice('test-code');
select is(
	public.get_my_practice_stats()->>'finished', '1', 'one finished practice day (the second day has no answers)'
);
select public.submit_practice_picks((select day2 from ctx), 1::smallint, array['FRA']);
select public.submit_practice_picks((select day2 from ctx), 2::smallint, array['GBR']);
select public.submit_practice_picks((select day2 from ctx), 3::smallint, array['FRA', 'DEU', 'GBR']);
select is(public.get_my_practice_stats()->>'finished', '1', 'a practice day with 3 of 5 answers is not finished');
select public.submit_practice_picks((select day2 from ctx), 4::smallint, array['FRA', 'DEU', 'ITA', 'ESP']);
select public.submit_practice_picks((select day2 from ctx), 5::smallint, array['FRA', 'DEU', 'ITA', 'GBR']);
select is(public.get_my_practice_stats()->>'finished', '2', 'two finished practice days');
select is((public.get_my_practice_stats()->>'average')::integer, 133, 'the average is the mean day total, rounded');
select is((public.get_my_practice_stats()->>'best')::integer, 135, 'the best is the highest day total');
set local request.jwt.claims to '{"sub": "22222222-2222-2222-2222-222222222222", "role": "authenticated"}';
select is(public.get_my_practice_stats()->>'finished', '0', 'player B has no finished practice day');
select is(public.get_my_practice_stats()->'average', 'null'::jsonb, 'player B has a null average');
select is(public.get_my_practice_stats()->'best', 'null'::jsonb, 'player B has a null best');

select * from finish();
rollback;
