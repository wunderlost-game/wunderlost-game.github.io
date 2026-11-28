-- Spec section 4.1: all 14 rows of the score table, with the points of 2026-11-28 (+10 and -5). Each check is [score, multiplier].
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

select is(array[private.score(1, 0), private.multiplier(1, 0)], array[10, 1], '1 pick, 1 right: 10');
select is(array[private.score(1, 1), private.multiplier(1, 1)], array[-5, 1], '1 pick, 1 wrong: -5');
select is(array[private.score(2, 0), private.multiplier(2, 0)], array[20, 1], '2 picks, 2 right: 20');
select is(array[private.score(2, 1), private.multiplier(2, 1)], array[5, 1], '2 picks, 1 wrong: 5');
select is(array[private.score(2, 2), private.multiplier(2, 2)], array[-10, 1], '2 picks, 2 wrong: -10');
select is(array[private.score(3, 0), private.multiplier(3, 0)], array[60, 2], '3 picks, 3 right: 60 (x2)');
select is(array[private.score(3, 1), private.multiplier(3, 1)], array[15, 1], '3 picks, 1 wrong: 15');
select is(array[private.score(3, 2), private.multiplier(3, 2)], array[0, 1], '3 picks, 2 wrong: 0');
select is(array[private.score(3, 3), private.multiplier(3, 3)], array[-15, 1], '3 picks, 3 wrong: -15');
select is(array[private.score(4, 0), private.multiplier(4, 0)], array[120, 3], '4 picks, 4 right: 120 (x3)');
select is(array[private.score(4, 1), private.multiplier(4, 1)], array[-5, 0], '4 picks, 1 wrong: gamble lost, -5');
select is(array[private.score(4, 2), private.multiplier(4, 2)], array[-10, 0], '4 picks, 2 wrong: gamble lost, -10');
select is(array[private.score(4, 3), private.multiplier(4, 3)], array[-15, 0], '4 picks, 3 wrong: gamble lost, -15');
select is(array[private.score(4, 4), private.multiplier(4, 4)], array[-20, 0], '4 picks, 4 wrong: gamble lost, -20');

select * from finish();
rollback;
