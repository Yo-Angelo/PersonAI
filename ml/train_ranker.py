import sys
from pathlib import Path
import lightgbm as lgb #Gradient-Boosted tree ranker
import numpy as np
from sklearn.model_selection import GroupKFold

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


from ml.baselines import days_since_april_1, evaluate_all_baselines 
from ml.data import GAMES, load_compendia, load_labels
from ml.evaluate import eval_pairs, print_results

SEED = 42

FEATURE_NAMES = [
    "level_gap", # Player lvl minus persona base level
    "persona_level", # Persona base level
    "link_rank", # Confidant rank for persona's arcana
    "arcana_registered", # Num of personas registered in a arcana
    "is_special" #1.0 if special, else 0.0
    "days_since_apr1",
    "compendium_share", # Fraction of compendium already registered
]

#Hyperparamter grid centered on spec's starting point
PARAM_GRID = [
    {"num_leaves": leaves, "min_child_samples": min_child, "n_estimators": trees, "learning_rate": lr}
    for leaves in (4,7)
    for min_child in (10,20)
    for trees in (25,50,100)
    for lr in (0.05, 0.1)
]

def candidate_features(player_state: dict, pool: list[str], compendium: dict[str, dict]) -> np.ndarray:
    player_level = player_state["level"]
    days = days_since_april_1(player_state["date"])
    link_ranks = player_state.get("linkRanks", {})
    registered = player_state["compendium"]
    compendium_share = len(registered) / len(compendium)

    arcana_counts: dict[str, int] = {}
    for pid in registered:
        if pid in compendium:
            arc = compendium[pid]["arcana"]
            arcana_counts[arc] = arcana_counts.get(arc, 0) + 1


    rows = []
    for pid in pool:
        persona = compendium[pid]
        arcana = persona["arcana"]
        link_rank = float(link_ranks[arcana]) if arcana in link_ranks else np.nan
        rows.append(
            [
                float(player_level - persona["level"]),
                float(persona["level"]),
                link_rank,
                float(arcana_counts.get(arcana,0)),
                1.0 if persona.get("fusion") == "special" else 0.0,
                float(days),
                float(compendium_share),
            ]
        )
    return np.array(rows, dtype=float)