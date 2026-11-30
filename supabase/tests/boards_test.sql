-- Board names, the world board and friends (plan 2026-11-30-names-and-friends).
begin;
create extension if not exists pgtap with schema extensions;
select plan(38);

-- Fixture: empty game tables, 5 questions and a puzzle today.
delete from private.plays;
delete from private.puzzles;
delete from private.questions;
insert into public.countries (code, name) values ('FRA', 'France') on conflict do nothing;
insert into private.questions (id, category, difficulty, prompt, answers, note, source, as_of, status)
select 'q' || i, 'food', 1, 'Pick q' || i, array['FRA'], '', 'https://example.org/' || i, null, 'approved'
from generate_series(1, 5) as i;
insert into private.puzzles (date, number, question_ids)
values ((now() at time zone 'utc')::date, 100, array['q1', 'q2', 'q3', 'q4', 'q5']);

-- A, B, C, E and F have player IDs from before today. D is new today.
insert into auth.users (id, created_at) values
	('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', now() - interval '3 days'),
	('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', now() - interval '3 days'),
	('cccccccc-cccc-cccc-cccc-cccccccccccc', now() - interval '3 days'),
	('dddddddd-dddd-dddd-dddd-dddddddddddd', now()),
	('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', now() - interval '3 days'),
	('ffffffff-ffff-ffff-ffff-ffffffffffff', now() - interval '3 days'),
	('99999999-9999-9999-9999-999999999999', now() - interval '3 days');
insert into private.profiles (user_id, name, on_board, code) values
	('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'Ann', true, 'AAAAAAAA'),
	('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 'Bob', true, 'BBBBBBBB'),
	('cccccccc-cccc-cccc-cccc-cccccccccccc', 'Cy', false, 'CCCCCCCC'),
	('dddddddd-dddd-dddd-dddd-dddddddddddd', 'Dee', true, 'DDDDDDDD'),
	('ffffffff-ffff-ffff-ffff-ffffffffffff', 'Fay', true, 'FFFFFFFF');
-- Totals today: A 300, B 300, C 500 (not on the world board), D 100 (new), E 50, G 50 (no name). F answered 4 of 5.
insert into private.plays (user_id, date, question, picks, results, score)
select u.id::uuid, (now() at time zone 'utc')::date, q, array['FRA'], array[true], u.total / 5
from (values
	('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 300), ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', 300),
	('cccccccc-cccc-cccc-cccc-cccccccccccc', 500), ('dddddddd-dddd-dddd-dddd-dddddddddddd', 100),
	('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', 50), ('99999999-9999-9999-9999-999999999999', 50)
) as u (id, total), generate_series(1, 5) as q;
insert into private.plays (user_id, date, question, picks, results, score)
select 'ffffffff-ffff-ffff-ffff-ffffffffffff', (now() at time zone 'utc')::date, q, array['FRA'], array[true], 10
from generate_series(1, 4) as q;

-- Names (player E, who has no name yet).
set local role authenticated;
set local request.jwt.claims to '{"sub": "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee", "role": "authenticated"}';
select throws_ok($$select public.set_my_name('Al', true)$$, 'P0001', 'bad_name', 'a name has 3 characters or more');
select throws_ok($$select public.set_my_name('Bold 42', true)$$, 'P0001', 'bad_name', 'a name has no digits');
select throws_ok($$select public.set_my_name('Ivаn', true)$$, 'P0001', 'bad_name', 'a name has Latin letters only (this а is Cyrillic)');
select throws_ok($$select public.set_my_name('Wunderlost Team', true)$$, 'P0001', 'name_not_allowed', 'a blocked part of a name');
select throws_ok($$select public.set_my_name('Ádmin Ann', true)$$, 'P0001', 'name_not_allowed', 'a blocked part with an accent');
select throws_ok($$select public.set_my_name('Tech Support', true)$$, 'P0001', 'name_not_allowed', 'a blocked whole word');
select is(public.set_my_name('Supporter', true) ->> 'name', 'Supporter', 'a whole-word block does not match a longer word');
select is(public.set_my_name('  Zoë   Ñandú-O''Neil ', true) ->> 'name', 'Zoë Ñandú-O''Neil', 'the spaces are cleaned');
select matches(public.get_boards() -> 'profile' ->> 'code', '^[A-HJ-NP-Z2-9]{8}$', 'the first name makes a friend code');
select matches(public.suggest_name(), '^[A-Z][a-z]+ [A-Z][a-z]+$', 'a suggested name is two words');

-- A second name keeps the code.
create temp table e_code as select public.get_boards() -> 'profile' ->> 'code' as code;
select is(public.set_my_name('Bold Cartographer', false) ->> 'code', (select code from e_code), 'a new name keeps the code');
select is(public.get_boards() -> 'profile' -> 'onBoard', 'false'::jsonb, 'the player left the world board');

-- The owner blocks a typed name.
reset role;
select is(private.block_name('Bob'), 1, 'block_name changes one player');
select ok(private.is_made_up((select name from private.profiles where user_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb')), 'the blocked player gets a made-up name');
set local role authenticated;
set local request.jwt.claims to '{"sub": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "role": "authenticated"}';
select throws_ok($$select public.set_my_name('Bob', true)$$, 'P0001', 'name_not_allowed', 'a blocked player can not type a name');
select is(public.set_my_name('Swift Tern', true) ->> 'name', 'Swift Tern', 'a blocked player can take a made-up name');

-- Friends (player A).
set local request.jwt.claims to '{"sub": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "role": "authenticated"}';
select is(public.peek_code('ffff-ffff'), '{"me": false, "name": "Fay", "friend": false}'::jsonb, 'peek_code gives the name of a code');
select is(public.peek_code('ZZZZZZZZ'), null, 'peek_code of an unknown code is null');
select throws_ok($$select public.add_friend('AAAAAAAA')$$, 'P0001', 'bad_code', 'the own code is not a friend');
select throws_ok($$select public.add_friend('ZZZZZZZZ')$$, 'P0001', 'bad_code', 'an unknown code is not a friend');
select is(public.add_friend('ffffffff') ->> 'name', 'Fay', 'add_friend gives the name');
select is(public.add_friend('FFFFFFFF') ->> 'name', 'Fay', 'a second add does nothing more');
select is(
	public.get_boards() -> 'friends',
	'[{"me": true, "code": "AAAAAAAA", "name": "Ann", "total": 300}, {"me": false, "code": "FFFFFFFF", "name": "Fay", "total": null}]'::jsonb,
	'the friends board: the player and the friend, best total first'
);
set local request.jwt.claims to '{"sub": "ffffffff-ffff-ffff-ffff-ffffffffffff", "role": "authenticated"}';
select is(jsonb_array_length(public.get_boards() -> 'friends'), 2, 'the friend sees the player too');
select is(public.get_boards() -> 'world', 'null'::jsonb, 'no world board before the player finishes today');
select lives_ok($$select public.new_friend_code()$$, 'a new code');
select is(public.peek_code('FFFFFFFF'), null, 'the old code stops working');
select lives_ok($$select public.remove_friend('AAAAAAAA')$$, 'remove a friend');
select is(jsonb_array_length(public.get_boards() -> 'friends'), 1, 'the friendship ends for both players');

-- The world board.
set local request.jwt.claims to '{"sub": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "role": "authenticated"}';
select is(
	public.get_boards() -> 'world',
	'{"me": {"rank": 1, "total": 300, "status": "listed"}, "rows": [{"me": true, "name": "Ann", "rank": 1, "total": 300}, {"me": false, "name": "Swift Tern", "rank": 1, "total": 300}], "listed": 2}'::jsonb,
	'two listed players with one total share rank 1; C (off), D (new) and E (off) are not listed'
);
set local request.jwt.claims to '{"sub": "dddddddd-dddd-dddd-dddd-dddddddddddd", "role": "authenticated"}';
select is(public.get_boards() -> 'world' -> 'me', '{"rank": 3, "total": 100, "status": "new"}'::jsonb, 'a new player ID would be rank 3');
set local request.jwt.claims to '{"sub": "cccccccc-cccc-cccc-cccc-cccccccccccc", "role": "authenticated"}';
select is(public.get_boards() -> 'world' -> 'me', '{"rank": 1, "total": 500, "status": "off"}'::jsonb, 'a player off the board would be rank 1');

set local request.jwt.claims to '{"sub": "99999999-9999-9999-9999-999999999999", "role": "authenticated"}';
select is(public.get_boards() -> 'world' -> 'me', '{"rank": 3, "total": 50, "status": "no_name"}'::jsonb, 'a player with no name would be rank 3');
select is(public.get_boards() -> 'profile', 'null'::jsonb, 'no profile before the first name');
select throws_ok($$select public.add_friend('AAAAAAAA')$$, 'P0001', 'no_name', 'a friend needs a name first');
select throws_ok($$select public.new_friend_code()$$, 'P0001', 'no_name', 'a code needs a name first');

-- 50 friends at most. C gets 50 friends; then D can not add C.
reset role;
insert into auth.users (id) select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid from generate_series(1, 50) as i;
insert into private.profiles (user_id, name, code)
select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'Friend', 'ZZZZ' || translate(lpad(i::text, 4, '0'), '01', 'AB')
from generate_series(1, 50) as i;
insert into private.friends (user_id, friend_id)
select 'cccccccc-cccc-cccc-cccc-cccccccccccc', user_id from private.profiles where name = 'Friend'
union all
select user_id, 'cccccccc-cccc-cccc-cccc-cccccccccccc' from private.profiles where name = 'Friend';
set local role authenticated;
set local request.jwt.claims to '{"sub": "dddddddd-dddd-dddd-dddd-dddddddddddd", "role": "authenticated"}';
select throws_ok($$select public.add_friend('CCCCCCCC')$$, 'P0001', 'too_many_friends', 'a player has 50 friends at most');

-- Only signed-in players.
set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok($$select public.get_boards()$$, '42501', null, 'anon can not call get_boards');

select * from finish();
rollback;
