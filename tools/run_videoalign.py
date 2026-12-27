"""Optional. Run in the official VideoReward CUDA environment. No implicit downloads."""

import argparse
import csv
import json
import math
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DIMS = ("VQ", "MQ", "TA", "Overall")


def score_pairs(model, rows, ids):
    for key, row in zip(ids, rows):
        paths = [str(ROOT / row["path_" + s]) for s in "AB"]
        raw = model.reward(paths, [row["prompt"]] * 2, use_norm=True)
        if len(raw) != 2:
            raise ValueError("Expected two videos per pair")
        scores = {s: {k: float(r[k]) for k in DIMS} for s, r in zip("AB", raw)}
        if any(not math.isfinite(z) for r in scores.values() for z in r.values()):
            raise ValueError("Non-finite VideoReward score")
        pred = {}
        for k in DIMS:
            a, b = scores["A"][k], scores["B"][k]
            pred[k] = "A" if a > b else "B" if b > a else "same"
        yield dict(
            id=key, rewards=scores, prediction=pred, reference={k: row[k] for k in DIMS}
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "repo", type=Path, help="Path to the official VideoAlign checkout"
    )
    parser.add_argument(
        "weights", type=Path, help="Directory containing model_config.json"
    )
    parser.add_argument("out", type=Path, help="New .jsonl file")
    args = parser.parse_args()
    repo, weights, out = [x.resolve() for x in (args.repo, args.weights, args.out)]
    if (
        not (weights / "model_config.json").is_file()
        or not (repo / "inference.py").is_file()
    ):
        parser.error("Verify the repository and checkpoint paths")
    with (ROOT / "data/rewardbench.csv").open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    ids = list(json.loads((ROOT / "data/index.json").read_text(encoding="utf-8")))
    if len(rows) != len(ids):
        raise ValueError("Index and data lengths differ")
    sys.path.insert(0, str(repo))
    os.chdir(repo)
    import torch
    from inference import VideoVLMRewardInference

    model = VideoVLMRewardInference(str(weights), device="cuda:0", dtype=torch.bfloat16)
    with out.open("x", encoding="utf-8") as f, torch.no_grad():
        for result in score_pairs(model, rows, ids):
            f.write(json.dumps(result, ensure_ascii=False, allow_nan=False) + "\n")
            f.flush()
