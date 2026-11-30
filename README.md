# Wunderlost

Wunderlost is a free daily geography game. Each day has 5 questions. For each question, pick the countries that match.

Play at <https://wunderlost-game.github.io/>.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the local development server. |
| `npm test` | Runs the unit tests. |
| `npm run check` | Checks the types. |
| `npm run build` | Builds the static site into `build/`. |
| `npm run content:check` | Checks the questions in `content/questions/` and the schedule. |
| `npm run content:schedule` | Adds puzzle days to `content/schedule.json`. |
| `npx supabase db start` | Starts the local database in Docker. The first start downloads the images. |
| `npx supabase db reset` | Makes the local database empty and applies the migrations again. |
| `npm run test:db` | Runs the database tests. Needs the local database. |
| `npx supabase start` | Starts the full local Supabase stack (database, sign-in and API) for the game. |
| `npm run test:api` | Runs the game API tests against the local stack. Needs `npx supabase start`, the local content and `.env`. |
| `npm run content:upload` | Writes the content to the database in `DATABASE_URL`. See `.env.example`. |
| `npm run debug:day -- <date>` | Debug mode, local database only: today's puzzle gets the questions of that day. "today" restores the real puzzle. |
| `npm run tester:code` | Makes a new tester code, stores its hash in the database in `DATABASE_URL`, and prints the tester link. The old code stops working. |
| `npm run map:build` | Makes `static/map/world.json` from the Natural Earth data. Run it after a change to `scripts/map/`. |

## Play locally

1. Start the local stack: `npx supabase start`.
2. Write the content to the local database: `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npm run content:upload`.
3. Run `npx supabase status -o env`. Put `API_URL` and `PUBLISHABLE_KEY` in `.env` as `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY`. See `.env.example`. `npm test`, `npm run build` and `npm run dev` need these 2 values.
4. Start the site: `npm run dev`.

## Debug mode

Add `?debug` to the address of any page, for example `https://wunderlost-game.github.io/?debug`. A debug bar then shows under the page, in this browser tab only. Open a page with `?debug=off` to remove it.

- **New player** forgets the player of this browser and loads the page again. You can then play today's puzzle again. The old player and its streak are gone from this browser, so use a private tab on your own phone.
- **Other days (local only):** start the local stack and write the local content (see "Play locally"). Then run `npm run debug:day -- 2026-12-05` and open the local site. Run `npm run debug:day -- today` to restore today's real puzzle. The command never connects to the live project.
- **Practice day:** a tester can play a practice day of 5 random approved questions. Open the tester link once, for example `https://wunderlost-game.github.io/?debug&tester=CODE`. The debug bar then shows a "Practice day" link. Practice scores never change the real stats or the streak. The practice page has its own stats. To get a tester link, run `npm run tester:code`. The command writes to the database in `DATABASE_URL`. With the `.env` value, that is the live project. Open a page with `?tester=off` to remove the code from this browser.

## Publish

Each push to `main` starts `.github/workflows/publish.yml`. The workflow runs all the checks. Then it publishes the site to GitHub Pages. The workflow reads `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the repository variables.

A push that changes the game also changes the version. The rules are in `CLAUDE.md` (Versions), and the list of versions is in `CHANGELOG.md`.

The workflow does not change the live database. Before you push a change that needs a new migration or new content, do these steps:

1. Make sure that `DATABASE_URL` in `.env` is the session pooler connection string of the live project, with no quotes. See `.env.example`.
2. Look at the migrations that are not in the live database yet: `npx supabase db push --dry-run --remote "$(grep '^DATABASE_URL=' .env | cut -d= -f2-)"`.
3. Apply them: run the same command with `--yes` in place of `--dry-run`. The CLI changes a hosted database only with `--yes`.
4. Write the content: `env -u DATABASE_URL npm run content:upload`. Then the script reads `DATABASE_URL` from `.env`, and not from the shell.

Never run the tests against the live project.

## Documents

- Design: `docs/specs/`
- Build plans: `docs/plans/`
