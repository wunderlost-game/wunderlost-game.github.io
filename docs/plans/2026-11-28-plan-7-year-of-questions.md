# Plan 7: A year of questions

**Goal:** approved questions for every puzzle day from 29 December 2026 to at least 28 December 2027.

**Method:** a topic plan for the full year first, then batches of approximately 108 questions. Each batch goes through research, an Opus blind check and a Sonnet review, and then goes live.

---

## Decisions

The owner made these decisions in chat on 28 November 2026.

1. **New families.** K "More home of items" (Food and drink), I "More sports" (Sports) and D "Plant ranges" (Animals and plants). Their rules are in "Family rules for this plan". Samples go into the templates doc after batch 1. The owner can still reject a family.
2. **New categories.** Flags, Music and film, and Tech and industry. The game then has 9 categories. Each day still uses 3 different categories (5 from the switch date S, see decision 5).
3. **Run mode.** Batches with no stops. A question that passes all checks goes live. Only a question with an open problem goes to the owner.
4. **Moves.** The flag questions in Culture and language move to Flags. The Eurovision questions move to Music and film. Do this in the category change (task 1), not before.
5. **New game rules (later on 28 November 2026).** All points are divided by 10: +10 for each correct pick, −5 for each wrong pick, ×2 gives 60, ×3 gives 120. From the switch date S, each day has 5 questions from 5 different categories, with difficulty 1, 1, 2, 2 and 3. The days before S keep their 3 questions. A question goes back into the pool 92 days after its last day. The schedule then picks at random from the pool, with a fixed seed. New and old questions have the same chance. The values are in `scripts/content/rules.js`.
6. **After batch 2 (later on 28 November 2026).**
   - Do not use a test that the player can see on the map, for example "no sea coast". The 3 landlocked topics are skipped.
   - "World organizations" is approved as family O (see "Family rules for this plan").
   - The owner left Taiwan to the batch session. Taiwan counts like Kosovo: it is an answer when the fact is true for it. The note gives only the fact, for example "Asus has its head office in Taipei."
   - An answer counts only the past. The prompt states the time limit: "up to 2026" for events, and "in November 2026" for a list that can change. Example: "Pick countries that hosted the FIFA Women's World Cup up to 2026." The year is the last year in the answers, so Formula 1 uses "up to 2025". 47 approved prompts got a limit on 28 November 2026. This replaces the rule that answers stay true until 31 December 2027.

## Numbers

- 365 days × 5 questions = 1,825 questions: 730 at difficulty 1, 730 at difficulty 2 and 365 at difficulty 3. A question can come back after 92 days, so the year needs fewer different questions. (Before decision 5: 365 days × 3 questions = 1,095 questions.)
- 8 approved questions wait for a day: 7 in Landmarks and history (2 at difficulty 1, 3 at difficulty 2, 2 at difficulty 3) and 1 in Nature and landscape (difficulty 2).
- Target: 41 new questions for each category and difficulty. Landmarks and history needs 39, 38 and 39. Nature and landscape needs 40 at difficulty 2. The total is 1,099 new questions.
- Batches 1 to 10 each give 4 questions for each category and difficulty: 9 × 3 × 4 = 108 questions. That is approximately 36 days at 3 questions a day, but only 18 days at 5 questions a day: each day uses 2 questions of difficulty 1. Batch 11 gives the rest and replaces rejected questions.
- Batch 1 must be live before 29 December 2026.

## Family rules for this plan

All rules in the templates doc still apply, with rule 11 (ASD-STE100) for the prompt and the note.

- **D. Plant ranges (Animals and plants, family 1).** One wild plant species. Its native range comes from one source, preferably Plants of the World Online (Kew). An introduced or cultivated range does not count.
- **K. More home of items (Food and drink, family 5).** The family 5 rules, with drinks, breads, sweets, sauces and other foods. Each item has exactly one home country in its Wikipedia article. No item with a disputed home.
- **I. More sports (Sports, family 6).** Winners, hosts or medal lists of one international competition, from one official or well-referenced list. The note gives the tie rule and says how former countries count (for example, West Germany counts as Germany when the official list says so). A list that changes has an `asOf` date.
- **Flags (family 4, Shared trait).** A visible feature of the national flag in use today: a star, a crescent, a cross, a sun, an animal, a weapon, a colour, text or the Union Jack. The source is a list or the flag articles. The note settles each edge case, for example a sun that looks like a star.
- **Music and film (families 5 and 6).** Home of items: the home country of a band, a singer, a film or a director. A band's home is the "Origin" in its Wikipedia infobox. Do not use a person whose birth country and nationality differ. Records: winners or hosts of one competition or award, for example Eurovision or the Academy Award for Best International Feature Film.
- **Tech and industry (families 3, 5 and 6).** Home of items: the country where a company started, when its headquarters is still in that country. Do not use a company that moved its home. On a list and Records: a fixed list, for example the countries that launched a satellite on their own rocket. A list that changes has an `asOf` date.
- **O. World organizations (Culture and language, and Landmarks and history).** The members of one international organization or treaty, from its official list. A current list goes in Culture and language and has an `asOf` date. A historical list, for example the founders or the first signers, goes in Landmarks and history. A former country counts as its successor when the source says so. No leaders, elections or disputed borders.

## Ownership of files

The STE session ("Apply the STE rule to questions and game text") owns `content/questions/*.json`, `scripts/content/validate*.js` and `src/**` until it sends a message that it pushed. Until then, this plan writes only in its scratchpad, in this plan file and in `docs/plans/plan-7-topics/`.

## Task 1: Add the 3 categories

Start after the STE session pushes.

1. Add `flags`, `music` and `tech` to `content/categories.json` with labels "Flags", "Music and film" and "Tech and industry" and short labels "Flags", "Music" and "Tech".
2. Update `src/lib/game/categories.ts` (its comment says 6 categories) and `src/lib/game/categories.test.ts`.
3. Move the flag questions to `flags` and the Eurovision questions to `music`. Move them to new files `content/questions/flags.json` and `content/questions/music.json`.
4. Run `npm run check`, `npm test` and `npm run content:check`. Commit.

## Task 2: The topic plan

1. Start one Sonnet agent for each of the 9 categories. Each agent lists 41 topics for each difficulty (123 topics; Landmarks and history and Nature and landscape use the targets above). Each topic has: a family, the yes-or-no test, the expected answer count, a source link and the items it uses.
2. The agents write `docs/plans/plan-7-topics/<category>.json`.
3. A script finds topics that repeat an existing question or another topic. Replace each repeat.
4. Commit the topic files.

## Task 3: One batch (repeat for batches 1 to 11)

1. **Draft.** 9 Sonnet agents, one for each category. Each writes 12 questions (4 for each difficulty) from the next unused topics in its topic file. Each question has `"status": "draft"`. The agents do web research and obey all question rules.
2. **Check.** Run the validator on the drafts together with the existing questions. Fix duplicate ids and prompts.
3. **Blind check.** 6 Opus agents, approximately 18 questions each. They get `id`, `prompt`, `note`, `source` and `asOf`, but not `answers`.
4. **Compare.** A script lists each difference between the draft answers and the blind answers. Decide each difference with evidence. Apply the inclusive rule: an arguable country goes in the answers, and the note explains it.
5. **Review.** 2 Sonnet agents of type `Plan` (they cannot edit files) check the prompt, the note, the source, the difficulty, the family rules and rule 11.
6. **Approve.** A question with no open problem gets `"status": "approved"`. A question with an open problem stays a draft and goes to the owner on the review page.
7. **Merge and schedule.** Add the questions to `content/questions/<category>.json`. Run `npm run content:schedule` and `npm run content:check`.
8. **Ship.** Run `npm test`. Commit and push `main`. Watch CI with `gh run watch <id> --exit-status`. Upload with `env -u DATABASE_URL npm run content:upload`. Check the number of future days in the live database.
9. **Record.** Update the progress table below and the Supply section of the templates doc.

## Progress

| Batch | Questions approved | Days live to | Status |
|---|---|---|---|
| Task 1 (categories) | – | – | done, live on 2026-11-28 |
| Task 2 (topics) | – | – | done: 9 lists, 904 topics |
| 1 | 78, and 5 owner samples as drafts | 2027-01-19 | live on 2026-11-28 |
| 2 | 81, and 1 owner draft | not scheduled yet | merged and pushed on 2026-11-28, the main session schedules it |

### Notes on the topic supply (2026-11-28)

- Topics for each list (difficulty 1/2/3): animals 33/49/41, culture 6/33/41, flags 33/41/49, food 27/49/39, landmarks 5/25/43, music 41/41/41, sports 2/23/45.
- Difficulty 1 is short. The 7 lists have 147 difficulty 1 topics, but the year needs approximately 365. Later batches need new difficulty 1 topics.
- `batch.mjs topics` now takes the counts for each category, for example `music:10,5,5`, and takes the topic kinds in turn.
- Removed because a 2027 event can change the answers: the UNESCO date palm and cassava bread entries, and the Friday and Saturday weekend.
- Nature has 10/22/42 topics and tech has 33/41/49. Together the 9 lists have 190 difficulty 1 topics.

### Notes on batch 1 (2026-11-28)

- Batch 1 had 102 drafts. Reviews dropped 16 of them, and the blind check dropped 3 more (moose, US dollar, African capitals). Their reasons are in the batch folder.
- The blind check found 21 drafts with other answers. 2 came from old prompts. The other 19 got more answers by the inclusive rule, or a better note.
- Rules that came from the blind check: a civil flag with no coat of arms counts (Peru, Bolivia, Guatemala, Andorra, Costa Rica, the Dominican Republic, Haiti, San Marino). A food or drink that is older than the division of Korea counts for both Koreas. A territory counts for its country when the question is about a place or a currency, but not for an official language of the state.
- A fact check after the blind check fixed 6 questions. France now counts for the CFP franc, by the territory rule. 5 notes got better sources or more careful words (king cobra, fennec fox, saltwater crocodile, butter chicken, Spanish in Antigua and Barbuda).
- The owner samples of the new kinds (composers, instruments and dances) wait in the content files as drafts.
- 20 approved questions have no day yet, because batch 1 has fewer difficulty 1 questions than difficulty 2. Batch 2 needs more difficulty 1 questions.

### Notes on batch 2 (2026-11-28)

- Counts came from the stock and the new rules. The approved stock was 53, 69 and 57 (difficulty 1, 2, 3). A pool for 93 days at 2, 2 and 1 questions a day needs approximately 186, 186 and 93. That is 21, 21 and 10 for each category. So the topic picks were 54 at difficulty 1, 41 at difficulty 2 and 11 at difficulty 3. The sports, culture and landmarks agents also wrote 12 new difficulty 1 topics.
- 113 drafts. 10 were dropped before the blind check and 21 after the reviews and the blind check. The reasons are in the batch folder. 81 questions are approved: 33, 33 and 15. Tech and industry has its first 17 questions, and Animals and plants has its first 2 plant questions (tea and the giant water lily).
- The reviews moved 16 questions to a higher difficulty. A "home of" question is difficulty 1 only if most players know the home of 3 of its items.
- Dropped kinds: memberships of organizations and treaties, and the form of government. They belonged to the candidate "World organizations", which the owner approved after batch 2 (decision 6). Their 5 topics are free again for batch 3. Taiwan as an answer was also avoided (the gaming gear question).
- The blind check found 17 drafts with other answers. The inclusive rule added Serbia (civil flag), Kosovo (Serbian is official) and the United Kingdom (euro in Akrotiri and Dhekelia). It also added the Netherlands (German Empire), Croatia (Holy Roman Empire), and Bolivia, El Salvador and Nicaragua (orange).
- The web fact check found 16 defects in 14 questions. 9 were fixed. IUCN source links stay (family 1 rule), and the United Kingdom stays by the territory rule. Events in 2028 are after the limit of the plan.
- IUCN and Kew block scripts. Mammal ranges come from the Mammal Diversity Database, and plant ranges from the Kew data through GBIF. Snowy owl, scarlet macaw and toco toucan wait for a bird source.
- The owner rejected nature-landlocked-africa because the map shows the answer (decision 6). The draft is removed.
- After batch 2, 34 approved difficulty 1 questions have no day, which is approximately 17 days. Difficulty 1 is still the limit, so batch 3 needs more difficulty 1 topics.

### Notes: animals, sports and tech

Batch 3 for these 3 categories (2026-11-28):
- 83 drafts. 12 were dropped after the reviews, the blind check and the fact check. 70 questions are approved: 32 at difficulty 1, 30 at difficulty 2 and 8 at difficulty 3. Animals has 4, 8 and 2, Sports 7, 10 and 3, and Tech 21, 12 and 3.
- 1 draft waits for the owner: sports-ballon-d-or-winner-countries. It is the first award in Sports, not a competition, so it is a new variant of family 6.
- Birds have a source now. Headless Chromium reads the BirdLife Data Zone table, and BirdLife is the Red List authority for birds. The bald eagle and the American flamingo are the first two bird questions from it.
- The blind check found the same answers for all drafts except one. The inclusive rule added Brazil and France to the American flamingo.
- 4 drafts repeat questions of other categories, so they were dropped. These are the Arctic fox, the Mekong giant catfish, the Alpine marmot and the Amazon river dolphin. They repeat the Arctic Circle, the Mekong, the Alps and the Amazon rainforest. Batch 1 dropped the Arctic fox and the Alpine ibex for the same reason.
- Tech rule: a move inside one country, or two head offices in one country, does not change the home. Items that failed: Rolex, ABB, Lenovo, Dr. Martens, Chanel, Spotify, Klarna, Orange, General Electric, Iberdrola, TK Elevator, Hyundai Elevator, Rockstar and Dacia.
- Sports rule: a former country counts for no country if the organizer gives it to none. So Kodeš (Czechoslovakia) at Wimbledon and the Soviet, Yugoslav, East German and Czechoslovak Olympic football golds add no answer. Each note says so. (Changed in batch 4: the Soviet Union now counts as Russia. Changed in batch 5: a single athlete also counts for the country of birth today.)
- Difficulty 1 topics are short in all 3 categories. New topic agents found 5 for animals, 6 for sports and 5 for tech. Batch 4 takes these, and more difficulty 2 and 3 topics.

Batch 4 for these 3 categories (2026-11-29):
- 77 topics gave 67 drafts. The reviews dropped 1: the Japanese camellia shares 5 of 6 answers with the mandarin duck. 66 questions are approved: 14 at difficulty 1, 26 at difficulty 2 and 26 at difficulty 3. Animals has 2, 5 and 4, Sports 6, 5 and 10, and Tech 6, 16 and 12.
- The blind check found 2 answer differences. Congo DR is now a rhino answer (a herd came back in 2023). Czechia is now a French Open answer, because the organizer shows Kodeš as Czech.
- The web fact check reported 10 defects in 70 questions. 7 are fixed. 3 stay by rule: the IUCN source link of family 1, and the weak name hints Sasol and PZL.
- Owner decisions: the sports award variant is approved, with the Ballon d'Or as the sample. In all sports questions, the Soviet Union counts as Russia, its successor state. Czechoslovakia, Yugoslavia and East Germany keep the organizer rule.
- Live questions changed by the Soviet rule: Russia is now an answer of sports-ballon-d-or-winner-countries (now approved) and sports-olympic-mens-football-gold-countries. The notes of sports-olympic-basketball-medals and sports-olympic-volleyball-gold changed, but not their answers.
- Animals difficulty 1 is near its limit. Most famous large mammals live in more than 20 countries (moose, cheetah, lion, hippo, giraffes). Others share 70% or more of their answers with an existing question. Birds of South America and South-East Asia fail the overlap rule for the same reason.
- Tech rule: two items of one company group must not be in one question. Items that failed: Kenworth (Paccar, like DAF), Wedgwood and Waterford (Fiskars, like Iittala), Kverneland (Kubota), Aleph Alpha (Cohere) and PZL-Świdnik (Leonardo).
- Tech items that failed the home rule: GSK, Sega, Hummel, Check Point, Cohere, Sukhoi, Antonov, Brainly, Frogwares and Villeroy & Boch. Name hints: IndiGo, Helibras, Turkcell, COMAC and Russian Helicopters.

Batch 5 for these 3 categories (2026-11-29):
- 68 topics gave 61 drafts. 3 were dropped: the electric eel (players know it as 3 species), the sandalwood tree (WCVP and IUCN disagree on India) and the ski lift makers (no fourth item passed). 58 questions are approved: 4 at difficulty 1, 29 at difficulty 2 and 25 at difficulty 3. Animals has 0, 9 and 8, Sports 2, 7 and 6, and Tech 2, 13 and 11.
- The blind check found 7 answer differences. Examples: the European larch loses 6 Balkan countries, because the JRC atlas shows it there only in Slovenia. The forest elephant gains 7 countries from the IUCN 2021 assessment.
- Name hints in Animals: "Siamese" and "Arabian" give answers away, so the prompts say "betta fish" and "white oryxes". A continent word stays (precedent: Asian elephant).
- Plants follow one source, WCVP, as the live teak question does. A WCVP unit of several countries counts for a country only with a second source.
- Tech name hints: Delhivery, COSCO, Copa, STM and Patagonia. Confusable names: True, and Titan (now "Titan Company"). Home rule: MX Player started in South Korea, and Nautor's Swan has an Italian legal base since 2024.
- New sports rule (main session, 2026-11-29): a single athlete who won for the Soviet Union, Czechoslovakia, Yugoslavia or East Germany gives the country where the athlete was born today as an arguable answer. A national team of Czechoslovakia or Yugoslavia still counts for no country.
- Live questions changed by this rule: Czechia is now an answer of sports-wimbledon-open-era-champion-countries (Kodeš), and Ukraine of sports-olympic-mens-100m-gold-countries (Borzov). The notes of sports-ballon-d-or-winner-countries, sports-australian-open-open-era-champion-countries and sports-olympic-womens-100m-gold-nationalities changed, but not their answers.
- Sports difficulty 1 is near its limit too. The topic agent found only the Champions League final hosts for batch 6.

Batch 6 for these 3 categories (2026-11-29, finished after the pause with the 43 drafts only):
- 50 topics gave 43 drafts. 1 was dropped: the ball python overlaps the shea tree by 0.77 after the blind check. 42 questions are approved: 3 at difficulty 1, 16 at difficulty 2 and 23 at difficulty 3. Animals has 0, 3 and 9, Sports 1, 13 and 2, and Tech 2, 0 and 12.
- Approved totals after batch 6: Animals 84 (14/37/33), Sports 104 (26/49/29) and Tech 127 (40/45/42).
- The inclusive rule added 7 answers. Examples: Uganda for the bongo (camera traps in 2018), Sweden for the Summer hosts twice (the 1956 horse events in Stockholm) and South Sudan for robusta coffee.
- The single-athlete rule gives Serbia (Seles) and Czechia (Mandlíková) to the US Open women. A Yugoslav doubles pair in table tennis counts for no country.
- Tech name hints: Swatch ("Swiss", batch 3 precedent) and Kiwi.com. Items that failed the other rules: Nestlé, Totvs and Dialog Axiata (items of existing questions or groups), Lululemon (a legal base in Delaware), Kelme (a merger with a Chinese company) and JetBrains (a head office in Amsterdam).
- The web fact check reported 2 note defects in 42 questions. Both are fixed.

### Notes: landmarks, nature and culture

A separate session writes the rest of plan 7 for Landmarks and history, Nature and landscape, and Culture and language. Its batch folder has `decisions.md` with every drop and change.

Batch 3 (2026-11-28):

- 71 drafts: 67 from the topic lists and 4 in a second round for difficulty 1. 9 were dropped. 62 questions are approved: 32, 24 and 6 (difficulty 1, 2, 3). Landmarks has 7/10/3, Nature 5/5/2 and Culture 20/9/1.
- Most difficulty 1 topics are new. They come from family O (founders in Landmarks, current members in Culture), family 7 (D-Day, Julius Caesar, the Spanish American wars of independence) and family 4 (languages and currencies).
- The overlap script dropped 6 drafts before the blind check. It drops a draft with a Jaccard overlap of 0.6 or more with a question of the same kind.
- The reviews moved 7 drafts from difficulty 1 to difficulty 2. Founders of ASEAN, OPEC and the Antarctic Treaty are difficulty 2, because players pick later members by mistake.
- The blind check and the reviews dropped 3 more drafts: the Atlantic coast of South America, the Mongol invasion battles and Spanish in North America.
- The inclusive rule added 25 arguable answers. Examples are Belgium for D-Day, Egypt for the Sinai Peninsula and the 4 small states in the Schengen Area de facto.
- The web fact check found 3 defects in 59 questions. All 3 are fixed.
- The 3 topic lists have no free difficulty 1 topics after batch 3. Batch 4 needs new difficulty 1 topics first, mainly for Nature and landscape.

Batch 4 (2026-11-29):

- New topic agents looked for strict difficulty 1 topics and found only 2: the Indian Ocean coast of mainland Africa and Five Eyes. The reviews moved Five Eyes to difficulty 2. Other categories must fill most difficulty 1 slots.
- 28 drafts. 3 were dropped: mine World Heritage Sites (a test on a word in the site name), the West Indies Federation (the same Caribbean map as 2 other questions) and the Macedonian front (Kosovo, which is disputed land). 25 questions are approved: 1, 13 and 11. Landmarks has 0/4/3, Nature 1/4/4 and Culture 0/5/4.
- The blind check and the fact check settled 3 answers: Cameroon stays in British West Africa (the infobox lists it), Kenya leaves German East Africa (Wituland was a separate area), and Mauritius counts for English and French.
- A missed arguable answer costs no points, because only a wrong pick costs 5. So the inclusive rule does not make a question harder.

Batch 5 (2026-11-29):

- The scheduler now keeps questions with almost the same answers 14 days apart (commit 75260c8). So an overlap with another kind of question no longer blocks a topic. This gave back 4 difficulty 1 topics: the Inca Empire, the Indian subcontinent, the Gulf Cooperation Council and the Arab Maghreb Union.
- 28 drafts. 6 were dropped: 3 names that give a country away (Gulf of Thailand, Indian subcontinent, Iranian languages), Gran Colombia (a claim on disputed land), the tallest minarets (an incomplete list) and the longest rail tunnels (2 lists disagree). 22 questions are approved: 2, 12 and 8. Landmarks has 1/2/3, Nature 0/4/3 and Culture 1/6/2.
- The reviews moved the Arab Maghreb Union to difficulty 2.
- The language prompts now say "national official language". Official status only in a state, region or territory does not count.
- The inclusive rule added arguable answers. Examples are Spain for the Sixth Coalition, Niger for English in West Africa, and Morocco, Tunisia and Egypt for the oldest universities.
- The web fact check found 4 note defects in 22 questions. All 4 are fixed.

Batch 6 (2026-11-29):

- Batches 2 and 3 dropped 7 drafts only for an overlap with another kind of question. They come back, because the scheduler keeps such pairs 14 days apart. 3 of them are difficulty 1: the Himalayas, the Mediterranean coast in Africa and the Nordic Council.
- The overlap script counted dropped drafts as live questions. It now leaves them out.
- 36 drafts. 4 were dropped: 3 names that give an answer country away (Kingdom of Romania, Spanish Netherlands, Polish-Soviet War) and the Sultanate of Zanzibar (its source text supports only 4 of 11 countries). 32 questions are approved: 3, 17 and 12. Landmarks has 0/8/3, Nature 2/5/5 and Culture 1/4/4.
- The Seven Wonders of the Middle Ages question uses only the typical list in its source. The sites that only some lists add make the test open.
- Reviews and fact checks can misread a source. 3 claims that they called missing were in the live wikitext (Khmer Empire, Kaghan Valley, Kazakh alphabets). Check the wikitext before a change.
- The web fact check found 1 note defect in 32 questions. It is fixed.

Batch 7 (2026-11-29):

- New topic agents found 46 topics for the 3 categories. 3 new difficulty 1 topics passed: the Allied Control Council, the Arctic Council founders and the Arab League in Africa.
- The Arctic Council founders stay at difficulty 1. The council has no later members, so the founders rule (difficulty 2) does not apply.
- 2 picks were rejected before the drafts: the largest palaces (the list is incomplete and contested) and the tallest lighthouses (the list counts only traditional lighthouses).
- 31 drafts. 1 was dropped: the longest cable-stayed bridge spans (0.80 overlap with the tallest bridges, the same kind). 30 questions are approved: 3, 15 and 12. Landmarks has 2/4/3, Nature 0/6/4 and Culture 1/5/5.
- The reviews moved the Commonwealth in the Americas to difficulty 2.
- The inclusive rule added arguable answers. Examples are Romania and Poland for the tallest churches, the Jamboree co-hosts, and Kuwait for the Tigris-Euphrates basin.
- 2 prompts rest on a Wikipedia list (fjord regions and geyser fields). They end "in November 2026", because the list can change.
- The web fact check found no note defect in 30 questions.

Batch 8 (2026-11-29):

- Plan 7 targets count only new questions. After batch 7 the gaps at difficulty 1, 2 and 3 were: Landmarks 29/5/21, Nature 29/13/22 and Culture 14/4/22. So batches 8 to 11 take every difficulty 1 topic they find, few difficulty 2 topics and many difficulty 3 topics.
- New topic agents found 35 topics. 5 new difficulty 1 topics passed: the yuan, yen and won, the Arab League in Asia, the Pan-American Highway, the open Atlantic coast of Europe and mountains in Europe above 2,700 m.
- 29 drafts. 1 was dropped: the ESA founders (0.62 overlap with the Council of Europe founders, the same family). 28 questions are approved: 5, 11 and 12. Landmarks has 1/4/3, Nature 2/5/3 and Culture 2/2/6.
- The name rule also covers regions. Bohemian Massif (Czechia) and Indo-Gangetic Plain (India) were not used. Chinese characters and Francophonie Summit hosts were also rejected.
- The inclusive rule added arguable answers. Examples are Taiwan (the unit of its currency is the yuan), Egypt (the Sinai Peninsula, and Giza as an honorary New 7 Wonders finalist) and Venezuela (a route of the Pan-American Highway).
- The web fact checks found 3 note defects in 28 questions. All 3 are fixed.

Batch 9 (2026-11-29):

- The gaps after batch 8 at difficulty 1, 2 and 3 were: Landmarks 28/1/18, Nature 27/8/19 and Culture 12/2/16. Batch 9 took difficulty 1 and 3 topics, and difficulty 2 topics only for Nature.
- New topic agents found 32 topics. Only 2 new difficulty 1 topics passed: the 10 largest art museums and mountains in North America above 3,000 m. Culture found no difficulty 1 topic.
- 27 drafts. 3 were dropped: the 40th parallel south (too alike to the live line questions), the Seven Second Summits (K2 is in the Kashmir region) and the Tripartite Pact (Yugoslavia makes Kosovo arguable). 24 questions are approved: 2, 6 and 16. Landmarks has 1/1/7, Nature 1/3/3 and Culture 0/2/6.
- The main session asked for no 4th meridian question. The free topics for the 20th, 60th and 90th meridians east are now skip.
- The CIA discontinued the World Factbook on 4 February 2026. The coastline question uses its last values, so it has no time limit.
- A new Culture kind waits for the owner: countries with the seat of an organization, for example the headquarters of UN agencies.
- The web fact checks found 2 note defects in 24 questions. Both are fixed.

Batch 10 (2026-11-29):

- The owner paused question work on 29 November 2026. Then the owner asked for questions from the 18 topics that were already picked. Batch 11 does not start.
- The owner approved a new Culture kind: the country of the main headquarters of each body in one named group. Branch offices do not count. A body with 2 official seats counts both. The 3 samples are UN specialized agencies, EU institutions and UN regional commissions.
- 18 drafts. 1 was dropped: the Central Powers (the family 7 rule forbids a war whose sides were mostly former countries). 17 questions are approved: 6, 3 and 8. Landmarks has 2/2/2, Nature 2/1/5 and Culture 2/0/1.
- Old skips came back when the overlap was with another category or family. They are KAZA, the Altiplano, the Mesoamerican Barrier Reef, the Great Northern War, the Visigothic Kingdom and the Konbaung kingdom. The 50 World Heritage Sites question came back with "in November 2026".
- The inclusive rule added arguable answers. Examples are India for Southeast Asia and China for the Konbaung kingdom. The Greater Antilles add the United States and the United Kingdom for their territories.
- Disputed land kept 2 arguable countries out of the answers. The notes do not discuss it.
- The web fact checks found 1 note defect in 17 questions. It is fixed.
- The gaps after batch 10 at difficulty 1, 2 and 3 are: Landmarks 25/0/9, Nature 24/4/11 and Culture 10/0/9.

### Notes: flags, food and music

A separate session writes the rest of plan 7 for Flags, Food and drink, and Music and film. Its batch folder has `decisions.md` with every drop and change.

Batch 3 (2026-11-28):

- 92 drafts: 85 from the topic lists and 7 in a second round for difficulty 1. 11 were dropped. 81 questions are approved: 35, 33 and 13 (difficulty 1, 2, 3). Flags has 8/4/2, Food 9/16/4 and Music 18/13/7.
- 23 topic items repeated items of live questions, so they were swapped before the drafts. The overlap script dropped 4 flags drafts before the blind check.
- The reviews moved 15 drafts to a higher difficulty. Kept at difficulty 1 against a review: the Whitney Houston and Bruno Mars singer questions.
- Flags rules from the blind check: a colour in a coat of arms counts. A country with land in both Europe and Asia counts for both regions. Cyprus counts for Europe too, because it is in the European Union.
- Flags drafts with a "main symbol" test or a weak test were dropped: weapon, plant, diagonal band, plain disc, Southern Europe blue and South America blue.
- Home of items: many items were swapped. A name gave a country away (Black Forest gateau, Train to Busan, Inca Kola). A person had two nationalities (Bublé, Kylie Minogue, Nelly Furtado, Aznavour, Scorsese, Thalía, Nolan). A film had two or more production countries (Crocodile Dundee, Ong-Bak, Capernaum).
- The web fact check found defects in 15 of 81 questions. All are fixed.
- Free topics after batch 3 (difficulty 1/2/3): flags 1/17/38, food 1/26/30, music 0/13/21. Batch 4 needs new difficulty 1 topics first. The 9 composer, instrument and dance topics for difficulty 1 wait for the owner.

Batch 4 (2026-11-29):

- 40 drafts: 22 from the topic lists and 18 from new topics for difficulty 1. 6 were dropped. 34 questions are approved: 11, 7 and 16 (difficulty 1, 2, 3). Flags has 7/0/4, Food 4/4/8 and Music 0/3/4.
- The main session asked for difficulty 1 first, mostly in Flags and Food. Music still had 14 unused difficulty 1 questions, so its 6 new difficulty 1 topics wait for batch 5.
- New flags rule for a top stripe: only a flag with horizontal stripes counts. A triangle, a box in the corner or a band at the left can cover part of the top, and the stripe on the rest of the top counts.
- Orange counts as yellow in all flags questions (precedent: the Asia yellow question). So Zambia and the Marshall Islands count.
- Dropped for overlap: 2 flags drafts and 7 flags topics shared more than half of their answers with other questions.
- Home of items: traps were swapped (Costa Coffee, Indomie, Nando's, Caesar, Club-Mate, Red Stripe). A singer with a crime record and two films with sensitive subjects were removed.
- The web fact check found 8 note or term defects and no wrong answer. All are fixed.
- Free topics after batch 4 (difficulty 1/2/3): flags 1/13/32, food 1/22/24, music 6/9/16. Batch 5 has 9 new food topics and 5 new flags topics for difficulty 1.
- Flags difficulty 1 is nearly used up: most well-known flag traits are in live questions or were dropped for overlap. Flags needs 15 more at difficulty 1.

Batch 5 (2026-11-29):

- 37 topics gave 31 drafts. 31 questions are approved: 8, 12 and 11 (difficulty 1, 2, 3). Flags has 2/2/2, Food 3/7/2 and Music 3/3/7.
- The reviews moved 9 drafts from difficulty 1 to 2, because most players do not know the homes of their items. Strict difficulty 1 leaves few questions in each batch.
- Flags: 6 of 12 topics were skipped, because their answers repeat a live question or most countries of the region are answers.
- People were removed for a crime record, a party candidacy, a political list or a political statement. Trap names were swapped (Wall's, Magnum, Hot pot, Marabou, Brainstorm).
- An Armenian and an Azerbaijani dish were in one question. A Georgian dish replaced the Azerbaijani one.
- The web fact check found 2 source defects and no wrong answer. Both are fixed.
- Free topics after batch 5 (difficulty 1/2/3): flags 0/10/27, food 1/21/21, music 0/6/12. Plan 7 still needs flags 13/26/28, food 16/3/20 and music 11/13/14. All 3 lists need new topics, most of all for difficulty 1.
