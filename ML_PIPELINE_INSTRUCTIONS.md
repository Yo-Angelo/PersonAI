# ML Pipeline Instructions - PersonAI Fusion Recommender

**Last Updated**: 2026-12-11  
**Status**: Parsers Complete ✅ | Labels done ✅ | Needs more playthroughs  
**Scope**: 165 saves parse (86 P3R incl. Episode Aigis, 79 P5R), but only 43 are in the split. They give 29 usable save pairs and 278 labels.

---

## Quick Start

Both save parsers are **production-ready**:
- **P5R Parser**: Fully tested with real saves ✅
- **P3R Parser**: Fully tested with real saves, including Episode Aigis ✅

### Next Immediate Steps
1. ~~Create metadata CSV~~ Done: `Save Files/metadata.csv`
2. ~~Validate parsing~~ Done: `npm test` in `frontend/` parses every save
3. ~~Generate labels~~ Done: `npm run labels` in `frontend/`
4. **Write the ML code**: follow `docs/ml-handoff.md`. Results of a first kNN trial are in `docs/ml-pipeline-log.md`
5. **Get more playthroughs**: at least a second one for P3R, and more P5R training ones

---

## Dataset Partitioning

Only three collections are normal playthroughs that progress from save to save. The rest are duplicates, finished or maxed files, epilogue saves (no stock) or one-off slots, where no useful change happens between saves. They are marked `exclude` in `metadata.csv`.

| Split | Collection | Slots | Usable pairs | Labels |
|---|---|---|---|---|
| P5R train | `savedata` | 2-15 | 11 | 149 |
| P5R test | `p5r_save_file_collection` | 2-16 | 10 | 81 |
| P3R train | `persona_3_reload_steam_save_file_collection_7a833` | 2-8 | 6 | 30 |
| P3R test | `persona_3_reload_steam_save_file_collection_7a833` | 9-15 | 2 | 18 |

- **P5R** is held out by source: train on one playthrough, test on the other.
- **P3R** has only one normal playthrough, so it is held out by stage: earlier saves train, later saves test. Both come from the same player, so every train label is already registered in the test saves and **the kNN always scores 0**. A usable P3R score needs a second playthrough.
- Never pair saves across the split (P3R slots 8 and 9).
- **This is very little data.** With 10 P5R and 2 P3R test pairs, one pair moves P5R hit rate@5 by 10 points. Community builds and more donated playthroughs matter more than tuning the model.

---

## Metadata CSV

`Save Files/metadata.csv` is gitignored, like the saves. The earlier hand-made version is next to it as `metadata.backup-2026-12-11.csv`.

- `source_collection`: Folder name
- `save_id`: Unique ID (e.g., `p3r_steam_002`)
- `game`: `p3r`, `p3r-aigis` or `p5r`
- `game_stage`: `early` (before June), `mid` (June to September), `late` (October on), `completion` (epilogue, and all Episode Aigis saves), `ng_plus`
- `notes`: Carried over from the hand-made version; where they disagree with `date`, trust `date`
- `split`: `train`, `test` or `exclude`
- `parser_status`: `ok` or `failed`
- `exclude_reason`: Why the save is not in the split
- `slot`, `date` (MM-DD), `level`, `compendium_size`: Read from the save
- `file`: Path inside the game's folder

---

## Validation Checklist

Before starting label generation:

- [x] Metadata CSV complete (source, game, stage, split)
- [x] All train and test saves parse successfully
- [x] Parse failures recorded in metadata CSV (`parser_status` column)
- [x] Generated label counts match the table above

---

## Label Generation

For each `train` or `test` playthrough, pair each save with the next slot:

```
Save N → Save N+1 = one training example
  Input (playerState of save N):
    - game, level, date, money
    - compendium (registered persona IDs)
    - ownedPersonas (carried personas with skills)
    - linkRanks
  Output (recommendedPersonas):
    - Every persona registered in N+1 but not in N, after the filters below
```

**Filters** (drop a new persona if any applies):
- `dlc` is true in `compendium.json` (summoned, not fused)
- `fusion` is `treasure` in `compendium.json` (can't be a fusion result)
- Its base level is above the player's level in save N+1. Exception: P5R with Strength rank 10, which allows it.

**Consecutive Save Rules**:
- Only pair saves from the same collection and the same split
- Skip pairs with no new persona left after the filters
- Skill inheritance is ignored (only the persona ID matters for the target)

**Known limit**: a registered persona may have been captured in battle instead of fused. The save doesn't record which.

**Output format** (one JSON object per line in `ml/training_labels.jsonl`; shown expanded):
```json
{
  "source": "savedata",
  "slot_pair": [2, 3],
  "split": "train",
  "playerState": {
    "game": "p5r",
    "level": 22,
    "date": {"year": 2016, "month": 6, "day": 8},
    "compendium": ["arsene", "jack-frost"],
    "ownedPersonas": [
      {"id": "arsene", "level": 15, "skills": ["eiha", "cleave"]}
    ],
    "money": 45000,
    "linkRanks": {"Fool": 4, "Magician": 3},
    "fusable": ["onmoraki", "agathion"]
  },
  "recommendedPersonas": ["onmoraki"]
}
```

The values above are only an illustration. IDs are the slugs the parsers return (`arsene`, not `Arsene`). `compendium` is a `Set` in TypeScript, so convert it to an array before writing JSON. `fusable` is the candidate pool: every new persona the app's fusion rules allow in save N, cheapest first.

---

## Baseline Model: kNN

Simple ranking by similar player states, trained and evaluated per game. Build steps are in `docs/ml-handoff.md`:

```python
from collections import Counter
from datetime import date

import numpy as np

def days_since_april_1(d):
    """In-game day count. Use this, not the month: January comes after December."""
    # The game year runs April to March. P3R saves carry a placeholder year, so ignore it.
    year = 2017 if d["month"] < 4 else 2016
    return (date(year, d["month"], d["day"]) - date(2016, 4, 1)).days

def features(state):
    return np.array([
        state["level"],
        days_since_april_1(state["date"]),
        np.log1p(state["money"]),
        len(state["compendium"]),
    ], dtype=float)

def knn_recommend(player_state, training_examples, k=3, n=5):
    X = np.array([features(e["playerState"]) for e in training_examples])
    mean, std = X.mean(axis=0), X.std(axis=0)
    std[std == 0] = 1
    # Standardize, or money and days would outweigh level
    distances = np.linalg.norm((X - features(player_state)) / std, axis=1)
    votes = Counter(
        persona
        for i in np.argsort(distances)[:k]
        for persona in training_examples[i]["recommendedPersonas"]
        if persona not in player_state["compendium"]
    )
    return [persona for persona, _ in votes.most_common(n)]
```

**Evaluation** (each test pair is one query with several correct answers):
- **Hit Rate@5**: % of test pairs where at least one correct persona is in the top 5
- **NDCG@5**: Normalized Discounted Cumulative Gain (ranked metric)

**Target**: ≥55% hit rate@5 (baseline for ML improvement)

---

## Parser Reference

### P5R Parser
**File**: `frontend/src/parsers/p5r.ts`

```typescript
parseP5RSave(file: File): Promise<PlayerState>
```

- Decryption: AES-256-CBC, key = `3lOZS0kYSoOOtkC4c7IDfvNXnxIprUPTlUGVC3yBJF0=` (base64)
- Decompression: zlib (DecompressionStream API)
- Data offset: calculated from the header size, rounded up to 16 bytes
- CRC validation: ✓ Included

### P3R Parser
**File**: `frontend/src/parsers/p3r.ts`

```typescript
parseP3RSave(file: File): Promise<PlayerState>
```

- Decryption: XOR + bit-swap, key = `ae5zeitaix1joowooNgie3fahP5Ohph`
- Index shift: some saves shift every SaveDataArea index by +4. SaveGameVersion reads 2 either way, so `detectShift` in `p3r.ts` picks the layout whose compendium records line up (record ID equals its slot)
- SaveDataArea extraction: GVAS property scanning (`frontend/src/parsers/gvas-luckyseer.ts`)
- CRC validation: none (P3R saves have no checksum)
- **Status**: Verified on real saves (`npm test` in `frontend/`)

### Known P3R Data Offsets
For reference only: call `parseP3RSave` / `parseP5RSave` instead of reading raw indices.

*Note: These are array indices in SaveDataArea, not byte offsets. Some saves shift all of them by +4; detect this from the compendium records, not from SaveGameVersion (it reads 2 in both layouts). In our saves, Episode Aigis is shifted and the main game is not.*

```
Index             | Type   | Notes
7257              | u32    | Money (yen)
7261              | struct | Compendium: 464 records x 12 words, slot = persona ID
13070             | u32    | Player HP (main game)
13071             | u32    | Player SP (main game)
13086             | struct | Persona stock: 12 records x 12 words
18718             | struct | Persona stock in Episode Aigis
5300-5342, step 2 | u32    | 22 social link ranks (low byte), Fool through Aeon; main game only
```

Player level, month and day come from the save header by name (`PlayerLevel`, `Month`, `Day`), not by index. They are not shifted, and they work for Episode Aigis too.

---

## Common Issues & Fixes

### "Save header has no player level or date"
- **Cause**: Not a save slot (e.g. `SaveData.sav` and `BookletSaveData.sav` hold settings), or a damaged file
- **Fix**: Use the numbered slot files (`SaveDataNNN.sav`)

### "Could not find the compendium in this save"
- **Cause**: The compendium records line up at neither shift 0 nor +4, so a game update may have moved the indices
- **Fix**: Find the new shift and add it to `detectShift` in `p3r.ts`

### P5R: "Not a game save slot"
- **Cause**: `SYSTEM.DAT` holds settings only
- **Fix**: Use `DATAnn/DATA.DAT`

### P5R: "PS4-converted save"
- **Fix**: Load and re-save it in the PC game, or leave it out

---

## Files to Update

After validation & label generation:

| File | Purpose |
|------|---------|
| `Save Files/metadata.csv` | Master registry of all saves |
| `ml/training_labels.jsonl` | Consecutive-pair labels (1 per line) |
| `docs/ml-pipeline-log.md` | Session log (parser failures, decisions) |

---

## Next Phase: LightGBM Ranker

After kNN baseline established:

1. **Feature engineering**: Extract hand-crafted features from playerState
   - Level, money, compendium coverage (%), social link distribution
   - Persona rarity, arcana balance, element coverage
   
2. **Training**:
   - LightGBM LambdaRank (learning-to-rank)
   - Multi-label skill classifier (secondary)
   
3. **Evaluation**:
   - Cross-validate on test set
   - Compare to Reddit community choices (Phase 2)

---

## References

- **Data Source**: `aqiu384/megaten-fusion-tool` (P3R/P5R definitions)
- **P3R Offsets**: Luckyseer's `p3r-save-editor` (MIT) - verified on our saves
- **P5R Offsets**: Luckyseer's `p3r-save-editor` `p5r/` (MIT) and `j0nnyDiGITAL/change-of-heart` (MIT) - verified on our saves
- **CLAUDE.md**: Project constraints & architecture decisions
- **Plan File**: `docs/plan.md` (save partitioning strategy)

---

## Questions?

If you get stuck:
1. Check metadata CSV for parse errors
2. Verify save files aren't corrupted (try re-downloading)
3. Check the `code` and `message` in the `ParseError` the parser returns
4. Test on fresh saves before bulk-processing

Good luck! 🎮
