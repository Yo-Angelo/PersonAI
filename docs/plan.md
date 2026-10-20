# PersonAI plan

## Roadmap
| Phase | Deliverable | Notes |
|---|---|---|
| 1. Data foundation | Vendor aqiu384 JSON (P3R, Episode Aigis, P4G, P5R); skill-array decoder; canonical persona IDs | Everything depends on this |
| 2. Rule engine + checklist | Manual compendium checklist; one-step forward/reverse recipes | Works for all platforms |
| 3. P3R save import | Port Luckyseer's browser parser | Lowest effort |
| 4. Fusion trees | Cheapest-path search from owned personas; level/unlock/DLC filters | The differentiating feature |
| 5. ML dataset | Collect and label community builds + donated saves | Start alongside phase 1 |
| 6. ML models | kNN baseline → LightGBM LambdaRank + skill prediction; hit rate@5, NDCG@5 | CS 441 core |
| 7. P4G + P5R save import | P4G fixed offsets; P5R AES + zlib | Validate against real saves |
| 8. Integrate + evaluate | Model ranks, rule engine builds trees; user preference test; write-up | |

## Roadblocks
- **Training data is thin**: no ready-made build dataset. Target 300–500 labeled builds; fallback to expert guide recommendations.
- **"Why ML?"**: most of the app is rules; the model must beat a simple heuristic.
- **Save offsets may be wrong/outdated**: P4G from 2016, P5R recently fixed several times, P3R shifted once after a patch.
- **Not enough real saves**: ask friends/classmates early, for several points in each game.
- **Name mismatches** across saves, datasets and scraped posts → canonical ID layer.
- **Unknown rules**: P3R inheritance-slot table, summon costs.
- **Scope creep**: cut line = P3R + one other game; P5R save import as stretch goal.
- **Game Pass saves**: GUID file names, unverified formats; get one real sample per game.
- **Licensing**: no Atlus art, read-only, local-only, not-affiliated notice.

## Team split (3 people)
- **Person 1 — Data + ML**: scraping/labeling pipeline, splits, kNN baseline, ranker, skill prediction, evaluation. Exposes `rank(playerState)`.
- **Person 2 — Rule engine**: data layer + canonical IDs (start week 1), per-game fusion rules, inheritance, unlocks, tree search. Exposes `fusionTree(target, playerState)` and `isFusable(persona, playerState)`.
- **Person 3 — Front end + save import**: checklist, recommendations, tree view; P3R → P4G → P5R parsers with validation and fallback. Produces `playerState`.
- **Shared**: everyone labels builds early; agree on `playerState` and canonical IDs in week 1; contribute test saves.

## Save data collection
- Google Forms supports file uploads, but respondents must sign in and files are named after their Google account. Test the form from a personal (non-Illinois) account; leave file-type restriction off so .sav/.bin/.DAT work.
- Ask for **every save slot** — consecutive saves give "state → next fusion" training labels.
- Also ask: platform (Steam/Game Pass), difficulty, NG+, DLC owned, optionally "what were you building next?"
- Later: a "donate your data" page that parses saves in the browser and submits only a summary (no names, no raw files).
- Consent: state the purpose (class project), what's collected, and deletion. Ask the instructor whether approval is needed for collecting data from people.
- Give exact save folder paths per game and store; Game Pass players upload the whole folder.

## Metrics glossary
- **Hit rate@5**: share of test cases where the persona the player actually chose appears in the top 5.
- **NDCG@5**: like hit rate, but rewards ranking the correct persona higher (rank 1 = 1.0, rank 5 ≈ 0.39).
- **Hold out**: data set aside before training and used only for testing; split by source and game stage, not at random.
