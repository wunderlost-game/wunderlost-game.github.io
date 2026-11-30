-- Board names, the world board and friends (owner, 2026-11-30: "Yes, plan it" with the defaults of the main session, and
-- "also add the ability to add friends by sharing a unique share code"). Plan: docs/plans/2026-11-30-names-and-friends.md.

-- A board name and a friend code. A player has a row only after they choose a name.
create table private.profiles (
	user_id uuid primary key references auth.users (id) on delete cascade,
	name text not null,
	-- "Show me on the world board". Friends see the player when this is false too.
	on_board boolean not null default true,
	-- The owner blocked a typed name of this player (private.block_name). The player can only take made-up names.
	blocked boolean not null default false,
	-- 8 characters with no 0, O, 1 or I. The game shows it as "K7QX-M2PA".
	code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{8}$'),
	updated_at timestamptz not null default now()
);
alter table private.profiles enable row level security;

-- A friendship has two rows: (a, b) and (b, a).
create table private.friends (
	user_id uuid not null references private.profiles (user_id) on delete cascade,
	friend_id uuid not null references private.profiles (user_id) on delete cascade,
	created_at timestamptz not null default now(),
	primary key (user_id, friend_id),
	check (user_id <> friend_id)
);
alter table private.friends enable row level security;

-- The words of the made-up names ("Bold Cartographer").
create table private.name_words (
	kind text not null check (kind in ('adjective', 'noun')),
	word text not null check (word ~ '^[A-Z][a-z]+$'),
	primary key (kind, word)
);
alter table private.name_words enable row level security;

insert into private.name_words (kind, word)
select 'adjective', unnest(array[
	'Bold', 'Brave', 'Bright', 'Calm', 'Clever', 'Curious', 'Daring', 'Eager', 'Fearless', 'Gentle',
	'Golden', 'Hardy', 'Honest', 'Jolly', 'Keen', 'Kind', 'Lucky', 'Merry', 'Mighty', 'Nimble',
	'Noble', 'Northern', 'Patient', 'Plucky', 'Proud', 'Quick', 'Quiet', 'Restless', 'Salty', 'Southern',
	'Steady', 'Swift', 'Tireless', 'Trusty', 'Valiant', 'Wandering', 'Wary', 'Windward', 'Wise', 'Witty'
])
union all
select 'noun', unnest(array[
	'Albatross', 'Anchor', 'Astrolabe', 'Beacon', 'Cartographer', 'Comet', 'Compass', 'Cormorant', 'Courier', 'Drifter',
	'Explorer', 'Falcon', 'Gull', 'Harbour', 'Heron', 'Island', 'Kestrel', 'Lantern', 'Lighthouse', 'Mapmaker',
	'Mariner', 'Meridian', 'Narwhal', 'Nomad', 'Osprey', 'Pathfinder', 'Pelican', 'Petrel', 'Pilgrim', 'Pilot',
	'Puffin', 'Rover', 'Seafarer', 'Sextant', 'Skipper', 'Starling', 'Surveyor', 'Tern', 'Voyager', 'Wayfarer'
]);

-- A typed name must not contain these words. whole: only a whole word of the name matches; else any part of the name.
create table private.blocked_words (
	word text primary key check (word ~ '^[a-z]+$'),
	whole boolean not null
);
alter table private.blocked_words enable row level security;

-- Names that look like the game itself. Task 1 adds the list of bad words in a second migration.
insert into private.blocked_words (word, whole) values
	('wunderlost', false), ('admin', false), ('moderator', false), ('official', false), ('support', true);

-- A friend code: 8 random characters from an alphabet of 32 (no 0, O, 1 or I). 256 is a multiple of 32, so each
-- character is equally likely.
create function private.new_code() returns text
language sql volatile set search_path = pg_catalog, pg_temp
as $$
	select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(b.bytes, i) % 32 + 1, 1), '' order by i)
	from (select extensions.gen_random_bytes(8) as bytes) as b, generate_series(0, 7) as i
$$;

create function private.made_up_name() returns text
language sql volatile set search_path = pg_catalog, pg_temp
as $$
	select (select w.word from private.name_words w where w.kind = 'adjective' order by random() limit 1)
		|| ' ' || (select w.word from private.name_words w where w.kind = 'noun' order by random() limit 1)
$$;

create function private.is_made_up(p_name text) returns boolean
language sql stable set search_path = pg_catalog, pg_temp
as $$
	select exists (
		select 1 from private.name_words a, private.name_words n
		where a.kind = 'adjective' and n.kind = 'noun' and a.word || ' ' || n.word = p_name
	)
$$;

-- The name as the game keeps it: no space at the ends, one space between words. Errors: bad_name (3 to 24 characters:
-- Latin letters, spaces, hyphens and apostrophes; a letter at each end), name_not_allowed (a blocked word, or a typed
-- name from a blocked player). Made-up names are always allowed.
create function private.clean_name(p_name text, p_blocked boolean) returns text
language plpgsql stable set search_path = pg_catalog, pg_temp
as $$
declare
	v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
	v_flat text;
	v_words text[];
begin
	if char_length(v_name) not between 3 and 24
		or v_name !~ '^[A-Za-zÀ-ÖØ-öø-ɏ]([A-Za-zÀ-ÖØ-öø-ɏ ''-]*[A-Za-zÀ-ÖØ-öø-ɏ])?$'
	then
		raise exception 'bad_name';
	end if;
	if private.is_made_up(v_name) then
		return v_name;
	end if;
	if p_blocked then
		raise exception 'name_not_allowed';
	end if;
	-- Without accents, "Fück" is "fuck".
	v_flat := translate(
		lower(v_name),
		'àáâãäåāăą' || 'çćč' || 'ď' || 'èéêëēĕėęě' || 'ğ' || 'ìíîïĩīĭįı' || 'łľ' || 'ñńň' || 'òóôõöøōŏő' || 'ř' || 'śšşß' || 'ťţ'
			|| 'ùúûüũūŭůűų' || 'ýÿ' || 'źżž',
		'aaaaaaaaa' || 'ccc' || 'd' || 'eeeeeeeee' || 'g' || 'iiiiiiiii' || 'll' || 'nnn' || 'ooooooooo' || 'r' || 'ssss' || 'tt'
			|| 'uuuuuuuuuu' || 'yy' || 'zzz'
	);
	v_words := regexp_split_to_array(v_flat, '[^a-z]+');
	v_flat := regexp_replace(v_flat, '[^a-z]', '', 'g');
	if exists (
		select 1 from private.blocked_words w
		where (w.whole and w.word = any (v_words)) or (not w.whole and strpos(v_flat, w.word) > 0)
	) then
		raise exception 'name_not_allowed';
	end if;
	return v_name;
end;
$$;

-- The player of a friend code. The code can have small letters, spaces and hyphens ("k7qx-m2pa").
create function private.code_owner(p_code text) returns uuid
language sql stable set search_path = pg_catalog, pg_temp
as $$
	select p.user_id from private.profiles p
	where p.code = regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g')
$$;

create function private.profile_json(p_user uuid) returns jsonb
language sql stable set search_path = pg_catalog, pg_temp
as $$
	select jsonb_build_object('name', p.name, 'onBoard', p.on_board, 'code', p.code)
	from private.profiles p where p.user_id = p_user
$$;

-- A new made-up name. The player sees it before they save it.
create function public.suggest_name() returns text
language sql volatile security definer set search_path = pg_catalog, pg_temp
as $$
	select private.made_up_name()
$$;

-- Saves the name of the player and "show me on the world board". The first call also makes the friend code.
create function public.set_my_name(p_name text, p_on_board boolean) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	v_name text;
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	v_name := private.clean_name(
		p_name, coalesce((select p.blocked from private.profiles p where p.user_id = v_user), false)
	);
	loop
		update private.profiles set name = v_name, on_board = coalesce(p_on_board, true), updated_at = now()
		where user_id = v_user;
		exit when found;
		begin
			insert into private.profiles (user_id, name, on_board, code)
			values (v_user, v_name, coalesce(p_on_board, true), private.new_code());
			exit;
		exception when unique_violation then
			-- The new code was taken, or another call of this player made the row first. Try again.
		end;
	end loop;
	return private.profile_json(v_user);
end;
$$;

-- A new friend code. The old code stops working. Friends stay friends.
create function public.new_friend_code() returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	if not exists (select 1 from private.profiles p where p.user_id = v_user) then
		raise exception 'no_name';
	end if;
	loop
		begin
			update private.profiles set code = private.new_code(), updated_at = now() where user_id = v_user;
			exit;
		exception when unique_violation then
			-- The new code was taken. Try again.
		end;
	end loop;
	return private.profile_json(v_user);
end;
$$;

-- The name behind a friend code, before the player adds the friend. Null: no player has this code.
create function public.peek_code(p_code text) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	v_owner uuid;
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	v_owner := private.code_owner(p_code);
	if v_owner is null then
		return null;
	end if;
	return jsonb_build_object(
		'name', (select p.name from private.profiles p where p.user_id = v_owner),
		'me', v_owner = v_user,
		'friend', exists (select 1 from private.friends f where f.user_id = v_user and f.friend_id = v_owner)
	);
end;
$$;

-- Both players become friends. The player who shared the code agreed when they shared it. Errors: no_name (the
-- player has no name yet), bad_code (no player has this code, or it is the player's own code), too_many_friends (50).
create function public.add_friend(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	v_owner uuid;
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	if not exists (select 1 from private.profiles p where p.user_id = v_user) then
		raise exception 'no_name';
	end if;
	v_owner := private.code_owner(p_code);
	if v_owner is null or v_owner = v_user then
		raise exception 'bad_code';
	end if;
	if not exists (select 1 from private.friends f where f.user_id = v_user and f.friend_id = v_owner) then
		-- shortcut: two adds at the same time can pass 50 by one or two; add a lock if that ever matters.
		if (select count(*) from private.friends f where f.user_id = v_user) >= 50
			or (select count(*) from private.friends f where f.user_id = v_owner) >= 50
		then
			raise exception 'too_many_friends';
		end if;
		-- The row of the smaller ID first: two players who add each other at the same time do not block each other (no deadlock).
		insert into private.friends (user_id, friend_id)
		values (least(v_user, v_owner), greatest(v_user, v_owner)), (greatest(v_user, v_owner), least(v_user, v_owner))
		on conflict do nothing;
	end if;
	return jsonb_build_object('name', (select p.name from private.profiles p where p.user_id = v_owner));
end;
$$;

-- Ends a friendship for both players. An unknown code does nothing.
create function public.remove_friend(p_code text) returns void
language plpgsql volatile security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	v_owner uuid;
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	v_owner := private.code_owner(p_code);
	delete from private.friends f
	where (f.user_id = v_user and f.friend_id = v_owner) or (f.user_id = v_owner and f.friend_id = v_user);
end;
$$;

-- The boards of the score screen: the player's name and code, the world board of today and the friends of today.
-- world is null until the player finishes today, as get_end_screen. A play of today always has today's UTC date
-- (submit_picks refuses future days), so no late play can be on these boards.
create function public.get_boards() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, pg_temp
as $$
declare
	v_user uuid := auth.uid();
	v_today date := (now() at time zone 'utc')::date;
	v_size integer;
	v_score integer;
	v_world jsonb;
begin
	if v_user is null then
		raise exception 'not_signed_in';
	end if;
	select cardinality(z.question_ids) into v_size from private.puzzles z where z.date = v_today;
	select sum(p.score)::integer into v_score from private.plays p
	where p.user_id = v_user and p.date = v_today
	having count(*) = v_size;
	if v_score is not null then
		with totals as (
			select p.user_id, sum(p.score)::integer as total from private.plays p
			where p.date = v_today
			group by p.user_id
			having count(*) = v_size
		),
		listed as (
			-- On the world board: a name, "show me", and a player ID from before today. A new player ID can not replay
			-- today with answers that it already knows.
			select t.user_id, t.total, f.name, rank() over (order by t.total desc)::integer as rank
			from totals t
			join private.profiles f on f.user_id = t.user_id
			join auth.users u on u.id = t.user_id
			where f.on_board and u.created_at < v_today::timestamp at time zone 'utc'
		)
		select jsonb_build_object(
			'rows', coalesce((
				select jsonb_agg(
					jsonb_build_object('rank', r.rank, 'name', r.name, 'total', r.total, 'me', r.user_id = v_user)
					order by r.total desc, r.name
				)
				from (select * from listed order by total desc, name limit 20) as r
			), '[]'::jsonb),
			'listed', (select count(*) from listed),
			'me', jsonb_build_object(
				'total', v_score,
				-- Not on the board: the rank that the player would have.
				'rank', coalesce(
					(select l.rank from listed l where l.user_id = v_user),
					1 + (select count(*) from listed l where l.total > v_score)::integer
				),
				'status', case
					when exists (select 1 from listed l where l.user_id = v_user) then 'listed'
					when not exists (select 1 from private.profiles p where p.user_id = v_user) then 'no_name'
					when not (select p.on_board from private.profiles p where p.user_id = v_user) then 'off'
					else 'new'
				end
			)
		) into v_world;
	end if;
	return jsonb_build_object(
		'profile', private.profile_json(v_user),
		'world', v_world,
		-- The player and their friends, best total first. Total null: not finished today.
		'friends', coalesce((
			select jsonb_agg(
				jsonb_build_object('name', f.name, 'code', f.code, 'total', t.total, 'me', f.user_id = v_user)
				order by t.total desc nulls last, f.user_id <> v_user, f.name
			)
			from private.profiles f
			left join lateral (
				select sum(p.score)::integer as total from private.plays p
				where p.user_id = f.user_id and p.date = v_today
				having count(*) = v_size
			) as t on true
			where f.user_id = v_user
				or f.user_id in (select r.friend_id from private.friends r where r.user_id = v_user)
		), '[]'::jsonb)
	);
end;
$$;

-- The owner runs this in the SQL editor when a typed name is bad: select private.block_name('The Name');
-- Each player with this name gets a made-up name, and can not type a name again.
create function private.block_name(p_name text) returns integer
language plpgsql volatile set search_path = pg_catalog, pg_temp
as $$
declare
	v_count integer;
begin
	update private.profiles set name = private.made_up_name(), blocked = true, updated_at = now() where name = p_name;
	get diagnostics v_count = row_count;
	return v_count;
end;
$$;

revoke execute on function
	private.new_code(), private.made_up_name(), private.is_made_up(text), private.clean_name(text, boolean),
	private.code_owner(text), private.profile_json(uuid), private.block_name(text)
from public;
revoke execute on function
	public.suggest_name(), public.set_my_name(text, boolean), public.new_friend_code(), public.peek_code(text),
	public.add_friend(text), public.remove_friend(text), public.get_boards()
from public, anon;
grant execute on function
	public.suggest_name(), public.set_my_name(text, boolean), public.new_friend_code(), public.peek_code(text),
	public.add_friend(text), public.remove_friend(text), public.get_boards()
to authenticated;
