"""Validate one or more local CineBench exports and flag disagreements for review."""

import argparse
import json
from collections import defaultdict
from itertools import combinations
from pathlib import Path
from jsonschema import Draft202012Validator
from build import build, read

DIMS = ["VQ", "MQ", "TA", "Overall"]


def gather(files):
    schema = read("preference.schema")
    Draft202012Validator.check_schema(schema)
    validate = Draft202012Validator(
        schema, format_checker=Draft202012Validator.FORMAT_CHECKER
    )
    pairs = {p["id"]: p for p in build()["pairs"]}
    unique, groups = {}, defaultdict(list)
    for file in files:
        for i, line in enumerate(file.read_text(encoding="utf-8-sig").splitlines(), 1):
            if not line.strip():
                continue
            row = json.loads(line)
            validate.validate(row)
            p = pairs[row["id"]]
            location = f"{file}:{i}"
            if row["prompt"] != p["prompt"]:
                raise ValueError(f"{location}: prompt mismatch")
            for s, v in p["videos"].items():
                if (v["path"], v["model"]) != (row["path_" + s], row[s + "_model"]):
                    raise ValueError(f"{location}: source mismatch")
            if (
                row["seconds"] is not None
                and row["seconds"]
                > max(v["frames"] / v["fps"] for v in p["videos"].values()) + 0.1
            ):
                raise ValueError(f"{location}: invalid time")
            key = (row["id"], row["reviewer"])
            if key in unique:
                if unique[key] != row:
                    raise ValueError(f"{location}: conflicting reviewer and pair {key}")
                continue
            unique[key] = row
            if row["mode"] == "blind":
                groups[row["id"]].append(row)
    return groups, len(unique) - sum(map(len, groups.values()))


def nominal_alpha(groups, dim, candidates):
    """Coincidence-weighted nominal Krippendorff alpha, excluding singleton units."""
    count = [0, 0, 0]
    observed = 0
    for key, rows in groups.items():
        f = [0, 0, 0]
        for r in rows:
            s = r[dim]
            if s is not None:
                f[
                    1
                    if s == "same"
                    else (2 if r[s + "_model"] == candidates[key] else 0)
                ] += 1
        n = sum(f)
        if n < 2:
            continue
        for i, x in enumerate(f):
            count[i] += x
            observed += x * (x - 1) / (n - 1)
    n = sum(count)
    expected = sum(x * (x - 1) for x in count)
    denom = n * (n - 1) - expected
    return ((n - 1) * observed - expected) / denom if denom else None


def summarize(groups):
    candidates = {p["id"]: p["candidate"] for p in build()["pairs"]}
    summary = {}
    for dim in DIMS:
        total = hits = overlap = 0
        review = []
        for key, rows in sorted(groups.items()):
            votes = [r[dim] for r in rows if r[dim] is not None]
            if len(votes) < 2:
                continue
            overlap += 1
            if len(set(votes)) > 1:
                review.append(key)
            for left, right in combinations(votes, 2):
                hits += int(left == right)
                total += 1
        summary[dim] = dict(
            overlap=overlap,
            comparisons=total,
            agree=hits,
            agreement=hits / total if total else None,
            alpha=nominal_alpha(groups, dim, candidates),
            review=review,
        )
    return summary


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "files", type=Path, nargs="+", help="one or more .jsonl exports"
    )
    args = parser.parse_args()
    groups, excluded = gather(args.files)
    print(
        json.dumps(
            dict(covered=len(groups), previewed=excluded, dimensions=summarize(groups)),
            ensure_ascii=False,
            indent=2,
        )
    )
