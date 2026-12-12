# ML handoff: build the persona ranker

For whoever writes the code in `ml/`, person or AI. Nothing is written there yet. To use an AI coding tool, open it in this repo and paste the prompt below. The rest of this file is the spec the prompt refers to.

## Prompt to paste

```text
Build the machine learning part of PersonAI, a web app that recommends which
persona to fuse next in Persona 3 Reload and Persona 5 Royal. It is also my
project for CS 441, a university machine learning course. I have to explain the
code and defend the results, so clear code and honest numbers matter more to me
than a high score.

Given a player's state (level, date, money, registered personas, social link
ranks), the program should rank the personas they should fuse next. I want to
know whether a trained model does this better than simple rules of thumb.

Before writing code, read these files:
- CLAUDE.md: project rules
- docs/ml-handoff.md: the spec. Follow its steps and checks.
- ML_PIPELINE_INSTRUCTIONS.md: label format, label rules and the kNN example
- docs/ml-pipeline-log.md: earlier results and their problems
- data/README.md: the game data files

Your task is steps 1 to 5 and step 7 of the spec, in order. Run each step's
check and fix any failure before moving on. Step 6 (collecting more saves) is
my job. Leave step 8 (connecting to the app) and skill prediction for later,
because they depend on work that is not finished.

How I want it built:
- Put all new code in ml/, as the Python files named in the spec. Keep them
  short and readable, and comment only where the reason is not obvious.
- Use only numpy, scikit-learn and lightgbm. Ask me before adding anything else.
- Make every model rank the same candidate pool and go through the same scoring
  function, so the comparison is fair.
- Set random seeds so I get the same numbers when I rerun it.
- Give me one command that prints a table of every model's hit rate@5 and
  NDCG@5 per game, with the number of test pairs next to each score.

Rules for the data:
- There are only 10 test pairs for P5R and 2 for P3R. Choose settings using the
  training pairs only, and run the trained model on the test set once, at the
  end. Tuning against a test set this small would make the result meaningless.
- Do not invent, duplicate or simulate training data.
- Do not change ml/training_labels.jsonl, the train/test split, or anything in
  data/ or Save Files/. If something there looks wrong, tell me.
- If the model does not beat the baselines, report that plainly. It is a valid
  result for my report.

If a check gives a different number from the spec, find out why before going on,
and tell me if the spec is wrong. If something is unclear but minor, pick the
simplest option and tell me what you chose. Ask me first if it would change the
labels, the split or the metrics. Do not commit or push.

When you finish, add the results to docs/ml-pipeline-log.md and send me a short
summary in plain English:
- the results table, and whether the model beat the baselines
- how far the numbers can be trusted with this little data
- which checks passed, and anything you skipped or could not verify
- the command to rerun everything
```

## How to use this file

Work through the steps in order; each ends with a check.

**Goal:** given a player's state, rank the personas they should fuse next. The model must beat simple rules of thumb, not only run.

**Read first:**
- `ML_PIPELINE_INSTRUCTIONS.md`: label format, label rules and a kNN example
- `docs/ml-pipeline-log.md`: the first results and what is wrong with them
- `data/README.md`: what each game data file contains

## What you already have

| Item | Where |
|---|---|
| Label generator | `npm run labels` in `frontend/` |
| Labels: 29 save pairs, 278 labels | `ml/training_labels.jsonl` |
| Persona stats, levels, arcana, skills | `data/games/{p5r,p3r}/compendium.json` |
| Save list with the train/test split | `Save Files/metadata.csv` |

`Save Files/` is gitignored, so ask the project owner for it. You only need it to regenerate labels.

## Know this before you start

1. **There is very little data.** P5R has 11 train and 10 test pairs; P3R has 6 and 2. One P5R test pair is worth 10 points of hit rate.
2. **kNN always scores 0 on P3R.** It can only suggest personas from the train labels, and the test saves have already registered all of them.
3. **kNN voting does nothing on P5R yet.** With one training playthrough, no persona is labelled twice.
4. **A label means "registered before the next save".** It may have been captured instead of fused, and a pair can span weeks of game time.

## Step 1: Set up

Create `ml/requirements.txt` with `numpy`, `scikit-learn` and `lightgbm`. From the project root in PowerShell:

```
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r ml/requirements.txt
```

Use Python 3.13. Skip the `venv` line if `.venv` already exists.

**Check:** `python -c "import numpy, sklearn, lightgbm"` prints no error.

## Step 2: Load the data (`ml/data.py`)

- Read `training_labels.jsonl`, one JSON object per line, and group by `playerState.game` and `split`.
- Read `compendium.json` for each game into a dictionary keyed by `id`.

**Check:** pairs/labels are P5R train 11/149, P5R test 10/81, P3R train 6/30, P3R test 2/18.

## Step 3: Build the candidate pool (`ml/data.py`)

For one player state, the candidates are every persona in that game's `compendium.json` that:

- is not in the player's `compendium`
- has `dlc` false and `fusion` other than `treasure`
- has a base `level` at or below the player's current `level` (P5R with `linkRanks.Strength` at 10 ignores this rule)

Every model ranks this same pool.

**Expect to lose some labels.** The player levels up between saves, so some labelled personas were still too high-level at the first save. Without the Strength exception, the level rule keeps 91 of 149 P5R train labels, 77 of 81 P5R test, 22 of 30 P3R train and 7 of 18 P3R test. Drop the lost labels from the correct answers, for training and scoring alike, and state this in the write-up.

This pool does not check whether the player owns the right ingredients or has unlocked the persona. The rule engine will add that (step 8).

**Check:** your counts are at least those above, and every pair still has at least one correct answer.

## Step 4: Write the metrics (`ml/evaluate.py`)

One function that takes any ranker and returns, per game:

- **Hit rate@5:** share of pairs with at least one correct persona in the top 5
- **NDCG@5:** for each correct persona at position `i` (from 0), add `1 / log2(i + 2)`. Divide by the best possible total, which uses `min(5, number of correct personas)` positions.

Print the number of pairs next to every score.

**Check:** add asserts that a perfect ranking scores 1, and that one correct answer in second place scores about 0.631.

## Step 5: Baselines (`ml/baselines.py`)

| Baseline | How it ranks |
|---|---|
| Random | Shuffle the pool; average over 1,000 seeds |
| Highest level | Base level, highest first |
| kNN | The example in `ML_PIPELINE_INSTRUCTIONS.md`, limited to the pool |

**Check:** first run kNN exactly as in the doc, with all labels and no pool. P5R should give 50% hit rate and 0.171 NDCG. Then apply the pool and recompute all three; those are the numbers to beat. Before the pool rules, highest level scored 40% and random about 34%, so expect similar values.

## Step 6: Get more playthroughs

Steps 7 and 8 can be coded without this, but their scores will not mean much until it is done.

- **Minimum:** a second P3R playthrough and two more P5R ones.
- Each needs several saves from one player, in order, with the compendium growing between them. Maxed or finished files do not help.
- Add them to `Save Files/` and `metadata.csv`, then run `npm run labels`. New `train` and `test` rows must not contain commas in any field.
- Keep a whole playthrough on one side of the split, and never split saves at random.
- With three or more playthroughs in a game, use leave-one-playthrough-out: test on each in turn and average.

**Check:** the label generator prints each new playthrough with at least one pair.

## Step 7: Train the ranker (`ml/train_ranker.py`)

Use LightGBM's `LGBMRanker` with `objective="lambdarank"`, one model per game.

- **Rows:** one per (save pair, candidate).
- **Target:** 1 if the candidate is a correct answer, otherwise 0.
- **Group:** the number of candidates in each save pair, in row order.

Start with these features:

| Feature | Source |
|---|---|
| Player level minus persona level | state, compendium |
| Persona level | compendium |
| Rank of the link for the persona's arcana | `linkRanks[arcana]`; missing if there is none |
| Personas already registered in that arcana | state, compendium |
| Persona is a special fusion | `fusion == "special"` |
| Days since April 1 | the helper in the kNN example |
| Share of the compendium registered | state |

- **Do not use the persona ID as a feature.** The model would memorize the one training playthrough. Describing personas by level and arcana lets it score ones it has never seen, so P3R is no longer stuck at 0.
- **Use only the first save's state.** Anything from the second save leaks the answer.
- Keep the model small: start at `num_leaves=7`, `min_child_samples=20`, `n_estimators=50`.
- Choose settings by cross-validating on train pairs, grouped by save pair. Run the test set once, at the end.

**Check:** compare it with step 5 on the same pairs. If it does not beat "highest level", say so; that is a valid result for the report.

## Step 8: Connect it to the app

Agree on these with the rule engine and front end owners first:

- The rule engine's `isFusable(persona, playerState)` replaces the simple pool from step 3.
- The app is static and has no backend, so Python cannot run in it. Export the trees with `booster_.dump_model()` and score them in TypeScript.

**Check:** Python and TypeScript give the same top 5 for every test pair.

## Later: skill prediction

Predicting which skills to inherit needs labelled builds. These labels record only the persona, so do not start this until community builds are collected (see `docs/plan.md`).

## When you finish a step

Add the date, command, scores and pair counts to `docs/ml-pipeline-log.md`.
