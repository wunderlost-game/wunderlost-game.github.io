-- Wunderlost debug mode: practice days for testers. Practice scores stay apart from the real game.
-- Plan: docs/plans/2026-11-28-practice-day.md.

-- Values that only the database owner sets. The tester code is stored only as a SHA-256 hash.
create table private.settings (
	key text primary key,
	value text not null
);

create table private.practice_days (
	id bigint generated always as identity primary key,
	user_id uuid not null references auth.users (id) on delete cascade,
	question_ids text[] not null check (cardinality(question_ids) = 3),
	created_at timestamptz not null default now()
);
create index practice_days_user_id on private.practice_days (user_id);

create table private.practice_plays (
	day_id bigint not null references private.practice_days (id) on delete cascade,
	question smallint not null check (question between 1 and 3),
	picks text[] not null,
	results boolean[] not null,
	score integer not null,
	created_at timestamptz not null default now(),
	primary key (day_id, question)
);

-- Spec section 8.4: Row Level Security is on for every table. Only the game functions read these tables.
alter table private.settings enable row level security;
alter table private.practice_days enable row level security;
alter table private.practice_plays enable row level security;

-- The same shape as private.reveal, for a practice play.
create function private.practice_reveal(p_play private.practice_plays) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp
as $$
	select jsonb_build_object(
		'question', p_play.question,
		'picks', (
			select jsonb_agg(jsonb_build_object('code', t.code, 'correct', t.correct) order by t.i)
			from unnest(p_play.picks, p_play.results) with ordinality as t (code, correct, i)
		),
		'multiplier', private.multiplier(
			cardinality(p_play.picks),
			(select count(*)::integer from unnest(p_play.results) as r (ok) where not r.ok)
		),
		'score', p_play.score,
		'answers', to_jsonb(q.answers),
		'note', q.note,
		'source', q.source,
		'asOf', q.as_of
	)
	from private.practice_days d
	join private.questions q on q.id = d.question_ids[p_play.question]
	where d.id = p_play.day_id
$$;

create function public.start_practice(p_code text) returns bigint
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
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
	-- One random triple of difficulties 1, 2 and 3 from 3 different categories.
	-- shortcut: the cross join grows with the cube of the question count. Pick a, then b, then c when a difficulty has more than ~150 questions.
	select array[a.id, b.id, c.id] into v_ids
	from private.questions a, private.questions b, private.questions c
	where a.status = 'approved' and b.status = 'approved' and c.status = 'approved'
		and a.difficulty = 1 and b.difficulty = 2 and c.difficulty = 3
		and a.category <> b.category and a.category <> c.category and b.category <> c.category
	order by random()
	limit 1;
	if v_ids is null then
		return null;
	end if;
	insert into private.practice_days (user_id, question_ids) values (v_user, v_ids)
	returning id into v_day;
	return v_day;
end;
$$;

create function public.get_practice_day(p_day bigint) returns jsonb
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

create function public.submit_practice_picks(p_day bigint, p_question smallint, p_picks text[])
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
	if not found or p_question is null or p_question not between 1 and 3 then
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

create function public.get_my_practice_stats() returns jsonb
language sql stable security definer set search_path = pg_catalog, pg_temp
as $$
	with totals as (
		select sum(p.score)::integer as total
		from private.practice_days d
		join private.practice_plays p on p.day_id = d.id
		where d.user_id = auth.uid()
		group by d.id
		having count(*) = 3
	)
	select jsonb_build_object(
		'finished', count(*),
		'average', round(avg(total))::integer,
		'best', max(total)
	)
	from totals
$$;

-- Only signed-in players (anonymous players included) call the practice functions.
revoke execute on function private.practice_reveal(private.practice_plays) from public;
revoke execute on function
	public.start_practice(text), public.get_practice_day(bigint),
	public.submit_practice_picks(bigint, smallint, text[]), public.get_my_practice_stats()
from public, anon;
grant execute on function
	public.start_practice(text), public.get_practice_day(bigint),
	public.submit_practice_picks(bigint, smallint, text[]), public.get_my_practice_stats()
to authenticated;
