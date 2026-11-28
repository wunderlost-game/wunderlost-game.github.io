-- Terms that the game explains with a tap or a hover. A definition must not give an answer away
-- (content rule in scripts/content/validate.js). The terms show before the reveal, like the prompt.
alter table private.questions add column terms jsonb not null default '[]'::jsonb;

create or replace function public.get_puzzle(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_today date := (now() at time zone 'utc')::date;
	v_date date := coalesce(p_date, v_today);
	v_puzzle private.puzzles;
begin
	if v_date > v_today then
		raise exception 'future_puzzle';
	end if;
	select * into v_puzzle from private.puzzles where date = v_date;
	if not found then
		return null;
	end if;
	return jsonb_build_object(
		'date', v_puzzle.date,
		'number', v_puzzle.number,
		'questions', (
			select jsonb_agg(
				jsonb_build_object(
					'question', t.i,
					'category', q.category,
					'difficulty', q.difficulty,
					'prompt', q.prompt,
					'terms', q.terms,
					'reveal', (
						select private.reveal(p) from private.plays p
						where p.user_id = auth.uid() and p.date = v_date and p.question = t.i
					)
				)
				order by t.i
			)
			from unnest(v_puzzle.question_ids) with ordinality as t (id, i)
			join private.questions q on q.id = t.id
		)
	);
end;
$$;

create or replace function public.get_practice_day(p_day bigint) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_day private.practice_days;
begin
	select * into v_day from private.practice_days where id = p_day and user_id = auth.uid();
	if not found then
		return null;
	end if;
	return jsonb_build_object(
		'date', (v_day.created_at at time zone 'utc')::date,
		'number', 0,
		'questions', (
			select jsonb_agg(
				jsonb_build_object(
					'question', t.i,
					'category', q.category,
					'difficulty', q.difficulty,
					'prompt', q.prompt,
					'terms', q.terms,
					'reveal', (
						select private.practice_reveal(p) from private.practice_plays p
						where p.day_id = v_day.id and p.question = t.i
					)
				)
				order by t.i
			)
			from unnest(v_day.question_ids) with ordinality as t (id, i)
			join private.questions q on q.id = t.id
		)
	);
end;
$$;
