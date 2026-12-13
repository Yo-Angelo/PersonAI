#Evaluation metrics

import math
import sys
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.data import GAMES, candidate_pool, valid_targets


#Return 1 if at least 1 target persona appears in top-k picks, else 0
def hit_rate_at_k(ranked: list[str], targets: list[str], k: int = 5) -> float:
    target_set = set(targets)
    return 1.0 if any (pid in target_set for pid in ranked[:k]) else 0.0

#Compute binary NDCG@k for one save pair's ranked list against target personas
def ndcg_at_k(ranked: list[str], targets: list[str], k: int = 5) -> float:
    target_set = set(targets)
    if not target_set:
        return 0.0
    dcg = 0.0  # Accumulate DCG over the top k positions

    seen: set[str] = set()
    for i, pid in enumerate(ranked[:k]):
        if pid in target_set and pid not in seen:
            dcg += 1.0 / math.log2(i+2)
            seen.add(pid)

    #The Ideal DCG is the best score possible if every top slot up to min(k, num targets) is a hit
    ideal_hits = min(k, len(target_set))
    idcg = sum(1.0 / math.log2(i+2) for i in range(ideal_hits))
    return dcg/idcg #Normalize


def eval_pairs(
        ranker, pairs: list[dict],
        compendium: dict[str, dict],
        k: int = 5,
        use_pool: bool = True,
        **ranker_args, # Extra inputs for the ranker (model, rng, training_examples...)
) ->    dict[str, float | int]:
        
        hits = []
        ndcgs = []

        for pair in pairs:
            state = pair["playerState"]
            if use_pool:
                  #Ranking the same candidate pool. Targets outside it are dropped
                pool = candidate_pool(state, compendium)
                targets = valid_targets(pair, compendium)
                if not targets: # No correct answer in the pool, so no model could score
                    continue
            else:
            #Raw-labels
                pool = None
                targets = pair["recommendedPersonas"]
            #order candidates for player state
            ranked = ranker(state, pool, compendium, **ranker_args)
            #Score the pair and record metrics
            hits.append(hit_rate_at_k(ranked, targets, k = k))
            ndcgs.append(ndcg_at_k(ranked, targets, k = k))
        n_pairs = len(hits)

        return { # Average hit rate acorss all eval save pairs
            "hit_rate": sum(hits) / n_pairs if n_pairs else 0.0,
            "ndcg": sum(ndcgs) / n_pairs if n_pairs else 0.0,
            "n_pairs": n_pairs,
            "k": k,
        }

def eval_by_game(
        rankers_by_game: dict[str,object],
        data: dict[str, dict[str,list[dict]]],
        compendia: dict[str, dict[str, dict]],
        split: str = "test",
        k: int = 5,
        use_pool: bool = True,
) ->    dict[str, dict[str, float | int]]:
    results = {}

    for game in GAMES:
        if game not in rankers_by_game:
            continue
        results[game] = eval_pairs(
            rankers_by_game[game],
            data[game][split],
            compendia[game],
            k=k,
            use_pool=use_pool,
        )
    return results


#Print a comparison table (pair count, Hit Rate@k, NDCG@k) and save one bar chart per game
def print_results(rows: list[tuple[str, str, dict]], output_dir=ROOT / "ml") -> list[Path]:
    import matplotlib.pyplot as plt

    paths = []
    for game in GAMES:
        g_rows = [(model, m) for g, model, m in rows if g == game]
        if not g_rows:
            continue
        k = g_rows[0][1]["k"]
        print(f"\n{game.upper()}\n{'Model':<20}{'Pairs':>6}{f'Hit Rate@{k}':>13}{f'NDCG@{k}':>9}")
        for model, m in g_rows:
            print(f"{model:<20}{m['n_pairs']:>6}{m['hit_rate']:>13.1%}{m['ndcg']:>9.3f}")
        models = [model for model, _ in g_rows]
        x = np.arange(len(models))
        plt.figure(figsize=(6.5,3.8))
        plt.bar(x - 0.18, [m["hit_rate"] for _, m in g_rows], 0.35, label=f"Hit Rate@{k}")
        plt.bar(x + 0.18, [m["ndcg"] for _, m in g_rows], 0.35, label=f"NDCG@{k}")
        plt.title(f"{game.upper()} Test Results (n = {g_rows[0][1]['n_pairs']} pairs)")
        plt.xticks(x, models)
        plt.ylim(0, 1.05)
        plt.legend()
        plt.tight_layout()
        out = Path(output_dir) / f"results_{game}.png"
        plt.savefig(out, dpi=150)
        plt.close()
        paths.append(out)
    return paths


#Self-check: python ml/evaluate.py
if __name__ == "__main__":
    assert hit_rate_at_k(["a", "b"], ["a", "b"]) == 1.0
    assert math.isclose(ndcg_at_k(["a", "b"], ["a", "b"]), 1.0)
    assert math.isclose(ndcg_at_k(["x", "a"], ["a"]), 0.631, abs_tol=0.001)
    print("Metric checks passed")
