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
