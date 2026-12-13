# ML pipeline log

## 2026-12-11: labels and kNN trial

Labels: `npm run labels` in `frontend/`. The kNN was a trial run of the example in `ML_PIPELINE_INSTRUCTIONS.md`; its script is not in the repo. To rebuild it, follow `docs/ml-handoff.md`.

The label counts match `ML_PIPELINE_INSTRUCTIONS.md` (P5R 11/10 pairs, P3R 6/2).

| Game | Model | Hit rate@5 | NDCG@5 |
|---|---|---|---|
| P5R | kNN (k=3) | 50% (5 of 10) | 0.171 |
| P5R | Five highest-level personas the player can fuse and hasn't registered | 40% | 0.094 |
| P5R | Five random personas from the same pool (expected) | 34% | - |
| P3R | kNN (k=3) | 0% (0 of 2) | 0 |

The two comparison rows came from a one-off check.

Findings:

- **P3R's 0% comes from the split, not the model.** A persona is labelled once per playthrough, when first registered. Train and test are stages of the same playthrough, so every train label is already registered by the test saves and gets filtered out. No recommender limited to train labels can score here. P3R needs a second playthrough.
- **kNN votes never overlap in P5R.** There is one training playthrough, so each persona appears in one pair only. The model returns the nearest pair's labels in save order, and k = 1, 3, 5 and 11 all give 50%. Voting needs several training playthroughs.
- **50% is not clearly better than guessing.** One pair is worth 10 points, and random picks are expected to reach 34%.
- **13 of the 50 P5R picks are above the player's current level.** The baseline has no rule-engine filter yet.


## 2026-12-12: baselines and LightGBM ranker

Command: `python ml/train_ranker.py`. Every model ranks the same candidate pool. Settings were chosen by leave-one-pair-out cross-validation on the train pairs.

| Game | Model | Test pairs | Hit rate@5 | NDCG@5 |
|---|---|---|---|---|
| P5R | Random (1,000 seeds) | 10 | 32.4% | 0.095 |
| P5R | Highest level | 10 | 50.0% | 0.117 |
| P5R | kNN (k=3) | 10 | 50.0% | 0.199 |
| P5R | LightGBM | 10 | 40.0% | 0.093 |
| P3R | Random (1,000 seeds) | 2 | 19.7% | 0.051 |
| P3R | Highest level | 2 | 0.0% | 0.000 |
| P3R | kNN (k=3) | 2 | 0.0% | 0.000 |
| P3R | LightGBM | 2 | 50.0% | 0.193 |

Findings:

- **LightGBM does not beat the baselines on P5R.** It scores below highest level and kNN on both metrics.
- **The P3R win is one hit out of two pairs, so it is not evidence.** In cross-validation on the P3R train pairs it scored 33.3%, below highest level (66.7%) and random (49.4%) on those same pairs.
- **Cross-validation scores can't be compared with test scores.** P5R LightGBM got 90.9% in cross-validation, but the train pools are small (12 to 65 personas, against 27 to 137 in test): random picks are expected to reach 77.6% there, and highest level also gets 90.9%.
- **The pool drops labels above the player's level.** Kept: P5R 114 of 149 train and 78 of 81 test, P3R 22 of 30 train and 7 of 18 test. Every pair keeps at least one.

## 2026-12-12: rerun with the app's fusion rules

Commands: `npm run labels` in `frontend/`, then `python ml/train_ranker.py`.

The candidate pool now holds only personas the player could fuse and pay for (`playerState.fusable`). The earlier pool checked level, DLC and treasure demons only. The rules were changed to match the game, after the results above had been seen. Labels and split are unchanged. Yen costs are estimates.

| Game | Model | Test pairs | Hit rate@5 | NDCG@5 |
|---|---|---|---|---|
| P5R | Random (1,000 seeds) | 9 | 45.0% | 0.135 |
| P5R | Highest level | 9 | 55.6% | 0.246 |
| P5R | kNN (k=3) | 9 | 77.8% | 0.321 |
| P5R | LightGBM | 9 | 55.6% | 0.188 |
| P3R | Random (1,000 seeds) | 2 | 17.8% | 0.056 |
| P3R | Highest level | 2 | 0.0% | 0.000 |
| P3R | kNN (k=3) | 2 | 0.0% | 0.000 |
| P3R | LightGBM | 2 | 50.0% | 0.076 |

Findings:

- **Don't compare these scores with the earlier table.** The pools are smaller and one P5R pair is gone, so guessing got easier: random went from 32.4% to 45.0%.
- **kNN is the best P5R model, with 7 of 9 hits.** Random guessing would expect about 4. With 9 pairs from one playthrough this is a promising sign, not proof.
- **LightGBM still does not beat the baselines on P5R.** It ties highest level on hit rate and is lower on NDCG.
- **P3R still says nothing:** LightGBM's score is one hit out of two pairs.
- **Dropped pair:** P5R test slots 15-16. Its only label, Mother Harlot, was not fusable in the first save.
- **Labels kept:** P5R 98 of 149 train and 61 of 81 test, P3R 13 of 30 train and 5 of 18 test.
