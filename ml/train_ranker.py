import json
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
FRONTEND = ROOT / "frontend"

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
    indices = np.arange(len(train_pairs))
    splitter = GroupKFold(n_splits=len(train_pairs))

    best_params = PARAM_GRID[0]
    best_cv = {"hit_rate": -1.0, "ndcg": -1.0, "n_pairs": len(train_pairs)}

    for params in PARAM_GRID:
        fold_hits = []
        fold_ndcgs = []
        for train_index, val_index in splitter.split(indices, groups=indices):
            fold_train = [train_pairs[i] for i in train_index]
            fold_val = [train_pairs[i] for i in val_index]

            model = fit_ranker(fold_train, compendium, params)
            metrics = eval_pairs(rank_lightgbm, fold_val, compendium, model = model)
            fold_hits.append(metrics["hit_rate"])
            fold_ndcgs.append(metrics["ndcg"])

        mean_hit = float(np.mean(fold_hits))
        mean_ndcg = float(np.mean(fold_ndcgs))

        #pick config with highest CV NDCG@5
        if (mean_ndcg, mean_hit) > (best_cv["ndcg"], best_cv["hit_rate"]):
            best_params = params
            best_cv = {"hit_rate": mean_hit, "ndcg": mean_ndcg, "n_pairs": len(train_pairs)}
    return best_params, best_cv


#Write the trained trees for the app to score, plus Python's top 5 per test pair for npm test to compare
def export_models(models_by_game: dict[str, lgb.LGBMRanker], data: dict, compendia: dict) -> None:
    expected = []
    for game, model in models_by_game.items():
        dump = model.booster_.dump_model()
        trees = [tree["tree_structure"] for tree in dump["tree_info"]]
        out = FRONTEND / "src" / "data" / "models" / f"{game}.json"
        out.parent.mkdir(exist_ok=True)
        out.write_text(json.dumps({"features": FEATURE_NAMES, "trees": trees}) + "\n", encoding="utf-8")

        for pair in data[game]["test"]:
            state = pair["playerState"]
            ranked = rank_lightgbm(state, candidate_pool(state, compendia[game]), compendia[game], model)
            expected.append({"game": game, "slot_pair": pair["slot_pair"], "top5": ranked[:5]})
    (FRONTEND / "test-ranker-expected.json").write_text(json.dumps(expected, indent=1) + "\n", encoding="utf-8")


#Tune on training pairs via CV, eval all models with test, print tables and save charts
def main() -> None:
    compendia = load_compendia()
    data = load_labels()

    #LightGBM hyperparameters select w/ training pairs only
    print("Cross-validation on training pairs only")
    models_by_game = {}
    for game in GAMES:
        comp = compendia[game]
        train_pairs = data[game]["train"]
        best_params, best_cv = select_best_params_cv(train_pairs, comp)
        print(
            f"  {game.upper()} (n={best_cv['n_pairs']} train pairs): "
            f"best CV Hit Rate@5 = {best_cv['hit_rate']*100:.1f}%, "
            f"NDCG@5 = {best_cv['ndcg']:.3f} | params = {best_params}"
        )
        #Fit model on all training apirs using CV settings
        models_by_game[game] = fit_ranker(train_pairs, comp, best_params)

    #Eval all baselines and LightGBM ONCE on the test set held out
    baseline_rows = evaluate_all_baselines(data, compendia, split="test", n_seeds = 1000)
    all_rows = []
    for game in GAMES:
        #Add three baselines first in games then lightGBM
        all_rows.extend(row for row in baseline_rows if row[0] == game)
        lgb_metrics = eval_pairs(
            rank_lightgbm,
            data[game]["test"],
            compendia[game],
            model=models_by_game[game],
        )
        all_rows.append((game, "LightGBM LambdaRank", lgb_metrics))

    #Save a bar chart PNG for presentation!
    saved = print_results(all_rows)
    print("\nSave slide charts:")
    for path in saved:
        print(f"  {path.relative_to(ROOT)}")

    export_models(models_by_game, data, compendia)
    print("Exported the models to frontend/src/data/models")

if __name__ == "__main__":
    main()
    





