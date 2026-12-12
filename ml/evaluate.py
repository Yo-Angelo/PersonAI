#Evaluation metrics

import math
import sys
from pathlib import Path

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
