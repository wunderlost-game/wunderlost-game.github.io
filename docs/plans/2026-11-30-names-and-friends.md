# Names, the World Board and Friends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Players can save a name for the boards, see a world board of today on the score screen, and add friends with a friend code or a friend link.

**Architecture:** One migration adds 4 private tables and 7 public functions. `get_boards()` gives the score screen all of it in one call: the player's name and code, the world board of today, and the friends of today. A second migration adds a list of bad words for typed names. Pure helpers in `src/lib/game/boards.ts` hold the code and text rules. One component, `src/lib/ui/end/Boards.svelte`, shows the name form, the world board and the friends board on today's score screen. The layout keeps the code of a friend link in local storage until the score screen offers to add the friend.

**Tech Stack:** SvelteKit 2 with Svelte 5 runes, TypeScript, Supabase Postgres (plpgsql, pgTAP, pgcrypto in the `extensions` schema), Vitest.

---

## Owner decisions (2026-11-30)

The owner asked: "How are we using names/accounts right now? Can we let people set their own name and have a leaderboard function?" The main session gave defaults, and the owner said "Yes, plan it". Then the owner added: "also add the ability to add friends by sharing a unique share code or something like that".

The defaults:
1. **Names.** The game suggests a made-up name, for example "Bold Cartographer". The player can get a new made-up name or type a name. A typed name has 3 to 24 letters and must pass a word filter. The owner can block a typed name.
2. **World board.** The first 20 players of today and "your rank", on the score screen. A player shows on the board only after they save a name. Players with no name still count in "Better than X%".
3. **Fair play.** Only plays of the puzzle's own day count. Only player IDs from before today show on the world board. A new anonymous ID costs nothing, so without this rule a player can play, clear the site data and play again with the answers.
4. **Email accounts are not in this plan.** They are a later step.

Not in this plan: weekly or all-time boards, tie-breaks by time, private leagues.

## Decisions in this plan

1. **A name is optional, and a name is the entry to the boards.** A player has a row in `private.profiles` only after they save a name. The first save also makes the friend code. With no name, the player sees the world board, but they are not on it, and they cannot add friends.
2. **"Show me on the world board"** is a check box, on by default. Off: the player is not on the world board, but friends still see them.
3. **Name rules (server).** 3 to 24 characters after the spaces are cleaned. Latin letters (A–Z and U+00C0–U+024F, without × and ÷), spaces, hyphens and apostrophes, with a letter at each end. No digits: digits make it easy to get past the word filter ("4ss"). The Latin-only rule stops look-alike letters from other scripts, and the fonts have all these letters.
4. **Word filter (server).** `private.blocked_words` has words with `whole`: true matches only a whole word of the name, false matches any part. The check removes accents first ("Fück" is "fuck"). Made-up names do not go through the filter. Task 1 adds 5 words that look like the game ("wunderlost", "admin" …). Task 2 adds a list of bad words. Words of 4 letters or fewer match whole words only, so "Scunthorpe" or "Cassandra" stays possible.
5. **The owner blocks a name** with `select private.block_name('The Name');` in the SQL editor. Each player with that name gets a made-up name and can only take made-up names after that.
6. **Ranks.** Standard competition ranks: equal totals share a rank (1, 1, 3). Ties show in name order. A player who is not on the board sees the rank that they would have.
7. **World board rule.** A row needs a name, "show me" on, a finished day today, and a player ID (`auth.users.created_at`) from before today 00:00 UTC. A play of today always has today's UTC date (`submit_picks` refuses future days), so no late play is on the board. The board is for today only.
8. **Friend codes.** 8 characters from 32 (no 0, O, 1 or I), from `extensions.gen_random_bytes`. The game shows "K7QX-M2PA". Input can have small letters, spaces and hyphens. A friend link is the home page with `?friend=K7QXM2PA`.
9. **Friends are mutual.** When B adds A's code, A and B are friends of each other: A agreed when A shared the code. Either player can end the friendship for both. A player has 50 friends at most. A new code stops the old code from working, and friends stay friends.
10. **A friend link** stores the code in local storage (`wunderlost-friend`), and the layout removes `friend` from the address, as it does for `tester`. The score screen of today shows "Add Ann as a friend?". A new player first plays the puzzle, then sees the offer.
11. **One call for the score screen.** `get_boards()` gives `profile`, `world` and `friends`. `world` is null until the player finishes today, as `get_end_screen`. If `get_boards` fails, the score screen shows "The boards did not load" with "Try again", and the rest of the screen works.
12. **The boards only show on today's score screen**, not on a past day.

## Base and order

- Start from `main` after the dashboard (`219fce3`), the sweep fix (`58cad46`) and the share redesign are pushed. If they are not on `main` yet, start from the globe branch after them. Task 6 changes `EndScreen.svelte` of the dashboard.
- Do the tasks in order. Each task ends with a commit with explicit paths. The commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit `.claude/`.
- Never run a test against the live project. `npm run test:db` uses the local database in Docker.
- The tested files of Tasks 1 and 4 are in the folder of this plan: `/home/george/.config/Claude/side-session-notes/local_5f4de96d-9139-4acf-9dc0-20cce862633b/globe/boards/`. The main session ran the migration and the 38 pgTAP tests on the local database in one transaction with a rollback: all 38 passed. It also ran the helper checks of Task 4.

## Files

| File | Job |
|---|---|
| `docs/plans/2026-11-30-names-and-friends.md` | This plan (Task 0). |
| `supabase/migrations/20261130200000_boards.sql` | Tables, name rules, friend codes, `get_boards` and the other functions (Task 1). |
| `supabase/tests/boards_test.sql` | 38 pgTAP tests (Task 1). |
| `supabase/migrations/20261130200100_bad_words.sql`, `supabase/tests/bad_words_test.sql` | The list of bad words (Task 2). |
| `src/lib/api/types.ts`, `game.ts`, `client.ts`, `game.test.ts`, `src/lib/game/play.test.ts` | The types and the 7 calls (Task 3). |
| `src/lib/game/boards.ts`, `boards.test.ts` | Codes, links, the world line, the error texts (Task 4). |
| `src/routes/+layout.svelte` | Keeps the code of a friend link (Task 5). |
| `src/lib/ui/end/Boards.svelte`, `src/lib/ui/end/EndScreen.svelte`, `src/routes/+page.svelte` | The boards on the score screen (Task 6). |
| `src/routes/privacy/+page.svelte` | The privacy text (Task 7). |
| The probe fake server (`scripts/fake.mjs` of the globe session notes) | Answers the 7 new functions (Task 8). |

## The data of `get_boards()`

```json
{
  "profile": { "name": "Bold Cartographer", "onBoard": true, "code": "K7QXM2PA" },
  "world": {
    "rows": [{ "rank": 1, "name": "Ann", "total": 300, "me": false }],
    "listed": 412,
    "me": { "rank": 37, "total": 245, "status": "listed" }
  },
  "friends": [
    { "name": "Bold Cartographer", "code": "K7QXM2PA", "total": 245, "me": true },
    { "name": "Fay", "code": "FFFFFFFF", "total": null, "me": false }
  ]
}
```

- `profile` is null until the player saves a name. Then `friends` is `[]`.
- `world` is null until the player finishes today. `rows` has at most 20 rows. `me.status` is `listed`, `no_name`, `off` ("show me" is off) or `new` (the player ID is from today). When the status is not `listed`, `me.rank` is the rank that the player would have.
- `friends` has the player and their friends, best total first. `total` is null when that player has not finished today.

The other functions:

| Function | Gives | Errors |
|---|---|---|
| `suggest_name()` | A made-up name (text). | |
| `set_my_name(p_name text, p_on_board boolean)` | The profile. | `bad_name`, `name_not_allowed` |
| `new_friend_code()` | The profile with a new code. | `no_name` |
| `peek_code(p_code text)` | `{ "name", "me", "friend" }`, or null for an unknown code. | |
| `add_friend(p_code text)` | `{ "name" }`. A second add does nothing more. | `no_name`, `bad_code`, `too_many_friends` |
| `remove_friend(p_code text)` | Nothing. An unknown code does nothing. | |

All of them also give `not_signed_in` without a player. Only the `authenticated` role can call them.

---

### Task 0: Add this plan to the repository

**Files:**
- Create: `docs/plans/2026-11-30-names-and-friends.md`

- [ ] **Step 1: Copy the plan**

```bash
cp /home/george/.config/Claude/side-session-notes/local_5f4de96d-9139-4acf-9dc0-20cce862633b/globe/boards/2026-11-30-names-and-friends.md docs/plans/2026-11-30-names-and-friends.md
```

- [ ] **Step 2: Commit**

```bash
git add docs/plans/2026-11-30-names-and-friends.md
git commit -m "docs: plan for names, the world board and friends"
```

---

### Task 1: The database part

**Files:**
- Create: `supabase/tests/boards_test.sql`
- Create: `supabase/migrations/20261130200000_boards.sql`

- [ ] **Step 1: Copy the failing test**

```bash
cp /home/george/.config/Claude/side-session-notes/local_5f4de96d-9139-4acf-9dc0-20cce862633b/globe/boards/boards_test.sql supabase/tests/boards_test.sql
```

Read the file. It has 38 tests in these groups: name rules (8), the code and a suggested name (2), a second name and "show me" (2), the owner's block (4), friends (13), the world board and the ranks (5), no name (4), 50 friends at most (1), anon (1). The fixture writes profiles and plays directly, so the world tests do not depend on the name tests.

- [ ] **Step 2: Run the test and see it fail**

Run: `npm run test:db`
Expected: FAIL in `boards_test.sql` with `relation "private.profiles" does not exist` (the fixture inserts profiles before the first test).

- [ ] **Step 3: Copy the migration**

```bash
cp /home/george/.config/Claude/side-session-notes/local_5f4de96d-9139-4acf-9dc0-20cce862633b/globe/boards/20261130200000_boards.sql supabase/migrations/20261130200000_boards.sql
```

Read the whole file before the next step. It has, in order: `private.profiles`, `private.friends`, `private.name_words` with 40 adjectives and 40 nouns, `private.blocked_words` with 5 words, the private functions `new_code`, `made_up_name`, `is_made_up`, `clean_name`, `code_owner`, `profile_json`, the public functions `suggest_name`, `set_my_name`, `new_friend_code`, `peek_code`, `add_friend`, `remove_friend`, `get_boards`, the owner tool `private.block_name`, and the grants.

- [ ] **Step 4: Run the tests**

Run: `npx supabase db reset`, then `npm run test:db`
Expected: all tests PASS, `boards_test.sql` with 38 of 38.

- [ ] **Step 5: Commit**

```bash
git add supabase/tests/boards_test.sql supabase/migrations/20261130200000_boards.sql
git commit -m "feat: board names, friend codes and get_boards (database)"
```

---

### Task 2: The list of bad words

**Files:**
- Create: `supabase/tests/bad_words_test.sql`
- Create: `supabase/migrations/20261130200100_bad_words.sql`

The source is the English list of "List of Dirty, Naughty, Obscene, and Otherwise Bad Words" (LDNOOBW), licence CC BY 4.0. It is a text file with one word or phrase on each line, approximately 400 lines (approximately 4 KB).

- [ ] **Step 1: Get the owner's OK for the download**

Ask the owner in your chat: "May I download the file `en` (approximately 4 KB, a text list of bad words, CC BY 4.0) from github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words for the name filter?" Do not download it without the OK. If the owner says no, skip Task 2: the 5 words of Task 1 and `block_name` stay as the only filter.

- [ ] **Step 2: Write the failing test**

Create `supabase/tests/bad_words_test.sql`:

```sql
-- The list of bad words for typed names (plan 2026-11-30-names-and-friends, Task 2).
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);

select cmp_ok((select count(*) from private.blocked_words)::integer, '>', 200, 'the list of bad words is in');
select is(
	(select count(*) from private.blocked_words where char_length(word) <= 4 and not whole)::integer, 0,
	'words of 4 letters or fewer match whole words only'
);

select * from finish();
rollback;
```

Run: `npm run test:db`
Expected: FAIL in `bad_words_test.sql`: test 1 fails, because the table has only 5 words.

- [ ] **Step 3: Download the list at a fixed commit, outside the repository**

```bash
SHA=$(gh api repos/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/commits?per_page=1 --jq '.[0].sha')
mkdir -p /tmp/claude-1000/ldnoobw
curl -fsSL "https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/$SHA/en" -o /tmp/claude-1000/ldnoobw/en.txt
echo "$SHA"; wc -l /tmp/claude-1000/ldnoobw/en.txt
```

Note the commit SHA for the header of the migration.

- [ ] **Step 4: Make the migration**

Keep only single words of 3 or more letters a–z (phrases, digits and symbols go). Words of 4 letters or fewer get `whole = true`.

```bash
node -e '
const fs = require("fs");
const [file, sha] = process.argv.slice(1);
const words = [...new Set(fs.readFileSync(file, "utf8").split("\n").map((w) => w.trim().toLowerCase()).filter((w) => /^[a-z]{3,}$/.test(w)))].sort();
const rows = words.map((w) => `\t(\x27${w}\x27, ${w.length <= 4})`).join(",\n");
process.stdout.write(`-- The list of bad words for typed names (plan 2026-11-30-names-and-friends, Task 2).
-- Source: "List of Dirty, Naughty, Obscene, and Otherwise Bad Words", file en, commit ${sha}, licence CC BY 4.0.
-- Only single words of 3 or more letters. Words of 4 letters or fewer match whole words only (decision 4).
insert into private.blocked_words (word, whole) values
${rows}
on conflict do nothing;
`);
' /tmp/claude-1000/ldnoobw/en.txt "$SHA" > supabase/migrations/20261130200100_bad_words.sql
grep -c "^	('" supabase/migrations/20261130200100_bad_words.sql
```

Expected: more than 200 rows.

- [ ] **Step 5: Run the tests**

Run: `npx supabase db reset`, then `npm run test:db`
Expected: all tests PASS, `bad_words_test.sql` with 2 of 2, and `boards_test.sql` still with 38 of 38. If a test name in `boards_test.sql` now hits a word of the list, change the test name, not the list.

- [ ] **Step 6: Commit**

```bash
git add supabase/tests/bad_words_test.sql supabase/migrations/20261130200100_bad_words.sql
git commit -m "feat: a list of bad words for typed board names"
```

---

### Task 3: The 7 API calls

**Files:**
- Modify: `src/lib/api/types.ts`
- Modify: `src/lib/api/game.ts`
- Modify: `src/lib/api/client.ts`
- Modify: `src/lib/api/game.test.ts`
- Modify: `src/lib/game/play.test.ts` (the `fakeApi`)

- [ ] **Step 1: Write the failing tests**

Add to the `describe('gameApi', …)` block of `src/lib/api/game.test.ts`:

```ts
	it('calls the board functions with their arguments', async () => {
		const { client, calls } = fakeClient({ data: null, error: null });
		const api = gameApi(client);
		await api.getBoards();
		await api.suggestName();
		await api.setMyName('Bold Cartographer', true);
		await api.newFriendCode();
		await api.peekCode('K7QXM2PA');
		await api.addFriend('K7QXM2PA');
		await api.removeFriend('K7QXM2PA');
		expect(calls).toEqual([
			['get_boards', undefined],
			['suggest_name', undefined],
			['set_my_name', { p_name: 'Bold Cartographer', p_on_board: true }],
			['new_friend_code', undefined],
			['peek_code', { p_code: 'K7QXM2PA' }],
			['add_friend', { p_code: 'K7QXM2PA' }],
			['remove_friend', { p_code: 'K7QXM2PA' }]
		]);
	});

	it('knows the errors of names and friends', () => {
		for (const kind of ['bad_name', 'name_not_allowed', 'no_name', 'bad_code', 'too_many_friends']) {
			expect(toGameError({ message: kind }).kind).toBe(kind);
		}
	});
```

- [ ] **Step 2: Run the tests and see them fail**

Run: `npm test -- src/lib/api/game.test.ts`
Expected: FAIL with `api.getBoards is not a function`, and the error test fails with `expected 'offline' to be 'bad_name'`.

- [ ] **Step 3: Add the types and the calls**

In `src/lib/api/types.ts`, after `export type Month = …`, add:

```ts
/** The player's board name and friend code (plan 2026-11-30-names-and-friends). */
export type Profile = { name: string; onBoard: boolean; code: string };

/** The player and the world board of today. When the status is not 'listed', rank is the rank that the player would have. */
export type WorldMe = { rank: number; total: number; status: 'listed' | 'no_name' | 'off' | 'new' };

/** The world board of today: at most the first 20 listed players. */
export type WorldBoard = {
	rows: { rank: number; name: string; total: number; me: boolean }[];
	/** All the listed players of today. */
	listed: number;
	me: WorldMe;
};

/** The boards of the score screen (get_boards). */
export type Boards = {
	/** Null until the player saves a name. */
	profile: Profile | null;
	/** Null until the player finishes today. */
	world: WorldBoard | null;
	/** The player and their friends, best total first. Total null: not finished today. Empty with no profile. */
	friends: { name: string; code: string; total: number | null; me: boolean }[];
};

/** The player behind a friend code (peek_code). */
export type Peek = { name: string; me: boolean; friend: boolean };
```

In `ERROR_KINDS` of the same file, add these 5 lines after `'not_tester',`:

```ts
	'bad_name',
	'name_not_allowed',
	'no_name',
	'bad_code',
	'too_many_friends',
```

In the `GameApi` type, add after `getMyMonth(month: string): Promise<Month>;`:

```ts
	/** The boards of today's score screen. */
	getBoards(): Promise<Boards>;
	suggestName(): Promise<string>;
	setMyName(name: string, onBoard: boolean): Promise<Profile>;
	/** A new friend code. The old code stops working. */
	newFriendCode(): Promise<Profile>;
	/** The player behind a friend code, or null. */
	peekCode(code: string): Promise<Peek | null>;
	addFriend(code: string): Promise<{ name: string }>;
	removeFriend(code: string): Promise<void>;
```

In `src/lib/api/game.ts`, add `type Boards,`, `type Peek,` and `type Profile,` to the import list from `./types` (in alphabetical order). In the object of `gameApi`, put a comma after the `getMyMonth` line and add:

```ts
		getBoards: () => call<Boards>('get_boards'),
		suggestName: () => call<string>('suggest_name'),
		setMyName: (name, onBoard) => call<Profile>('set_my_name', { p_name: name, p_on_board: onBoard }),
		newFriendCode: () => call<Profile>('new_friend_code'),
		peekCode: (code) => call<Peek | null>('peek_code', { p_code: code }),
		addFriend: (code) => call<{ name: string }>('add_friend', { p_code: code }),
		removeFriend: (code) => call<void>('remove_friend', { p_code: code })
```

After `export type DayApi = …` in the same file, add:

```ts
/** The game functions of the boards on the score screen. */
export type BoardsApi = Pick<
	GameApi,
	'getBoards' | 'suggestName' | 'setMyName' | 'newFriendCode' | 'peekCode' | 'addFriend' | 'removeFriend'
>;
```

In `src/lib/api/client.ts`, add to the `api` object after `getMyMonth` (put a comma after its closing brace):

```ts
	async getBoards() {
		await signedIn();
		return calls().getBoards();
	},
	async suggestName() {
		await signedIn();
		return calls().suggestName();
	},
	async setMyName(name, onBoard) {
		await signedIn();
		return calls().setMyName(name, onBoard);
	},
	async newFriendCode() {
		await signedIn();
		return calls().newFriendCode();
	},
	async peekCode(code) {
		await signedIn();
		return calls().peekCode(code);
	},
	async addFriend(code) {
		await signedIn();
		return calls().addFriend(code);
	},
	async removeFriend(code) {
		await signedIn();
		return calls().removeFriend(code);
	}
```

In `src/lib/game/play.test.ts`, in `fakeApi`, add after the `getMyMonth` line:

```ts
		getBoards: () => Promise.reject(new Error('getBoards is not part of this test')),
		suggestName: () => Promise.reject(new Error('suggestName is not part of this test')),
		setMyName: () => Promise.reject(new Error('setMyName is not part of this test')),
		newFriendCode: () => Promise.reject(new Error('newFriendCode is not part of this test')),
		peekCode: () => Promise.reject(new Error('peekCode is not part of this test')),
		addFriend: () => Promise.reject(new Error('addFriend is not part of this test')),
		removeFriend: () => Promise.reject(new Error('removeFriend is not part of this test')),
```

If another file implements `GameApi`, `npm run check` names it in the next step. Add the same 7 lines there.

- [ ] **Step 4: Run the tests and the type check**

Run: `npm test` and `npm run check`
Expected: all tests PASS, and `svelte-check found 0 errors`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/api/types.ts src/lib/api/game.ts src/lib/api/client.ts src/lib/api/game.test.ts src/lib/game/play.test.ts
git commit -m "feat: the game API calls the board and friend functions"
```

---

### Task 4: The rules of codes, links and the world line (`boards.ts`)

**Files:**
- Create: `src/lib/game/boards.test.ts`
- Create: `src/lib/game/boards.ts`

- [ ] **Step 1: Write the failing test**

Create `src/lib/game/boards.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { BOARD_MESSAGES, formatCode, friendLink, parseCode, readFriend, worldLine } from './boards';

describe('friend codes', () => {
	it('reads a code with small letters, spaces and a hyphen', () => {
		expect(parseCode(' k7qx-m2pa ')).toBe('K7QXM2PA');
	});

	it('refuses a character that codes do not use, a wrong length and no input', () => {
		expect(parseCode('K7QX-M2P0')).toBeNull();
		expect(parseCode('K7QXM2P')).toBeNull();
		expect(parseCode(null)).toBeNull();
	});

	it('shows a code in two groups of 4', () => {
		expect(formatCode('K7QXM2PA')).toBe('K7QX-M2PA');
	});

	it('makes a friend link and reads it again', () => {
		const link = friendLink('K7QXM2PA', 'https://wunderlost-game.github.io/');
		expect(link).toBe('https://wunderlost-game.github.io/?friend=K7QXM2PA');
		expect(readFriend(new URL(link).search)).toBe('K7QXM2PA');
		expect(readFriend('?tester=abc')).toBeNull();
	});
});

describe('worldLine', () => {
	it('gives the rank of a listed player, and the possible rank of the others', () => {
		expect(worldLine({ rank: 3, total: 245, status: 'listed' }, 40)).toBe('You are number 3 of 40.');
		expect(worldLine({ rank: 7, total: 100, status: 'no_name' }, 40)).toBe(
			'Choose a name to go on the world board. You would be number 7.'
		);
		expect(worldLine({ rank: 7, total: 100, status: 'off' }, 40)).toBe(
			'You are not on the world board. You would be number 7.'
		);
		expect(worldLine({ rank: 7, total: 100, status: 'new' }, 40)).toBe(
			'A new player goes on the world board from tomorrow. You would be number 7.'
		);
	});
});

describe('BOARD_MESSAGES', () => {
	it('has a text for each name and friend error', () => {
		for (const kind of ['bad_name', 'name_not_allowed', 'no_name', 'bad_code', 'too_many_friends'] as const) {
			expect(BOARD_MESSAGES[kind]).toMatch(/\.$/);
		}
	});
});
```

- [ ] **Step 2: Run the test and see it fail**

Run: `npm test -- src/lib/game/boards.test.ts`
Expected: FAIL with `Failed to resolve import "./boards"`.

- [ ] **Step 3: Copy the helpers**

```bash
cp /home/george/.config/Claude/side-session-notes/local_5f4de96d-9139-4acf-9dc0-20cce862633b/globe/boards/boards.ts src/lib/game/boards.ts
```

The file exports `FRIEND_KEY` (`'wunderlost-friend'`), `parseCode`, `formatCode`, `friendLink`, `readFriend`, `worldLine` and `BOARD_MESSAGES`. Read it.

- [ ] **Step 4: Run the tests and the type check**

Run: `npm test` and `npm run check`
Expected: all tests PASS, and `svelte-check found 0 errors`.

- [ ] **Step 5: Commit**

```bash
git add src/lib/game/boards.ts src/lib/game/boards.test.ts
git commit -m "feat: the rules of friend codes, friend links and the world line"
```

---

### Task 5: The layout keeps the code of a friend link

**Files:**
- Modify: `src/routes/+layout.svelte`

This task has no unit test: `readFriend` has its tests in Task 4. Task 8 checks the link in a headless browser.

- [ ] **Step 1: Store the code and hide it from the address**

In `src/routes/+layout.svelte`, add to the imports:

```ts
	import { FRIEND_KEY, readFriend } from '#lib/game/boards';
```

In `onMount`, before the line `hideTester();`, add:

```ts
		// A friend link: the score screen of today offers to add the friend (plan 2026-11-30-names-and-friends).
		try {
			const friend = readFriend(location.search);
			if (friend) localStorage.setItem(FRIEND_KEY, friend);
		} catch {
			// No storage: the link does nothing.
		}
```

Rename `hideTester` to `hideParams` (the call and the function). In it, change the comment and the first lines to:

```ts
	// The tester code and a friend code must not stay in the address bar.
	async function hideParams() {
		const url = new URL(location.href);
		if (!url.searchParams.has('tester') && !url.searchParams.has('friend')) return;
		url.searchParams.delete('tester');
		url.searchParams.delete('friend');
```

Keep the rest of the function as it is.

- [ ] **Step 2: Run the checks**

Run: `npm test` and `npm run check`
Expected: all tests PASS, and `svelte-check found 0 errors`.

- [ ] **Step 3: Commit**

```bash
git add src/routes/+layout.svelte
git commit -m "feat: a friend link keeps the friend code for the score screen"
```

---

### Task 6: The boards on the score screen

**Files:**
- Create: `src/lib/ui/end/Boards.svelte`
- Modify: `src/lib/ui/end/EndScreen.svelte`
- Modify: `src/routes/+page.svelte`

The component loads its own data, because a saved name or a new friend loads the boards again. The look of the tables, inputs and small buttons must match the dashboard. Change the styles if they do not match, but keep the states and the text.

- [ ] **Step 1: Create the component**

Create `src/lib/ui/end/Boards.svelte`:

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import type { BoardsApi } from '#lib/api/game';
	import { GameError, type Boards, type Peek } from '#lib/api/types';
	import { BOARD_MESSAGES, FRIEND_KEY, formatCode, friendLink, parseCode, worldLine } from '#lib/game/boards';
	import { MESSAGES } from '#lib/game/play';
	import { formatScore } from '#lib/game/score';

	/** Names, the world board and friends (plan 2026-11-30-names-and-friends). Only on today's score screen. */
	let { api }: { api: BoardsApi } = $props();

	let boards = $state<Boards | null>(null);
	let failed = $state(false);
	let busy = $state(false);
	/** The error of the last action. */
	let message = $state('');
	/** A short note after an action, for example "The link is copied." */
	let note = $state('');

	// The name form. It opens by itself when the player has no name.
	let editing = $state(false);
	let typing = $state(false);
	let name = $state('');
	let onBoard = $state(true);

	let friendInput = $state('');
	/** The code of a friend link, and the player behind it. */
	let invite = $state<{ code: string; peek: Peek } | null>(null);
	/** The code of the friend that the player wants to remove. */
	let removing = $state<string | null>(null);
	let showAll = $state(false);

	/** The world rows on the screen: the first 5 and the player's row, or all. */
	let rows = $derived(boards?.world ? boards.world.rows.filter((row, i) => showAll || i < 5 || row.me) : []);

	const errorText = (error: unknown) =>
		BOARD_MESSAGES[error instanceof GameError ? error.kind : 'offline'] ?? MESSAGES.offline;

	/** Runs one action at a time, and shows its error. */
	async function act(action: () => Promise<void>) {
		if (busy) return;
		busy = true;
		message = '';
		note = '';
		try {
			await action();
		} catch (error) {
			message = errorText(error);
		} finally {
			busy = false;
		}
	}

	async function load() {
		failed = false;
		try {
			boards = await api.getBoards();
		} catch {
			failed = true;
			return;
		}
		if (!boards.profile && !editing) await makeName();
		await readInvite();
	}

	/** A new made-up name in the form. If the server gives none, the player types a name. */
	async function makeName() {
		editing = true;
		typing = false;
		onBoard = boards?.profile?.onBoard ?? true;
		try {
			name = await api.suggestName();
		} catch {
			typing = true;
			name = '';
		}
	}

	function change() {
		editing = true;
		typing = true;
		name = boards?.profile?.name ?? '';
		onBoard = boards?.profile?.onBoard ?? true;
	}

	const save = () =>
		act(async () => {
			await api.setMyName(name, onBoard);
			editing = false;
			boards = await api.getBoards();
		});

	function forgetInvite() {
		try {
			localStorage.removeItem(FRIEND_KEY);
		} catch {
			// No storage: nothing to forget.
		}
		invite = null;
	}

	async function readInvite() {
		let code: string | null = null;
		try {
			code = parseCode(localStorage.getItem(FRIEND_KEY));
		} catch {
			return;
		}
		if (!code) return;
		try {
			const peek = await api.peekCode(code);
			if (!peek) message = 'The friend link is not correct.';
			if (!peek || peek.me || peek.friend) forgetInvite();
			else invite = { code, peek };
		} catch {
			// Offline: the link stays for the next visit.
		}
	}

	const add = (code: string) =>
		act(async () => {
			const friend = await api.addFriend(code);
			if (invite?.code === code) forgetInvite();
			friendInput = '';
			boards = await api.getBoards();
			note = `${friend.name} is your friend now.`;
		});

	function addTyped(event: SubmitEvent) {
		event.preventDefault();
		const code = parseCode(friendInput);
		if (code) add(code);
		else message = BOARD_MESSAGES.bad_code ?? '';
	}

	const remove = (code: string) =>
		act(async () => {
			await api.removeFriend(code);
			removing = null;
			boards = await api.getBoards();
		});

	const newCode = () =>
		act(async () => {
			await api.newFriendCode();
			boards = await api.getBoards();
			note = 'You have a new code. The old code does not work now.';
		});

	/** The phone's share menu, or a copy on a computer, as in ShareMenu. */
	const shareCode = (code: string) =>
		act(async () => {
			const link = friendLink(code, new URL(resolve('/'), location.href).href);
			const text = `Add me as a friend on Wunderlost: ${link}`;
			if (navigator.share && matchMedia('(pointer: coarse)').matches) {
				try {
					await navigator.share({ text });
					return;
				} catch (error) {
					if (error instanceof DOMException && error.name === 'AbortError') return;
				}
			}
			try {
				await navigator.clipboard.writeText(text);
				note = 'The link is copied.';
			} catch {
				note = link;
			}
		});

	onMount(load);
</script>

<section class="boards" aria-labelledby="boards-title">
	<h2 id="boards-title" class="muted">Boards</h2>
	{#if failed}
		<p class="muted">The boards did not load. <button class="link" onclick={load}>Try again</button></p>
	{:else if !boards}
		<p class="muted">Loading the boards …</p>
	{:else}
		{#if editing}
			<form class="name" onsubmit={(event) => { event.preventDefault(); save(); }}>
				{#if typing}
					<label for="board-name">Your name on the boards</label>
					<input id="board-name" bind:value={name} maxlength="24" autocomplete="nickname" spellcheck="false" />
					<p><button type="button" class="link" disabled={busy} onclick={() => act(makeName)}>Make a name for me</button></p>
				{:else}
					<p>Your name on the boards: <b>{name}</b></p>
					<p class="row">
						<button type="button" class="button" disabled={busy} onclick={() => act(makeName)}>New name</button>
						<button type="button" class="button" onclick={() => { typing = true; name = ''; }}>Type a name</button>
					</p>
				{/if}
				<label class="check"><input type="checkbox" bind:checked={onBoard} /> Show me on the world board</label>
				<p class="row">
					<button class="button primary" disabled={busy}>Save</button>
					{#if boards.profile}<button type="button" class="button" onclick={() => (editing = false)}>Cancel</button>{/if}
				</p>
			</form>
		{:else if boards.profile}
			<p>Your name: <b>{boards.profile.name}</b> <button class="link" onclick={change}>Change</button></p>
		{/if}

		{#if invite}
			{@const code = invite.code}
			<div class="invite plate">
				{#if boards.profile}
					<p>Add <b>{invite.peek.name}</b> as a friend?</p>
					<p class="row">
						<button class="button primary" disabled={busy} onclick={() => add(code)}>Add</button>
						<button class="button" onclick={forgetInvite}>No</button>
					</p>
				{:else}
					<p>Save a name first. Then you can add <b>{invite.peek.name}</b> as a friend.</p>
				{/if}
			</div>
		{/if}

		{#if boards.world}
			<h3>World</h3>
			{#if rows.length}
				<table class="board">
					<thead class="sr-only"><tr><th scope="col">Rank</th><th scope="col">Name</th><th scope="col">Points</th></tr></thead>
					<tbody>
						{#each rows as row, i (i)}
							<tr class:me={row.me}>
								<td class="rank">{row.rank}</td>
								<td>{row.name}</td>
								<td class="total">{formatScore(row.total)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
				{#if boards.world.rows.length > 5}
					<p>
						<button class="link" onclick={() => (showAll = !showAll)}>
							{showAll ? 'Show the first 5' : `Show the first ${boards.world.rows.length}`}
						</button>
					</p>
				{/if}
			{:else}
				<p class="muted">No player is on the world board yet.</p>
			{/if}
			<p class="muted">{worldLine(boards.world.me, boards.world.listed)}</p>
		{/if}

		<h3>Friends</h3>
		{#if !boards.profile}
			<p class="muted">Save a name to add friends.</p>
		{:else}
			{@const profile = boards.profile}
			{#if boards.friends.length > 1}
				<table class="board">
					<thead class="sr-only"><tr><th scope="col">Name</th><th scope="col">Points</th><th scope="col">Remove</th></tr></thead>
					<tbody>
						{#each boards.friends as friend (friend.code)}
							<tr class:me={friend.me}>
								<td>{friend.name}</td>
								<td class="total">{friend.total === null ? 'Not finished' : formatScore(friend.total)}</td>
								<td class="end">
									{#if friend.me}
										<span class="sr-only">You</span>
									{:else if removing === friend.code}
										<button class="link" disabled={busy} onclick={() => remove(friend.code)}>Remove {friend.name}</button>
										<button class="link" onclick={() => (removing = null)}>Keep</button>
									{:else}
										<button class="link" aria-label="Remove {friend.name}" onclick={() => (removing = friend.code)}>Remove</button>
									{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			{:else}
				<p class="muted">You have no friends here yet. Share your code, or add the code of a friend.</p>
			{/if}
			<p>
				Your friend code: <b class="code">{formatCode(profile.code)}</b>
				<button class="link" disabled={busy} onclick={newCode}>New code</button>
			</p>
			<p><button class="button" disabled={busy} onclick={() => shareCode(profile.code)}>Share my code</button></p>
			<form class="add" onsubmit={addTyped}>
				<label for="friend-code">The code of a friend</label>
				<input
					id="friend-code"
					bind:value={friendInput}
					placeholder="K7QX-M2PA"
					maxlength="12"
					autocomplete="off"
					autocapitalize="characters"
					spellcheck="false"
				/>
				<button class="button" disabled={busy}>Add</button>
			</form>
		{/if}

		{#if message}<p class="message" role="alert">{message}</p>{/if}
		<p class="muted" aria-live="polite">{note}</p>
	{/if}
</section>

<style>
	.boards {
		display: grid;
		gap: 0.5rem;
	}
	.boards p {
		margin: 0;
	}
	h3 {
		margin: 0.6rem 0 0;
		font: 1.2rem/1.2 var(--font-display);
	}
	.board {
		width: 100%;
		border-collapse: collapse;
		font-variant-numeric: lining-nums tabular-nums;
	}
	.board td {
		padding: 0.25rem 0.4rem;
		border-bottom: 1px solid color-mix(in srgb, var(--sepia) 35%, transparent);
	}
	.board .rank {
		width: 2.5rem;
	}
	.board .total,
	.board .end {
		text-align: right;
		white-space: nowrap;
	}
	.board tr.me td {
		font-weight: 700;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.name,
	.add {
		display: grid;
		gap: 0.4rem;
	}
	.add {
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
	}
	.add label {
		grid-column: 1 / -1;
	}
	.check {
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}
	.code {
		letter-spacing: 0.08em;
		font-variant-numeric: lining-nums;
	}
	.invite {
		padding: 0.6rem 0.8rem;
	}
	.link {
		padding: 0;
		border: 0;
		background: none;
		color: var(--wax);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
	.link:hover:not(:disabled) {
		color: var(--wax-deep);
	}
	.link:disabled {
		opacity: 0.6;
		cursor: default;
	}
	input:not([type='checkbox']) {
		min-width: 0;
		padding: 0.35rem 0.5rem;
		border: 1px solid var(--ink);
		border-radius: 2px;
		background: var(--paper);
		color: var(--ink);
		font: inherit;
	}
</style>
```

- [ ] **Step 2: Put it on the score screen**

In `src/lib/ui/end/EndScreen.svelte`:
- Add the imports `import Boards from './Boards.svelte';` and `import type { BoardsApi } from '#lib/api/game';`.
- Add the prop `boardsApi = null` with the type `boardsApi?: BoardsApi | null;`. Add one line to the props comment: "Today's score screen also gets boardsApi (the boards)."
- Add this snippet after the `share` snippet:

```svelte
{#snippet social()}
	{#if boardsApi && !past}<Boards api={boardsApi} />{/if}
{/snippet}
```

- In each of the 3 layouts (`cols === 3`, `cols === 2` and one column), put `{@render social()}` right after `{@render share()}`.

In `src/routes/+page.svelte`, give the score screen the API: add `boardsApi={api}` to `<EndScreenView … />`.

- [ ] **Step 3: Run the checks**

Run: `npm test`, `npm run check` and `npm run lint`
Expected: all tests PASS, `svelte-check found 0 errors`, and no lint errors.

- [ ] **Step 4: Commit**

```bash
git add src/lib/ui/end/Boards.svelte src/lib/ui/end/EndScreen.svelte src/routes/+page.svelte
git commit -m "feat: names, the world board and friends on today's score screen"
```

---

### Task 7: The privacy text

**Files:**
- Modify: `src/routes/privacy/+page.svelte`

- [ ] **Step 1: Change the text**

Change line 5 to:

```svelte
	<p>Wunderlost does not ask for your real name or your email address. A name for the boards is optional.</p>
```

In the list under "What the game stores", add after the `<li>` about picks and scores:

```svelte
		<li>
			If you save a name: the name, a friend code and the list of your friends. Players who finish the puzzle of the day see
			your name and your points on the world board. Your friends see your name and your points of each day.
		</li>
```

In the list under "Your browser", add after the `<li>` about the tester code:

```svelte
		<li>A friend link keeps the friend code in local storage until you add the friend or say no.</li>
```

- [ ] **Step 2: Run the checks**

Run: `npm run check` and `npm run lint`
Expected: `svelte-check found 0 errors`, and no lint errors.

- [ ] **Step 3: Commit**

```bash
git add src/routes/privacy/+page.svelte
git commit -m "docs: the privacy text tells about board names and friends"
```

---

### Task 8: Probes, review, the live database and the release

- [ ] **Step 1: The fake server answers the new functions**

In `scripts/fake.mjs` of the globe session notes, answer `get_boards`, `suggest_name`, `set_my_name`, `new_friend_code`, `peek_code`, `add_friend` and `remove_friend` with in-memory state and the data shape of "The data of `get_boards()`". Give the world board 12 rows.

- [ ] **Step 2: Headless checks and shots**

Use the headless Playwright of the probes only. Never open a visible browser. Phone (390 px) and desktop (1360 px) shots of:
1. No name: the form with a made-up name, "New name", "Type a name", the check box.
2. A typed name with a digit: the `bad_name` text shows, and the form keeps the name.
3. Saved name, on the board in the first 5, 3 friends (one "Not finished"), the code and "Share my code".
4. "Show the first 12" open.
5. A friend link: open `/?friend=FFFFFFFF`. The address shows no `friend` after the load. After the puzzle, the score screen shows "Add Fay as a friend?". After "Add", Fay is in the friends board and the offer is gone.
6. `get_boards` fails: "The boards did not load" and "Try again". The rest of the score screen works.
7. A past day from the calendar: no boards.

Also check: "Share my code" copies the link on desktop; keyboard order and focus in the form; no horizontal scroll at 320 px.

- [ ] **Step 3: Independent review**

Get an independent read-only review (Sonnet) of the whole diff, with the plan, the decisions and the test results. Fix what it finds, and send the fix diff to the same reviewer.

- [ ] **Step 4: The owner's OK**

Send the owner the phone shots and ask for the OK in this session's chat. Two actions need the OK: the 2 migrations on the live database, and the push. A relayed OK does not count.

- [ ] **Step 5: Apply the migrations to the live database (after the OK)**

Use the exact commands of steps 1 to 3 of "Publish" in `README.md`. Never print `DATABASE_URL`: add `2>&1 | sed -E 's#postgres(ql)?://[^ ]+#[redacted-url]#g'` to each command. Apply the migrations before the push, so that the new client finds the functions.

- [ ] **Step 6: Push (after the OK)**

```bash
git push origin HEAD:main
```

Then tell the main session the commits. The main session checks CI and the live site.
