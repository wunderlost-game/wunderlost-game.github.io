-- Spec section 8.4: private tables are closed to players, and countries are read-only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

set local role anon;
set local request.jwt.claims to '{"role": "anon"}';
select throws_ok('select * from private.questions', '42501', null, 'anon cannot read questions');
select throws_ok('select * from private.puzzles', '42501', null, 'anon cannot read puzzles');
select throws_ok('select * from private.plays', '42501', null, 'anon cannot read plays');
select lives_ok('select * from public.countries', 'anon can read countries');

set local role authenticated;
set local request.jwt.claims to '{"sub": "11111111-1111-1111-1111-111111111111", "role": "authenticated"}';
select throws_ok('select * from private.questions', '42501', null, 'a player cannot read questions');
select throws_ok('select * from private.puzzles', '42501', null, 'a player cannot read puzzles');
select throws_ok('select * from private.plays', '42501', null, 'a player cannot read plays');
select throws_ok('select * from private.settings', '42501', null, 'a player cannot read settings');
select throws_ok('select * from private.practice_days', '42501', null, 'a player cannot read practice days');
select throws_ok('select * from private.practice_plays', '42501', null, 'a player cannot read practice plays');
select throws_ok(
	$$insert into public.countries (code, name) values ('XXX', 'Nowhere')$$, '42501', null,
	'a player cannot add countries'
);

reset role;
select table_privs_are('public', 'countries', 'anon', array['SELECT'], 'anon can only read countries');
select table_privs_are('public', 'countries', 'authenticated', array['SELECT'], 'players can only read countries');
select is_empty(
	$$select p.oid::regprocedure from pg_catalog.pg_proc p
	where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
	and p.proconfig is distinct from array['search_path=pg_catalog, pg_temp']$$,
	'every game function puts pg_temp last'
);

-- A temporary type with the name of a built-in type must not run inside the game functions.
set local role authenticated;
create function pg_temp.trap(d pg_catalog.date) returns boolean language plpgsql as $$ begin raise exception 'shadowed'; end $$;
create domain pg_temp.date as pg_catalog.date check (pg_temp.trap(value));
select lives_ok('select public.get_puzzle()', 'a temporary type cannot take over get_puzzle');

reset role;
select is_empty(
	$$select c.oid::regclass from pg_catalog.pg_class c
	where c.relnamespace = 'private'::regnamespace and c.relkind = 'r' and not c.relrowsecurity$$,
	'every private table has row level security on'
);

select * from finish();
rollback;
