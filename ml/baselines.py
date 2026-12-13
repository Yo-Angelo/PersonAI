from collections import Counter
from datetime import date
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.data import GAMES, load_compendia, load_labels
from ml.evaluate import eval_pairs

def days_since_april_1(d: dict) -> int: #Persona games start in April and end March next year typically
    year = 2017 if d["month"] < 4 else 2016 #For Persona 5 and placeholder for P3R
    return (date(year, d["month"], d["day"]) - date(2016,4,1)).days

#Return numeric state features used by kNN 
def state_features(state: dict) -> np.ndarray:
    return np.array(
        [
            state["level"], # Current Protag level
            days_since_april_1(state["date"]), # Days since April 1st
            np.log1p(state["money"]), # Log-scaled yen so large money doesnt dominate
            len(state["compendium"]), # Number personas registered
        ],
        dtype=float,
    )

#Rank candidate personas by base level, highest first
def rank_highest_level(player_state: dict, pool: list[str], compendium: dict[str, dict]) -> list[str]:
    return sorted(pool, key=lambda pid: compendium[pid]["level"], reverse=True)

#Rank personas by voting across k most similar training save states.
def rank_knn(
        player_state: dict,
        pool: list[str] | None,
        compendium: dict[str, dict],
        training_examples: list[dict],
        n_neighbors: int = 3,
)   ->  list[str]:
    #Training feature matrix and standardize each column to unit variance
    X_train = np.array([state_features(e["playerState"]) for e in training_examples])
    std = X_train.std(axis=0)
    std[std==0] = 1.0

    #Euclidean distance from current player state to every training pair
    distances = np.linalg.norm((X_train - state_features(player_state)) / std, axis=1)

    #Pick indices of the k closest training save pairs
    nearest = np.argsort(distances)[:n_neighbors]
    registered = set(player_state["compendium"])
    pool_set = set(pool) if pool is not None else None

    #count votes from k nearest neighbors' recommended personas
    votes = Counter()
    for i in nearest:
        for persona in training_examples[i]["recommendedPersonas"]:
            if pool_set is None:
                if persona not in registered:
                    votes[persona] += 1
            elif persona in pool_set:
                votes[persona] += 1
    return [persona for persona, _ in votes.most_common()]


#Rank randomly shuffled copy of candidate pool (floor)
def rank_random(
        player_state: dict,
        pool: list[str],
        compendium: dict[str, dict],
        rng: np.random.Generator,
)   ->  list[str]:
    shuffled = list(pool)
    rng.shuffle(shuffled)
    return shuffled

def evaluate_random_baseline(
        pairs:list[dict], compendium: dict[str, dict], n_seeds: int = 1000, k: int = 5
)   ->  dict[str, float | int]:

    total_hit = 0.0
    total_ndcg = 0.0

    for seed in range(n_seeds):
        rng = np.random.default_rng(seed)
        metrics = eval_pairs(rank_random, pairs, compendium, k=k, use_pool = True, rng=rng)
        total_hit += metrics["hit_rate"]
        total_ndcg += metrics["ndcg"]
    return {
        "hit_rate": total_hit / n_seeds,
        "ndcg": total_ndcg / n_seeds,
        "n_pairs": metrics["n_pairs"],
        "k": k,
    }


def evaluate_all_baselines(
        data: dict, compendia: dict, split: str = "test", n_seeds: int = 1000
) ->    list[tuple[str, str, dict]]:
    rows = []
    for game in GAMES:
        comp = compendia[game]
        train_pairs = data[game]["train"]
        split_pairs = data[game][split]

        #Random baseline
        rows.append((game, "Random (1000 seed)", evaluate_random_baseline(split_pairs, comp, n_seeds)))
        #Highest level baseline
        rows.append((game, "Highest level", eval_pairs(rank_highest_level, split_pairs, comp)))
        #kNN (k=3) baseline
        rows.append((game, "kNN (k=3)", eval_pairs(rank_knn, split_pairs, comp, training_examples=train_pairs, n_neighbors=3)))

    return rows


#Self-check against docs/ml-handoff.md step 5: python ml/baselines.py
if __name__ == "__main__":
    data = load_labels()
    raw = eval_pairs(
        rank_knn, data["p5r"]["test"], load_compendia()["p5r"],
        use_pool=False, training_examples=data["p5r"]["train"],
    )
    assert raw["hit_rate"] == 0.5 and round(raw["ndcg"], 3) == 0.171, raw
    print("kNN check passed")
