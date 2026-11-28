-- Owner decision of 2026-11-28: 5 questions a day. The days before the switch date S keep their 3 questions.
-- The schedule sets S (scripts/content/rules.js). The database accepts a day of 3 and a day of 5 questions.

alter table private.puzzles drop constraint puzzles_question_ids_check,
	add constraint puzzles_question_ids_check check (cardinality(question_ids) in (3, 5));
alter table private.plays drop constraint plays_question_check,
	add constraint plays_question_check check (question between 1 and 5);
alter table private.practice_days drop constraint practice_days_question_ids_check,
	add constraint practice_days_question_ids_check check (cardinality(question_ids) in (3, 5));
alter table private.practice_plays drop constraint practice_plays_question_check,
	add constraint practice_plays_question_check check (question between 1 and 5);

-- The same function as in 20261127120200_play.sql. Only the question number check changed.
create or replace function public.submit_picks(p_date date, p_question smallint, p_picks text[]) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	v_puzzle private.puzzles;
	v_answers text[];
	v_results boolean[];
	v_play private.plays;
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	if p_date is distinct from (now() at time zone 'utc')::date then
		raise exception 'puzzle_closed';
	end if;
	select * into v_puzzle from private.puzzles where date = p_date;
	if not found then
		raise exception 'puzzle_closed';
	end if;
	if p_question is null or p_question not between 1 and cardinality(v_puzzle.question_ids) then
		raise exception 'bad_question';
	end if;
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

	select q.answers into v_answers from private.questions q
	where q.id = v_puzzle.question_ids[p_question] and q.status = 'approved';
	if v_answers is null then
		raise exception 'bad_question';
	end if;
	select array_agg(t.code = any (v_answers) order by t.i) into v_results
	from unnest(p_picks) with ordinality as t (code, i);

	insert into private.plays (user_id, date, question, picks, results, score)
	values (
		v_user, p_date, p_question, p_picks, v_results,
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
	return private.reveal(v_play);
end;
$$;

-- A day is finished when the player answered all its questions: 3 before S, 5 from S on.
create or replace function public.get_my_stats() returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
	with finished as (
		select p.date from private.plays p
		where p.user_id = auth.uid()
		group by p.date
		having count(*) = (select cardinality(z.question_ids) from private.puzzles z where z.date = p.date)
	),
	runs as (
		-- Consecutive dates have the same date minus row number.
		select max(f.date) as last, count(*)::integer as length
		from (select date, date - (row_number() over (order by date))::integer as grp from finished) f
		group by f.grp
	)
	select jsonb_build_object(
		'finished', (select count(*) from finished),
		'currentStreak', coalesce(
			(select r.length from runs r where r.last >= (now() at time zone 'utc')::date - 1), 0
		),
		'bestStreak', coalesce((select max(r.length) from runs r), 0)
	)
$$;

-- The same function as in 20261128120000_practice.sql, with 5 questions in place of 3.
create or replace function public.start_practice(p_code text) returns bigint
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	-- The difficulty of each question, easy to hard. Keep it the same as LEVELS in scripts/content/rules.js.
	v_levels integer[] := array[1, 1, 2, 2, 3];
	v_categories text[];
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
	-- One random list of categories: a different category for each question, each with an approved question of
	-- that difficulty. The search grows with the number of categories (9), not with the number of questions.
	with recursive pairs as (
		select distinct q.category, q.difficulty from private.questions q where q.status = 'approved'
	),
	walk (n, categories) as (
		select 0, array[]::text[]
		union all
		select w.n + 1, w.categories || p.category
		from walk w
		join pairs p on p.difficulty = v_levels[w.n + 1] and p.category <> all (w.categories)
		where w.n < cardinality(v_levels)
	)
	select w.categories into v_categories from walk w where w.n = cardinality(v_levels) order by random() limit 1;
	if v_categories is null then
		return null;
	end if;
	select array_agg((
		select q.id from private.questions q
		where q.status = 'approved' and q.category = v_categories[t.i] and q.difficulty = t.level
		order by random()
		limit 1
	) order by t.i) into v_ids
	from unnest(v_levels) with ordinality as t (level, i);
	insert into private.practice_days (user_id, question_ids) values (v_user, v_ids)
	returning id into v_day;
	return v_day;
end;
$$;

-- The same function as in 20261128120000_practice.sql. Only the question number check changed.
create or replace function public.submit_practice_picks(p_day bigint, p_question smallint, p_picks text[])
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
	if not found or p_question is null or p_question not between 1 and cardinality(v_day.question_ids) then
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

-- A practice day is finished when the player answered all its questions.
create or replace function public.get_my_practice_stats() returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
	with totals as (
		select sum(p.score)::integer as total
		from private.practice_days d
		join private.practice_plays p on p.day_id = d.id
		where d.user_id = auth.uid()
		group by d.id
		having count(*) = cardinality(d.question_ids)
	)
	select jsonb_build_object(
		'finished', count(*),
		'average', round(avg(total))::integer,
		'best', max(total)
	)
	from totals
$$;
