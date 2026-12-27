"""Offline export validation, run with jsonschema installed."""

import sys
import tempfile
import json
from pathlib import Path
from unittest import TestCase, main
from jsonschema import ValidationError

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from build import build
from review import gather, summarize


def vote(pair, reviewer, decision, mode="blind"):
    v = pair["videos"]
    return dict(
        schema="cinebench.preference.v2",
        id=pair["id"],
        reviewer=reviewer,
        submitted="2025-02-03T10:00:00Z",
        left_source="B",
        mode=mode,
        prompt=pair["prompt"],
        path_A=v["A"]["path"],
        path_B=v["B"]["path"],
        A_model=v["A"]["model"],
        B_model=v["B"]["model"],
        VQ="same",
        MQ=None,
        TA=None,
        Overall=decision,
        fitness={"A": "yes", "B": "no"},
        seconds=2.1,
        rationale="schema fixture",
        tieReason="trade" if decision == "same" else None,
        subTies={"VQ": "close"},
        confidence=2,
        scores={"emotion": {"A": 4}},
        note="",
        defects={"A": [], "B": []},
        caption={"A": "", "B": ""},
        unsealed=False,
        featured=False,
        reflection="",
    )


class TestReview(TestCase):
    def setUp(self):
        self.p1, _, self.p2 = build()["pairs"][:3]

    def check(self, *rows):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "rows.jsonl"
            p.write_text("\n".join(map(json.dumps, rows)))
            return gather([p, p])

    def test_alpha(self):
        a, b = self.p1, self.p2
        groups, excluded = self.check(
            vote(a, "r1", "A"),
            vote(a, "r2", "B"),
            vote(b, "r1", "A"),
            vote(b, "r2", "A"),
            vote(b, "r3", "same"),
            vote(b, "r4", "B", "previewed"),
        )
        self.assertEqual(excluded, 1)
        stats = summarize(groups)
        self.assertAlmostEqual(stats["Overall"]["alpha"], -1 / 7)
        self.assertAlmostEqual(stats["Overall"]["agreement"], 0.25)
        self.assertIsNone(stats["VQ"]["alpha"])
        self.assertIsNone(stats["MQ"]["agreement"])

    def test_invalid(self):
        row = vote(self.p1, "r1", "same")
        for change in [
            dict(tieReason=None),
            dict(tieReason="both"),
            dict(subTies={}),
            dict(subTies={"VQ": "close", "MQ": "trade"}),
            dict(rationale=" "),
            dict(reflection="leak"),
        ]:
            with self.assertRaises(ValidationError):
                self.check(dict(row, **change))
        with self.assertRaises(ValueError):
            self.check(row, dict(row, confidence=3))
        with self.assertRaises(ValueError):
            self.check(dict(row, seconds=8.9))


if __name__ == "__main__":
    main()
