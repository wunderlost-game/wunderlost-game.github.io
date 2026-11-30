-- The list of bad words for typed names (plan 2026-11-30-names-and-friends, Task 2).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

select cmp_ok((select count(*) from private.blocked_words)::integer, '>', 200, 'the list of bad words is in');
select is(
	(select count(*) from private.blocked_words where char_length(word) <= 4 and not whole)::integer, 0,
	'words of 4 letters or fewer match whole words only'
);

-- Real names stay possible: the listed word inside them matches whole words only, or it is not in the list.
select is(private.clean_name('Montenegro Fan', false), 'Montenegro Fan', 'a country of the game with a listed word inside');
select is(private.clean_name('Ann Cummings', false), 'Ann Cummings', 'a surname with a listed word inside');
select is(private.clean_name('Ivan Semenov', false), 'Ivan Semenov', 'a second surname with a listed word inside');
select is(private.clean_name('Peter Hancocks', false), 'Peter Hancocks', 'a third surname with a listed word inside');
select is(private.clean_name('Lolita Reyes', false), 'Lolita Reyes', 'a first name that the source list has');
select is(private.clean_name('Tom Hooker', false), 'Tom Hooker', 'a surname that the source list has');

-- The list still stops the words.
select throws_ok($$select private.clean_name('Mister Semen', false)$$, 'P0001', 'name_not_allowed', 'a whole-word entry as a word');
select throws_ok($$select private.clean_name('Superbastardy', false)$$, 'P0001', 'name_not_allowed', 'a longer listed word inside a name');
select throws_ok($$select private.clean_name('Big Butt', false)$$, 'P0001', 'name_not_allowed', 'a short listed word as a word');

select * from finish();
rollback;
