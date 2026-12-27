"""Build a local-file friendly snapshot from the public-format CSV and JSON files."""

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"


def read(name):
    return json.loads((DATA / (name + ".json")).read_text(encoding="utf-8"))


def build():
    notes = read("observations")
    index, metrics, rubric = read("index"), read("metrics"), read("rubric")
    scenes = {s["source"]: s for s in read("scenes")}
    assert len(scenes) == 12 and len(rubric) == 15
    dimensions = {r[0] for r in rubric}
    assert len(dimensions) == len(rubric)
    assert all(set(s["dims"]).issubset(dimensions) for s in scenes.values())
    with (DATA / "rewardbench.csv").open(encoding="utf-8-sig", newline="") as fd:
        records = list(csv.DictReader(fd))
    assert len(records) == len(index)
    pairs = []
    # Match by video hashes rather than physical CSV order.
    local = {v["sha256"][:12]: path for path, v in metrics.items()}
    lookup = {(r["path_A"], r["path_B"]): r for r in records}
    assert len(local) == len(metrics) and len(lookup) == len(index)
    for key, item in index.items():
        files = tuple(local[h] for h in item["video_keys"])
        row = lookup[files]
        assert all(
            Path(src).parts[1] == row[side + "_model"]
            for side, src in zip("AB", item["source_paths"])
        )
        assert {row["A_model"], row["B_model"]} == {item["base"], item["candidate"]}
        assert all(
            row[dim] in ("A", "B", "same") for dim in ["VQ", "MQ", "TA", "Overall"]
        )
        videos = {}
        for side in "AB":
            path = row["path_" + side]
            assert (
                path in metrics
                and (ROOT / path).is_file()
                and (ROOT / path).with_suffix(".jpg").is_file()
            )
            assert int(float(row["num_frames_" + side])) == metrics[path]["frames"]
            assert abs(float(row["fps_" + side]) - metrics[path]["fps"]) < 0.001
            videos[side] = dict(path=path, model=row[side + "_model"], **metrics[path])
        pairs.append(
            dict(
                id=key,
                **{**item, **scenes[item["source"]]},
                prompt=row["prompt"],
                videos=videos,
                observation=notes.get(key),
                ref={d: row[d] for d in ("VQ", "MQ", "TA", "Overall")},
            )
        )
    return dict(pairs=pairs, rubric=rubric)


if __name__ == "__main__":
    content = json.dumps(
        build(), ensure_ascii=False, separators=(",", ":"), allow_nan=False
    )
    (DATA / "snapshot.js").write_text(
        "window.CINE = " + content + ";\n", encoding="utf-8"
    )
