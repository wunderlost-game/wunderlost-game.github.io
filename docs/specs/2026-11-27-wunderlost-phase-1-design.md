# Wunderlost: Phase 1 design

- Date: 2026-11-27
- Status: Approved
- Scope: Phase 1 of 3 (the daily game). Phases 2 and 3 get their own specs.
- Changed on 2026-11-28: all points are divided by 10 (+10 and −5), and each day from the switch date S has 5 questions. The other text of this spec still has the old values. See decision 5 in `docs/plans/2026-11-28-plan-7-year-of-questions.md`.

## 1. Summary

Wunderlost is a free daily geography game in the browser. Each day has 3 questions from named categories, for example "Countries that have hosted the Summer Olympics". The player picks up to 3 countries for each question. After 3 picks, the player can risk a 4th pick for a ×3 bonus.

The game has a hand-drawn "Field Sketchbook" look: white paper, watercolour washes and handwriting.

The front end is a static SvelteKit site on GitHub Pages. Supabase keeps the questions secret, checks the answers and stores each play.

## 2. Goals and non-goals

### Goals

1. A daily puzzle that is the same for all players.
2. Questions with clear, checkable answers and a source for each question.
3. A map that is easy to use on a phone, with search for small countries.
4. Answers that stay on the server until the player locks in. Phase 2 leaderboards depend on this.
5. A player ID from the first visit, so Phase 2 can keep the history of each player.
6. No cost to run.

### Non-goals for Phase 1

Accounts, leaderboards, friends, a practice mode, a puzzle archive, sound, a dark theme and a time limit. Section 15 lists the later phases.

## 3. Player experience

### 3.1 Screens

| Screen | Content |
|---|---|
| Home | Puzzle number ("Wunderlost #12"), date, the 3 categories of the day, Play button, "How to play" link. After the player finishes, Home shows the results and a countdown. |
| Question (×3) | Category chip and question text. World map with drag and zoom. Search box. Pick slots 1 to 3, then an optional 4th slot ("Risk a 4th, ×3"). Score hint. "Lock in" button. |
| Reveal (×3) | Each pick with ✓ +100 or ✗ −50. The bonus and the question score. The map paints all correct countries. A list of all correct answers, the note and the source link. "Next" button. |
| Results | Total score, one line for each question, Share button, current streak and best streak, countdown to the next puzzle. |
| How to play | The rules in section 4, with one worked example. |
| Privacy | A short plain-language note. See section 11. |

### 3.2 Pick controls

1. Tap a country on the map to add it to the next free slot.
2. Type 2 or more letters in the search box to see matching countries. Select one to add it.
3. Tap a filled slot, or the same country on the map, to remove it.
4. The 4th slot appears only when slots 1 to 3 are full.
5. "Lock in" works when at least 1 slot is full.
6. On a territory, the label shows the territory and its country, for example "Greenland (Denmark)".

### 3.3 Share text

```
Wunderlost #12 · 1,950
Sports   ✓✓✓     ×2   600
Food     ✓✓✗          150
Animals  ✓✓✓✓    ×3  1200
wunderlost-game.github.io
```

The Share button copies this text. If the browser blocks the copy, the page selects the text so the player can copy it.

## 4. Rules

1. A new puzzle starts every day at 00:00 UTC. All players get the same puzzle.
2. A player can play each puzzle once.
3. For each question, the player picks 1, 2 or 3 different countries.
4. After 3 picks, the player can add a 4th pick.
5. Each correct country gives +100. Each wrong country gives −50.
6. Exactly 3 picks, all correct: the score is doubled (600).
7. 4 picks, all correct: the score is tripled (1,200).
8. 4 picks with one or more wrong: the player loses all +100s and keeps the −50s.
9. A territory counts for its country.
10. There is no time limit. Submissions for a puzzle close at 00:00 UTC.

### 4.1 Score table

`n` is the number of picks. `c` is the number of correct picks. `w` is the number of wrong picks.

| n | Correct / wrong | Score | Rule |
|---|---|---|---|
| 1 | 1 / 0 | 100 | Sum |
| 1 | 0 / 1 | −50 | Sum |
| 2 | 2 / 0 | 200 | Sum |
| 2 | 1 / 1 | 50 | Sum |
| 2 | 0 / 2 | −100 | Sum |
| 3 | 3 / 0 | 600 | ×2 |
| 3 | 2 / 1 | 150 | Sum |
| 3 | 1 / 2 | 0 | Sum |
| 3 | 0 / 3 | −150 | Sum |
| 4 | 4 / 0 | 1,200 | ×3 |
| 4 | 3 / 1 | −50 | Gamble lost |
| 4 | 2 / 2 | −100 | Gamble lost |
| 4 | 1 / 3 | −150 | Gamble lost |
| 4 | 0 / 4 | −200 | Gamble lost |

Formula:

- If `n = 4` and `w = 0`: score = 1,200.
- If `n = 4` and `w > 0`: score = −50 × `w`.
- If `n = 3` and `w = 0`: score = 600.
- Else: score = 100 × `c` − 50 × `w`.

The best daily total is 3,600. The worst daily total is −600.

## 5. Countries

1. The game has 197 countries: the 193 UN members, Vatican City, Palestine, Kosovo and Taiwan. Each one counts as its own country.
2. Each country has a 3-letter code (ISO 3166-1 alpha-3, and `XKX` for Kosovo), an English short name and search aliases. Examples of aliases: "USA", "UK", "Holland", "Czech Republic", "Ivory Coast", "Burma", "Swaziland".
3. A territory counts for its sovereign country. Examples: Greenland counts as Denmark, Puerto Rico as the United States, French Guiana as France.
4. For disputed areas, the game follows the UN. Crimea counts as Ukraine, Northern Cyprus as Cyprus, Somaliland as Somalia, and the Chagos Archipelago as Mauritius.
5. Western Sahara and the Siachen Glacier belong to no country. The player cannot pick them.
6. Search matches names and aliases. It ignores case and accents.
7. One file, `content/countries.json`, is the source for the country list. The front end and the database both use it.

## 6. Categories and question rules

### 6.1 Categories

| Category | Example question |
|---|---|
| Food and drink | Countries in the top 10 cocoa producers (FAOSTAT) |
| Animals and plants | Countries where wild tigers live |
| Sports | Countries that have hosted the Summer Olympics |
| Nature and landscape | Countries with a mountain higher than 6,000 m |
| Culture and language | Countries where Spanish is an official language |
| Landmarks and history | Countries with a building taller than 500 m |

Each day uses 3 different categories. Question 1 is the easiest and question 3 is the hardest.

### 6.2 Rules for every question

1. Each country passes or fails one clear yes-or-no test. "Has won the FIFA Men's World Cup" is a good test. "Is famous for cheese" is not.
2. A question has 4 to 20 correct countries.
3. A question has a source link.
4. A question about facts that change has an "as of" date.
5. A question has a note for edge cases. Example: "England won in 1966. England counts as the United Kingdom."
6. A question has a status: `draft` or `approved`. Only approved questions go into a puzzle.
7. A question has a difficulty from 1 (easy) to 3 (hard).

### 6.3 Question record

```json
{
  "id": "sports-summer-olympics-hosts",
  "category": "sports",
  "difficulty": 1,
  "prompt": "Pick countries that have hosted the Summer Olympics",
  "answers": ["GRC", "FRA", "USA", "GBR", "SWE", "BEL", "NLD", "DEU", "FIN", "AUS", "ITA", "JPN", "MEX", "CAN", "RUS", "KOR", "ESP", "CHN", "BRA"],
  "note": "Counts the host country of each Games up to Paris 2024. The 1956 equestrian events in Sweden count. Moscow 1980 counts as Russia, and Berlin 1936 and Munich 1972 count as Germany.",
  "source": "https://www.olympics.com/en/olympic-games",
  "asOf": "2026-11-27",
  "status": "draft"
}
```

The example answer list is for format only. The content review checks every list.

## 7. Content workflow

1. I write draft questions in `content/questions/<category>.json`.
2. `npm run content:check` rejects a question when one of these is true:
   - It has fewer than 4 or more than 20 answers.
   - An answer is not a code in `content/countries.json`.
   - An answer appears twice.
   - The source is missing.
   - The `id` or the prompt is not unique.
   - The category or difficulty is not valid.
3. You review the drafts and set `status` to `approved`.
4. `npm run content:schedule` adds dates to `content/schedule.json`. Each date gets 3 approved questions from 3 different categories, in order of difficulty. The script never uses a question twice. It warns when fewer than 7 future days have a puzzle.
5. `npm run content:upload` writes the countries, questions and schedule to the database. It connects with the database connection string in the local `.env` file. Use the "session pooler" string, because the direct connection on the free plan needs IPv6. Git never commits `.env`.

Launch target: 14 days of puzzles, which is 42 approved questions. I write approximately 60 drafts so you can reject weak ones.

## 8. Architecture

```
Browser (SvelteKit static site on GitHub Pages)
   │  supabase-js: anonymous sign-in, RPC calls
   ▼
Supabase
   ├── Auth: anonymous users (Phase 2 adds email and social sign-in)
   ├── public schema: countries (read-only), RPC functions
   └── private schema: questions, puzzles, plays (no direct access)
```

### 8.1 Front end

- SvelteKit with TypeScript and `@sveltejs/adapter-static`. The site is a single-page app with a `404.html` fallback for GitHub Pages.
- Routes: `/` (home and results), `/play`, `/how-to-play`, `/privacy`.
- `@supabase/supabase-js` for sign-in and function calls.
- `d3-zoom` and `d3-selection` for drag and zoom on the map.
- Fonts from `@fontsource` packages, served with the site. No requests go to Google Fonts.
- No analytics and no third-party trackers.

### 8.2 Map data

1. A build script makes `static/map/world.json` from Natural Earth 1:50m data (the `world-atlas` package).
2. The script removes Antarctica and projects the shapes with the Natural Earth 1 projection.
3. The script maps every Natural Earth feature to one of three things: a country code, a sovereign country code (for a territory), or "none" (for Western Sahara and the Siachen Glacier). The script fails on a feature with no mapping.
4. The script simplifies the shapes. The target file size is under 250 KB after gzip.
5. Countries too small to tap at the default zoom get a dot. A country with no shape in the data gets a dot at its location. Search always finds every country.
6. Zoom goes from 1× to 12×. The map also has "+", "−" and "Reset" buttons.

### 8.3 Supabase: sign-in

1. On the first visit, the client calls `signInAnonymously()`. supabase-js keeps the session in local storage.
2. Every later call uses this session.
3. If local storage is cleared, the player gets a new ID. Phase 1 accepts this loss.
4. "Allow anonymous sign-ins" must be on in the Supabase project.

### 8.4 Supabase: tables

| Schema.table | Columns | Access |
|---|---|---|
| `public.countries` | `code` (PK), `name` | Read by `anon` and `authenticated`. No writes. |
| `private.questions` | `id` (PK), `category`, `difficulty`, `prompt`, `answers text[]`, `note`, `source`, `as_of`, `status` | None. Only functions read it. |
| `private.puzzles` | `date` (PK), `number` (unique), `question_ids text[3]` | None. Only functions read it. |
| `private.plays` | `user_id`, `date`, `question` (1–3), `picks text[]`, `results boolean[]`, `score`, `created_at`. PK (`user_id`, `date`, `question`). | None. Only functions read and write it. |

Row Level Security is on for every table. The Data API does not expose the `private` schema.

### 8.5 Supabase: functions

All functions are `SECURITY DEFINER` with `search_path = pg_catalog, pg_temp`. This puts temporary objects last, so they cannot replace built-in types. Only the `authenticated` role can call them. Anonymous users have this role.

`get_puzzle(p_date date default null) returns jsonb`

1. If `p_date` is null, use today (the UTC date on the server).
2. If `p_date` is after today, raise `future_puzzle`.
3. If there is no puzzle for `p_date`, return null.
4. Return the number, the date, and for each question the category, difficulty and prompt.
5. For each question that the caller already submitted, also return the reveal (see `submit_picks`).

`submit_picks(p_date date, p_question smallint, p_picks text[]) returns jsonb`

1. If the caller is not signed in, raise `not_signed_in`.
2. If `p_date` is not today, raise `puzzle_closed`.
3. If `p_question` is not 1, 2 or 3, raise `bad_question`.
4. If `p_picks` has fewer than 1 or more than 4 codes, raise `bad_picks`.
5. If a code appears twice, or is not in `public.countries`, raise `bad_picks`.
6. If the question of the puzzle does not exist or is not approved, raise `bad_question`.
7. If the caller already submitted this question, raise `already_submitted`.
8. Calculate the result of each pick and the score with the formula in section 4.1.
9. Save the play.
10. Return the reveal: each pick with its result, the multiplier (1, 2 or 3, or 0 when the gamble is lost), the score, all correct answers, the note, the source and the "as of" date.

`get_my_stats() returns jsonb`

1. Return the number of finished puzzles, the current streak and the best streak for the caller.
2. A puzzle is finished when all 3 questions have a play.
3. The current streak counts finished puzzles on consecutive days up to today or yesterday.

### 8.6 Time

1. "Today" is `(now() at time zone 'utc')::date` on the server.
2. The client shows the countdown to the next 00:00 UTC.
3. The client does not decide which puzzle is today. It asks the server.

## 9. Visual design: Field Sketchbook

### 9.1 Tokens

| Token | Value | Use |
|---|---|---|
| `paper` | `#ffffff` | Background |
| `ink` | `#2b4a6f` | Text, coast lines (9.1:1 on paper) |
| `ink-muted` | `#56708c` | Secondary text (5.1:1) |
| `accent` | `#b44f34` | Category chip, links, the 4th slot (5.1:1) |
| `wash-land` | `#7fb7a4` | Land wash |
| `wash-shadow` | `#9cc3e0` | Offset second wash |
| `pick` | `#e07a5f` | Picked countries. Fill only, never text (2.9:1). |
| `ok` | `#3f7f5f` | Correct (4.8:1) |
| `bad` | `#b44f34` | Wrong (5.1:1) |
| `line` | `#c9d6e2` | Dividers, empty slots |

### 9.2 Type and drawing

1. Display font: Caveat. Body font: Patrick Hand. Both use the SIL Open Font License.
2. The land has two watercolour washes, with a small offset, and a thin ink line for coasts and borders.
3. Buttons and slots have slightly irregular, hand-drawn corners.
4. Do not use cream paper colours or typewriter fonts. These are part of Farflung's look.

### 9.3 Accessibility

1. Every text colour in 9.1 meets WCAG AA contrast (4.5:1) on `paper`. The ratios are in the table. A new text colour must pass the same check.
2. Results use ✓ and ✗ as well as colour.
3. Every action works with the keyboard. The search box gives a full keyboard path to every country.
4. Tap targets are at least 44 × 44 px.
5. Animations stop when the device asks for reduced motion.

### 9.4 Motion

1. A pin drops when the player adds a pick.
2. On the reveal, an ink line draws around each correct country.
3. The question score counts up.

## 10. Errors

| Case | What the player sees | What the client does |
|---|---|---|
| No connection, or Supabase does not answer | "Can't reach the server. Check your connection and try again." and a Retry button | Keeps the picks on screen |
| `already_submitted` | The reveal for that question | Reloads the day with `get_puzzle` |
| `puzzle_closed` | "This puzzle ended at 00:00 UTC. Today's puzzle is ready." | Loads today's puzzle |
| `future_puzzle` | Never shown. The client asks only for today. | Logs the error |
| No puzzle today | "No puzzle today. Come back tomorrow." | Shows the countdown |
| `bad_picks` or `bad_question` | "Something went wrong with your picks. Try again." | Clears the slots for that question and logs the error |

## 11. Privacy

1. Phase 1 stores an anonymous player ID, the plays and their times. Supabase Auth also keeps the IP address and the browser name of each sign-in with the player ID. Phase 1 stores no names and no email addresses.
2. Supabase and GitHub Pages keep standard server logs, which include IP addresses.
3. The site uses local storage only for the Supabase session.
4. The site loads no fonts, scripts or trackers from other companies.
5. The Privacy page says these points in plain language. It names Supabase and GitHub as service providers.

## 12. Tests

Every behaviour gets a test first. The test must fail for the right reason before the code is written.

### 12.1 Database (pgTAP, local Supabase in Docker)

1. All 14 rows of the score table in section 4.1.
2. Each error in section 8.5.
3. One submission for each question.
4. No puzzle for a future date.
5. The `anon` and `authenticated` roles cannot read `private` tables directly.
6. `get_puzzle` never returns answers for a question that the caller has not submitted.
7. `get_my_stats` counts streaks correctly over gaps.

### 12.2 Front end (Vitest)

1. Search: names, aliases, case, accents.
2. Territory labels and mapping.
3. Share text, including a lost gamble.
4. Countdown to 00:00 UTC.
5. Pick slot rules: the 4th slot, removal, duplicates.

### 12.3 Content and map scripts (Vitest)

1. Each rejection rule in section 7.
2. The schedule rules: 3 categories, difficulty order, no repeats.
3. The map script fails on an unmapped feature.

### 12.4 Manual check before each release

Play a full puzzle in a browser at phone size (375 px wide) and desktop size.

## 13. Publishing

1. GitHub organization: `wunderlost-game`. Your membership stays private.
2. Repo: `wunderlost-game/wunderlost-game.github.io`, public.
3. Site: `https://wunderlost-game.github.io/`.
4. Commits use the author "Wunderlost" with a no-reply address.
5. On each push to `main`, GitHub Actions runs the content check, the Vitest tests, the pgTAP tests (with the Supabase CLI and Docker) and the build. Then it publishes the site with `actions/deploy-pages`.
6. The Supabase URL and the publishable key are repository variables. They are public by design. Row Level Security protects the data.
7. Database changes live in `supabase/migrations/`. The Supabase CLI applies them to the project.
8. The database connection string stays in the local `.env` file only. Phase 1 does not need the Supabase secret key.
9. Cost: £0 on the free GitHub and Supabase plans.

## 14. Your actions

1. Create the GitHub organization `wunderlost-game`. Approve the GitHub CLI for the organization if GitHub asks.
2. Create a free Supabase account and project.
3. In the project, switch on anonymous sign-ins.
4. Log in with the Supabase CLI (`npx supabase login`) and link the project.
5. Put the database connection string in `.env`. Do not paste it in the chat.
6. Review and approve the draft questions.

## 15. Later

| Phase | Content |
|---|---|
| 2 | Accounts: email and social sign-in. The anonymous ID becomes a full account and keeps its history. Daily leaderboard. CAPTCHA (Cloudflare Turnstile) on sign-in. Privacy notice update. "Delete my account". |
| 3 | Friends: friend requests, friends list, friends leaderboard. |
| Optional | An itch.io page as a shop window, with screenshots, a devlog and a link to the real site. The game stays on GitHub Pages, because a game in an itch.io frame loses storage and sign-in in some browsers. |

## 16. Decisions

| Decision | Reason |
|---|---|
| No rarity scores | Every correct country gives 100. The −50 penalty and the 4th-pick gamble give the tension. |
| Server-side answers and scores | Phase 2 leaderboards need scores that players cannot fake by reading files. |
| One UTC day for all players | Leaderboards need one shared puzzle day. |
| SvelteKit | Built-in transitions, small downloads and code that is close to HTML. |
| Supabase | Database, sign-in and row security on a free plan with no payment card. Database functions can keep answers secret. |
| Natural Earth data | Public domain, with a known country list. |
| GitHub organization | Hides your name from the site address and the repo page. |
