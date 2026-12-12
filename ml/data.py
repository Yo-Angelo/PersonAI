import json # Read JSON files in data/
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LABELS_PATH = ROOT / "ml" / "training_labels.jsonl" #Path to save-pair dataset
GAMES = ("p5r", "p3r") # Two games training and evaluating models for

#Return a game's compendium as a dict keyed by persona ID
def load_compendium(game: str) -> dict[str, dict]:
    path = ROOT / "data" / "games" / game / "compendium.json" 
    with path.open(encoding="utf-8") as f:
        personas = json.load(f)
    #Re-index list into dictionary. Ex. {"arsene": {...}, "jack-frost": {...}, ...}
    return {p["id"]: p for p in personas}


#Load compendium dictionary for every requested game (up to 2)
def load_compendia(games: tuple[str, ...] = GAMES) -> dict[str,dict[str,dict]]:
    return {game: load_compendium(game) for game in games}


#Read training_labels and group pairs by game, then split
def load_labels(path: Path = LABELS_PATH) -> dict[str, dict[str, list[dict]]]:
    #Make groups for training and test data (split is set in metadata.csv)
    group: dict[str, dict[str,list[dict]]] = {game: {"train": [], "test": []} for game in GAMES}

    with path.open(encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            game = row["playerState"]["game"]
            split = row["split"]
            group[game][split].append(row)
    return group

#Return fusable, unregistered persona IDs for one player state
def candidate_pool(player_state: dict, compendium: dict[str, dict]) -> list[str]:
    registered = set(player_state["compendium"])
    level = player_state["level"]
    #P5R Max Strength Confidant allows fusing personas over your level. Need to check for that.
    ignore_level_cap = (player_state["game"] == "p5r" and player_state.get("linkRanks", {}).get("Strength", 0) >= 10)

    pool = []
    #Check all personas in compendium in file order
    for persona_id, persona in compendium.items():
        #Skip if already registered
        if persona_id in registered: continue
        #Skip DLC personas (Can be summoned, not fused) and treasure demons (can't be fused)
        if persona.get("dlc") or persona.get("fusion") == "treasure": continue
        #Skip personas whose base level exceeds player level (Unless P5R Strength Arcana 10)
        if not ignore_level_cap and persona["level"] > level: continue
        pool.append(persona_id)
    return pool

#Keep only labels that appear in candidate pool for save pair
def valid_targets(example: dict, compendium: dict[str, dict]) -> list[str]:
    pool_set = set(candidate_pool(example["playerState"], compendium))
    return [pid for pid in example["recommendedPersonas"] if pid in pool_set]

