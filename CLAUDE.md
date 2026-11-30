# Wunderlost: project rules

## Versions

Owner rule, 2026-11-30: "Every large feature or rework gets a 0.x bump and minor patches & bumpfixes get 0.0x".

- The version is in `package.json`, with three numbers (for example 0.4.0). The footer of the site shows it: "v0.4" for 0.4.0, "v0.4.1" for 0.4.1.
- Each push to `main` that changes the game gets one new version, in the same push:
  - A large feature or a rework: add 1 to the middle number, and set the last number to 0 (0.4.2 becomes 0.5.0).
  - A small fix or patch: add 1 to the last number (0.4.0 becomes 0.4.1).
  - A push that changes only questions, the schedule, documents or tests gets no new version.
- If you are not sure which kind a change is, ask the owner.
- To set the version, run `npm version 0.5.0 --no-git-tag-version` (with the new number). It changes `package.json` and `package-lock.json`.
- Add the new version at the top of `CHANGELOG.md`: the number, the date and the changes in a few words.
