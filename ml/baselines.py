from collections import Counter
from datetime import date
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from ml.data import GAMES, load_compendia, load_labels
from ml.evaluate import eval_pairs, print_results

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



