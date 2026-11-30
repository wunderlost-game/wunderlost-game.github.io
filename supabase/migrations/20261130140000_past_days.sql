-- Past days (owner, 2026-11-30: "C, no streak but add colored outlines based on the rank").
-- Plan: docs/plans/2026-11-30-past-days.md.
-- A player can answer the questions of a past day. Those answers are late: their UTC date (created_at) is after the day.
-- A day finished late goes in the last 14 days of get_end_screen (no change there), but not in the streak.

-- The same function as in 20261128160100_five_questions.sql. Only the date rule changed: a past day takes answers.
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
	if p_date > (now() at time zone 'utc')::date then
		raise exception 'future_puzzle';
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

-- The same function as in 20261128160100_five_questions.sql. The streak counts only the days finished on time: no answer
-- of the day has a later UTC date.
create or replace function public.get_my_stats() returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
	with finished as (
		select p.date, bool_and((p.created_at at time zone 'utc')::date <= p.date) as on_time
		from private.plays p
		where p.user_id = auth.uid()
		group by p.date
		having count(*) = (select cardinality(z.question_ids) from private.puzzles z where z.date = p.date)
	),
	runs as (
		-- Consecutive dates have the same date minus row number.
		select max(f.date) as last, count(*)::integer as length
		from (select date, date - (row_number() over (order by date))::integer as grp from finished where on_time) f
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

-- C, the calendar of the score screen: the puzzle days of the month of p_month up to today, with the player's total of
-- each finished day (late days too). "first" is the date of the first puzzle, so the calendar knows where to stop.
create function public.get_my_month(p_month date) returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
	with bounds as (
		select
			date_trunc('month', p_month::timestamp)::date as start,
			(date_trunc('month', p_month::timestamp) + interval '1 month')::date as stop,
			(now() at time zone 'utc')::date as today
	)
	select jsonb_build_object(
		'first', (select min(z.date) from private.puzzles z, bounds b where z.date <= b.today),
		'days', coalesce((
			select jsonb_agg(
				jsonb_build_object(
					'date', z.date,
					'number', z.number,
					'score', (
						select sum(p.score)::integer from private.plays p
						where p.user_id = auth.uid() and p.date = z.date
						having count(*) = cardinality(z.question_ids)
					)
				)
				order by z.date
			)
			from private.puzzles z, bounds b
			where z.date >= b.start and z.date < b.stop and z.date <= b.today
		), '[]'::jsonb)
	)
$$;

revoke execute on function public.get_my_month(date) from public, anon;
grant execute on function public.get_my_month(date) to authenticated;
