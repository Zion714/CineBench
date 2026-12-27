"""Run with python3 tests/test_data.py. No models or downloads."""
import csv
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from build import build
from run_videoalign import score_pairs


class Stub:
    def reward(self, paths, prompts, use_norm):
        assert len(paths) == 2 and all(Path(p).exists() for p in paths)
        assert prompts[0] == prompts[1] and use_norm
        return [
            dict(VQ=1, MQ=2, TA=1, Overall=4),
            dict(VQ=2, MQ=1, TA=1, Overall=4),
        ]


class DataTest(unittest.TestCase):
    def test_snapshot(self):
        payload = (ROOT / "data/snapshot.js").read_text(encoding="utf-8")
        self.assertEqual(build(), json.loads(payload.split(" = ", 1)[1].rstrip(";\n")))

    def test_adapter_contract(self):
        with (ROOT / "data/rewardbench.csv").open(encoding="utf-8", newline="") as f:
            rows = list(csv.DictReader(f))
        ids = [p["id"] for p in build()["pairs"]]
        items = list(score_pairs(Stub(), rows, ids))
        self.assertEqual(len(items), 24)
        self.assertEqual(items[0]["prediction"], dict(VQ="B", MQ="A", TA="same", Overall="same"))


if __name__ == "__main__":
    unittest.main()
