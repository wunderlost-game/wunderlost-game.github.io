-- Owner decision of 2026-11-28: all points are a tenth of the old points.
-- A correct pick gives +10, a wrong pick gives -5. The multipliers and the lost 4-pick gamble stay the same.

-- The stored scores change in the same transaction as private.score (the Supabase CLI runs each migration
-- file in one transaction). The lock stops new plays until the commit, so no play keeps a score of the old size.
-- The lock is in a DO block: LOCK TABLE at the top level needs an explicit transaction block.
do $$
begin
	lock table private.plays, private.practice_plays in exclusive mode;
	-- Each old score is a multiple of 50, so a tenth of it is exact. Any other score stops the migration.
	if exists (select 1 from private.plays where score % 50 <> 0)
		or exists (select 1 from private.practice_plays where score % 50 <> 0)
	then
		raise exception 'A stored score is not a multiple of 50. The migration changed nothing.';
	end if;
	update private.plays set score = score / 10;
	update private.practice_plays set score = score / 10;
end;
$$;

-- The +10s are multiplied. The -5s are never multiplied.
create or replace function private.score(n integer, w integer) returns integer
language sql immutable set search_path = pg_catalog, pg_temp
as $$
	select private.multiplier(n, w) * 10 * (n - w) - 5 * w
$$;
