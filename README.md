# PersonAI

PersonAI is a web app that recommends Velvet Room fusions for **Persona 3 Reload** (including Episode Aigis) and **Persona 5 Royal**. You drop in a PC save file, it works out every new persona you can fuse and pay for right now, and it ranks them. You can rank by highest level or with a LightGBM model trained on how real players progressed between saves.

This README covers how to:

1. Reproduce the CS 441 results (baselines, LightGBM ranker, tables and charts)
2. Run the web app
3. Run the tests
4. (Optional) Rebuild the game data and the training labels from scratch

Persona 3 Reload and Persona 5 Royal are trademarks of SEGA/Atlus. This project is not affiliated with SEGA or Atlus.

---

## Requirements

| Tool | Version | Used for |
|
| Python | 3.10 or newer (tested on 3.13) | Training and evaluating the models (`ml/`) |
| Node.js | 20.11 or newer (tested on 22) | Web app, tests, data and label scripts |
| npm | Comes with Node | Installing front-end dependencies |
---

## 1. Reproduce the results

Everything needed is already in the repo: the cleaned game data (`data/games/`) and the labeled save pairs (`ml/training_labels.jsonl`).

### Clone and set up Python

```bash
git clone https://github.com/Yo-Angelo/PersonAI.git
cd PersonAI

python -m venv .venv
# macOS / Linux
source .venv/bin/activate
# Windows (PowerShell)
.venv\Scripts\Activate.ps1

pip install -r ml/requirements.txt
```

`ml/requirements.txt` installs numpy, scikit-learn, lightgbm and matplotlib.

### Run the sanity checks (optional, a few seconds)

Run these from the repo root:

```bash
python ml/evaluate.py     # prints "Metric checks passed"
python ml/baselines.py    # prints "kNN check passed"
```

### Train and evaluate everything

```bash
python ml/train_ranker.py
```

This command:
1. Loads the labeled save pairs and splits them into train and test. The split is fixed in the data: by player for P5R, by game stage for P3R.
2. Picks LightGBM hyperparameters with leave-one-pair-out cross-validation on the **training pairs only**. The grid has 24 settings: `num_leaves` {4, 7} × `min_child_samples` {10, 20} × `n_estimators` {25, 50, 100} × `learning_rate` {0.05, 0.1}.
3. Retrains each game's model on all its training pairs with the best setting.
4. Scores Random (averaged over 1,000 seeds), Highest level, kNN (k = 3) and LightGBM LambdaRank **once** on the held-out test pairs.
5. Prints a results table per game and saves bar charts to `ml/results_p5r.png` and `ml/results_p3r.png`.
6. Exports the trained trees to `frontend/src/data/models/{p3r,p5r}.json` for the web app, and writes `frontend/test-ranker-expected.json` for the cross-language test.

### Expected output

LightGBM runs in deterministic mode with a fixed seed, so you should get exactly these numbers:

```
Cross-validation on training pairs only
  P5R (n=11 train pairs): best CV Hit Rate@5 = 90.9%, NDCG@5 = 0.680 | params = {'num_leaves': 4, 'min_child_samples': 10, 'n_estimators': 100, 'learning_rate': 0.05}
  P3R (n=6 train pairs): best CV Hit Rate@5 = 50.0%, NDCG@5 = 0.234 | params = {'num_leaves': 7, 'min_child_samples': 20, 'n_estimators': 100, 'learning_rate': 0.05}

P5R
Model                Pairs   Hit Rate@5   NDCG@5
Random (1000 seed)       9        45.0%    0.135
Highest level            9        55.6%    0.246
kNN (k=3)                9        77.8%    0.321
LightGBM LambdaRank      9        55.6%    0.188

P3R
Model                Pairs   Hit Rate@5   NDCG@5
Random (1000 seed)       2        17.8%    0.056
Highest level            2         0.0%    0.000
kNN (k=3)                2         0.0%    0.000
LightGBM LambdaRank      2        50.0%    0.076
```

**Metrics.** Hit Rate@5 is the share of test pairs where at least one persona the player actually fused next is in the top 5. NDCG@5 also rewards ranking it higher. Every method ranks the same candidate pool, and pairs with no correct answer in the pool are skipped for all methods.

---

## 2. Run the web app

```bash
cd frontend
npm ci          # first time only; installs the exact versions in package-lock.json
npm run dev
```

Open the address Vite prints (usually http://localhost:5173), then drop in a save file:

| Game | Store | Typical save location (Windows) |
| --- | --- | --- |
| Persona 3 Reload | Steam | `%APPDATA%\SEGA\P3R\Steam\<steam id>\SaveData0XX.sav` |
| Persona 5 Royal | Steam | `%APPDATA%\SEGA\P5R\Steam\<steam id>\savedata\DATA0XX\DATA.DAT` |

Drag the file onto the drop zone or click **Browse Files**. P5R Game Pass saves also work. For P3R, use a Steam save or an already-decrypted GVAS file. Saves are parsed entirely in your browser and never uploaded.

The save locations above are the common defaults. If yours isn't there, look in your game's cloud-save or Steam userdata folder.

Under **Rank by**, choose **Highest level** (the default) or **Trained model (experimental)**. The trained model uses the JSON files exported in step 1, so retraining changes what the app shows after a page reload.

To build a static production bundle:

```bash
npm run build      # output in frontend/dist/
npm run preview    # serve the built bundle locally
```

---

## 3. Run the tests

From `frontend/`, with dependencies installed:

```bash
node test-recommend.mjs   # fusion rules on toy games and on every labeled save → "Recommender OK"
node test-ranker.mjs      # browser ranker gives Python's top 5 on every test pair → "Ranker matches Python (12 test pairs)"
```

`npm test` runs both of these plus `test-parsers.mjs`. The parser test reads real save files from the gitignored `Save Files/` folder, so **`npm test` fails with `ENOENT` on a fresh clone**. That is expected. Run the two commands above instead, or see section 4.

Vite sometimes prints a long `Failed to scan for dependencies ... The server is being restarted or closed` error after a test finishes. It comes from the dev server shutting down and does not affect the result. The test passed if its success line printed and the exit code is 0.

---

## 4. Rebuild data and labels from scratch (optional)

You don't need this to reproduce the results. It's only for regenerating the committed inputs.

### Game data

```bash
node scripts/build-data.mjs
```

This rebuilds `data/games/<game>/` (compendium, skills, fusion chart, special recipes, unlocks, inheritance) and `data/canonical/personas.json` from the untouched upstream files in `data/raw/`. Those come from [aqiu384/megaten-fusion-tool](https://github.com/aqiu384/megaten-fusion-tool) (Unlicense), commit `0b207612`. Running it on a clean checkout should leave `git status` unchanged. See `data/README.md` for what each file contains.

### Training labels

`ml/training_labels.jsonl` was generated from real save files that are **not** in the repo. To regenerate it you need a local `Save Files/` folder at the repo root:

```
Save Files/
├── metadata.csv
├── P3 reload saves/   ← P3R .sav files (paths in metadata.csv are relative to this folder)
└── P5R Saves/         ← P5R DATA.DAT files (paths relative to this folder)
```

`metadata.csv` needs one row per save with these columns:

| Column | Meaning |
| --- | --- |
| `save_id` | Any unique name for the save |
| `game` | `p3r` or `p5r` |
| `split` | `train` or `test`. Rows with any other value are ignored. |
| `source_collection` | Which playthrough or collection the save came from. Saves are only paired within the same game, split and collection. |
| `slot` | Save slot number. Consecutive slots become (before, after) pairs. |
| `file` | Path to the save file, relative to that game's folder |

Fields can't contain commas. Then run:

```bash
cd frontend
npm run labels
```

For each pair of consecutive saves, the script records the earlier save's parsed state and the app's candidate pool. The labels are the personas newly registered by the later save, excluding DLC personas, treasure demons, and personas above the player's level. Then retrain with `python ml/train_ranker.py` as in section 1.

---

## Repository layout

```
data/
  raw/            untouched upstream game data 
  games/          cleaned per-game data, generated by scripts/build-data.mjs
  canonical/      one persona ID across games
ml/
  data.py         loads compendiums and labeled save pairs
  evaluate.py     Hit Rate@k, NDCG@k, evaluation loop, result charts
  baselines.py    Random, Highest level, kNN
  train_ranker.py LightGBM LambdaRank: features, CV, test evaluation, model export
  training_labels.jsonl   the labeled save pairs (29 pairs)
frontend/
  src/parsers/    P3R (GVAS, XOR-encrypted Steam saves) and P5R (AES) save parsers
  src/data/       rule engine (recommend.ts), browser tree scorer (ranker.ts), exported models
  generate-labels.mjs     builds ml/training_labels.jsonl from local saves
  test-*.mjs      tests
scripts/
  build-data.mjs  builds data/games from data/raw
docs/report-images/       figures used in the final report
```

## Credits

- Game data: [aqiu384/megaten-fusion-tool](https://github.com/aqiu384/megaten-fusion-tool) (Unlicense)
- Save parsing: [Luckyseer/p3r-save-editor](https://github.com/Luckyseer/p3r-save-editor) (MIT); change-of-heart (j0nnyDiGITAL) and fiber-saveutil as P5R format references
- [LightGBM](https://github.com/microsoft/LightGBM), scikit-learn, NumPy, Matplotlib, React, Vite
