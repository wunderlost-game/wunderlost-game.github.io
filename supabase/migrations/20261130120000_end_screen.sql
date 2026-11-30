-- Owner picks of 2026-11-30 on the "Voyage's End" page: F2 (the scores of all players today), G1 (the last 14 days) and
-- H1 (tomorrow's categories). One call gives the end screen all three. It gives null until the player finishes today.
-- Plan: docs/plans/2026-11-30-end-screen.md, task 1.
create function public.get_end_screen() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	v_today date := (now() at time zone 'utc')::date;
	v_size integer;
	v_score integer;
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	select cardinality(z.question_ids) into v_size from private.puzzles z where z.date = v_today;
	-- No row when the player has not answered all the questions of today (or today has no puzzle).
	select sum(p.score)::integer into v_score from private.plays p
	where p.user_id = v_user and p.date = v_today
	having count(*) = v_size;
	if v_score is null then
		return null;
	end if;
	return (
		with totals as (
			select sum(p.score)::integer as total from private.plays p
			where p.date = v_today
			group by p.user_id
			having count(*) = v_size
		),
		bands as (
			-- Bands of 50 points from −100 (a day is −100 to 600 points). The last band also holds 600.
			select b.i, (
				select count(*)::integer from totals t
				where least(13, greatest(0, floor((t.total + 100) / 50.0)::integer)) = b.i
			) as n
			from generate_series(0, 13) as b (i)
		),
		days as (
			-- A day counts only when the player answered all its questions, as for the streak.
			select v_today - 13 + k as date, (
				select sum(p.score)::integer from private.plays p
				where p.user_id = v_user and p.date = v_today - 13 + k
				having count(*) = (select cardinality(z.question_ids) from private.puzzles z where z.date = v_today - 13 + k)
			) as score
			from generate_series(0, 13) as k
		)
		select jsonb_build_object(
			'score', v_score,
			'players', (select count(*) from totals),
			'below', (select count(*) from totals where total < v_score),
			-- With fewer than 5 players, these show the total of another player or its band, so they are null (owner, 2026-11-30).
			'average', (select round(avg(total))::integer from totals having count(*) >= 5),
			'best', (select max(total) from totals having count(*) >= 5),
			'bands', case when (select count(*) from totals) >= 5 then (select jsonb_agg(n order by i) from bands) end,
			'days', (select jsonb_agg(jsonb_build_object('date', date, 'score', score) order by date) from days),
			'tomorrow', coalesce((
				select jsonb_agg(q.category order by t.i)
				from private.puzzles z
				cross join unnest(z.question_ids) with ordinality as t (id, i)
				join private.questions q on q.id = t.id
				where z.date = v_today + 1
			), '[]'::jsonb)
		)
	);
end;
$$;

revoke execute on function public.get_end_screen() from public, anon;
grant execute on function public.get_end_screen() to authenticated;
