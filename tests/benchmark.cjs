// node tests/benchmark.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
global.window = {};
require("../data/snapshot.js");
const { pairs, rubric } = window.CINE;
const B = require("../core.js");
const sides = ["A", "B"];
assert.equal(rubric.length, 15);
assert.deepEqual(
  [...new Set(rubric.map((row) => row[2]))],
  ["技术质量", "形式美学", "指令遵循", "表达有效性"],
);
const schema = require("../data/preference.schema.json");
assert.deepEqual(
  Object.keys(schema.properties.scores.properties),
  rubric.map((row) => row[0]),
);
require("../data/stills.js");
assert.equal(Object.keys(window.STILLS).length, 48);
for (const p of pairs) {
  assert.ok(p.dims.every((k) => rubric.some((row) => row[0] === k)));
  for (const v of Object.values(p.videos)) {
    const frames = window.STILLS[v.path];
    assert.equal(frames.length, 16);
    assert.ok(frames.every((x) => x.startsWith("/9j/") && x.length > 1200));
  }
}
assert.equal(pairs.length, 24);
const hashes = new Set(),
  prompts = new Map();
for (const p of pairs) {
  for (const v of Object.values(p.videos)) {
    const bytes = fs.readFileSync(path.join(__dirname, "..", v.path));
    assert.equal(crypto.createHash("sha256").update(bytes).digest("hex"), v.sha256);
    hashes.add(v.sha256);
    assert.equal(v.sample_indices[0], 0);
    assert.equal(v.sample_indices.at(-1), v.frames - 1);
    assert.equal(v.aesthetic_series.length, 16);
    assert.ok(Math.abs(v.aesthetic_series.reduce((a, b) => a + b, 0) / 16 - v.aesthetic) < 1e-6);
    if (p.observation) assert.ok(p.observation.t < v.frames / v.fps);
  }
  const old = prompts.get(p.prompt) || { split: p.split, families: [] };
  assert.equal(p.split, old.split);
  old.families.push(p.family);
  prompts.set(p.prompt, old);
}
assert.equal(hashes.size, 48);
assert.equal(prompts.size, 12);
for (const v of prompts.values()) assert.deepEqual(v.families.sort(), ["Kling", "Luma"]);
for (let r = 0; r < 80; r++) {
  const map = B.assignment(pairs, String(r));
  for (const family of ["Kling", "Luma"]) {
    const sub = pairs.filter((p) => p.family === family);
    assert.equal(sub.filter((p) => p.videos[B.flip("A", map[p.id])].model === p.candidate).length, 6);
    for (const p of sub)
      for (const s of [...sides, "same", null]) {
        assert.equal(B.flip(B.flip(s, map[p.id]), map[p.id]), s);
      }
  }
}
const refs = (p) => p.ref;
assert.equal(B.calibrate(pairs), 0.114);
const test = pairs.filter((p) => p.split === "test");
assert.equal(test.length, 12);
assert.equal(
  B.calibrate(pairs.map((p) => (p.split === "test" ? { ...p, ref: { VQ: "A" } } : p))),
  0.114,
);
assert.deepEqual(B.assess(test, 0.114), {
  cells: [
    [0, 2, 0],
    [0, 4, 1],
    [0, 4, 1],
  ],
  correct: 5,
  ties: 10,
  reverse: 0,
  n: 12,
});
assert.equal(B.assess(test, 0).correct, 5);
assert.equal(B.assess(test, 0).reverse, 2);
assert.equal(B.assess(pairs, 0, "Overall").correct, 13);
assert.equal(B.assess(pairs, 0).correct, 8);
assert.equal(B.predict(pairs[0], Math.abs(B.diff(pairs[0]))), "same");
assert.deepEqual(
  B.tally(
    pairs.filter((p) => p.family === "Kling"),
    refs,
    "Overall",
  ),
  { candidate: 11, base: 1, same: 0, n: 12 },
);
assert.deepEqual(
  B.tally(
    pairs.filter((p) => p.family === "Luma"),
    refs,
    "Overall",
  ),
  { candidate: 4, base: 8, same: 0, n: 12 },
);
assert.equal(B.tally(pairs, () => null, "VQ").n, 0);
assert.equal(B.agreement(pairs, [refs, refs, () => null]).total, 24);
assert.equal(B.agreement(pairs, [refs]).total, 0);
const voters = ["A", "same", "same"].map((x) => () => ({ Overall: x }));
assert.deepEqual(B.agreement([pairs[0]], voters), {
  same: 1,
  total: 3,
  overlap: 1,
  disputed: ["CB-001"],
});
const train = pairs.filter((p) => p.split === "cal");
assert.equal(B.ceiling(train), 291);
for (let i = 114; i <= 291; i++) assert.equal(B.assess(train, i / 1000).correct, 5);
assert.equal(B.assess(train, 0.114).ties, 11);
assert.equal(B.assess(pairs, 0.114).ties, 21);
for (const [row, gap] of [
  [11, 0.1138808],
  [22, 0.1139719],
]) {
  assert.equal(+Math.abs(B.diff(pairs[row])).toFixed(7), gap);
  assert.equal(B.predict(pairs[row], gap), "same");
  assert.notEqual(B.predict(pairs[row], gap - 0.0000001), "same");
}
const d = B.direction(pairs);
assert.deepEqual([d.hits, d.n, d.ties, d.newer, d.prompts, d.macro], [8, 14, 10, 10, 9, 0.5]);
assert.equal(B.direction(train).hits, 3);
assert.equal(B.direction(test).hits, 5);
assert.deepEqual(
  B.wilson(8, 14).map((x) => +x.toFixed(4)),
  [0.3259, 0.7862],
);
assert.equal(B.wilson(0, 0), null);
assert.equal(B.direction([]).macro, null);
assert.equal(B.alpha(pairs, [refs]), null);
assert.equal(B.alpha(pairs, [refs, refs]), 1);
assert.equal(B.alpha(pairs, [() => ({ Overall: "same" }), () => ({ Overall: "same" })]), null);
assert.equal(B.alpha([pairs[0]], voters), 0);
const p1 = pairs[0],
  p2 = pairs[2];
const readers = [
  () => ({ Overall: "A" }),
  (p) => ({ Overall: p === p1 ? "B" : "A" }),
  (p) => (p === p2 ? { Overall: "same" } : null),
];
assert.ok(Math.abs(B.alpha([p1, p2], readers) + 1 / 7) < 1e-9);
const vt = B.temporal({ aesthetic_series: [0.8, 0.2, 0.5], sample_indices: [0, 30, 60], fps: 30 });
assert.ok(
  Math.abs(vt.drop - 0.6) < 1e-9 &&
    vt.min === 0.2 &&
    vt.at === 1 &&
    Math.abs(vt.sd - Math.sqrt(0.06)) < 1e-9,
);
const clips = [
  { frames: 30, fps: 30 },
  { frames: 24, fps: 24 },
];
assert.deepEqual(B.step([0, 0], clips, 1), [1.5 / 30, 1.5 / 24]);
assert.deepEqual(B.step([1, 1], clips, -1), [28.5 / 30, 22.5 / 24]);
assert.deepEqual(
  B.step(
    [120.5 / 24, 124.5 / 24],
    [
      { frames: 121, fps: 24 },
      { frames: 126, fps: 24 },
    ],
    1,
  ),
  [120.5 / 24, 125.5 / 24],
);
console.log(
  "PASS · 48 videos · 24 pairs · integrity, calibration, assignment, rates, missing votes and ties",
);
