import sys
from pathlib import Path
import lightgbm as lgb #Gradient-Boosted tree ranker
import numpy as np
from sklearn.model_selection import GroupKFold

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


from ml.baselines import days_since_april_1, evaluate_all_baselines
from ml.data import GAMES, candidate_pool, load_compendia, load_labels, valid_targets 
from ml.evaluate import eval_pairs, print_results

SEED = 42

FEATURE_NAMES = [
    "level_gap", # Player lvl minus persona base level
    "persona_level", # Persona base level
    "link_rank", # Confidant rank for persona's arcana
    "arcana_registered", # Num of personas registered in a arcana
    "is_special", #1.0 if special, else 0.0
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



def build_ranking_dataset(
        pairs: list[dict], compendium: dict[str, dict]
)   ->  tuple[np.ndarray, np.ndarray, list[int]]:

    X_parts = []
    y_parts = []
    groups = []

    for pair in pairs:
        pool = candidate_pool(pair["playerState"], compendium)
        targets = set(valid_targets(pair, compendium))
        X_parts.append(candidate_features(pair["playerState"], pool, compendium))

        y_parts.append(np.array([1 if pid in targets else 0 for pid in pool], dtype=int))

        groups.append(len(pool))
    return np.vstack(X_parts), np.concatenate(y_parts), groups


def fit_ranker(pairs: list[dict], compendium: dict[str, dict], params: dict) -> lgb.LGBMRanker:
    X, y, groups = build_ranking_dataset(pairs, compendium)
    model = lgb.LGBMRanker(
        objective = "lambdarank",
        random_state = SEED,
        deterministic = True,
        force_col_wise = True,
        n_jobs = 1,
        verbosity = -1,
        **params,
    )
    model.fit(X,y, group=groups)
    return model

#Score all personas in candidate pool with LightGBM model
def rank_lightgbm(
        player_state: dict,
        pool: list[str],
        compendium: dict[str, dict],
        model: lgb.LGBMRanker,
)   ->  list[str]:
    X = candidate_features(player_state, pool, compendium)
    scores = model.predict(X)
    #Sort indices from highest score to lowest (mergesort for deterministic ties)
    order = np.argsort(-scores, kind="mergesort")
    return [pool[i] for i in order]

def select_best_params_cv(train_pairs: list[dict], compendium: dict[str, dict]) -> tuple[dict, dict]:
    return None



def main() -> None:
    return None





