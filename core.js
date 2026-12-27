// All persisted decisions use the A/B coordinates of the source CSV.
(function (root) {
  const keys = ["VQ", "MQ", "TA", "Overall"];
  function flip(side, swapped) {
    return swapped && (side === "A" || side === "B") ? (side === "A" ? "B" : "A") : side;
  }
  function assignment(pairs, name) {
    let seed = 2166136261;
    for (const c of name) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    const rnd = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const result = {};
    for (const fam of new Set(pairs.map((p) => p.family))) {
      const items = pairs.filter((p) => p.family === fam);
      const moves = items.map((_, i) => i % 2 === 1);
      for (let i = moves.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [moves[i], moves[j]] = [moves[j], moves[i]];
      }
      items.forEach((p, i) => {
        result[p.id] = (p.videos.A.model === p.candidate) !== moves[i];
      });
    }
    return result;
  }
  const diff = (p) => p.videos.A.aesthetic - p.videos.B.aesthetic;
  const predict = (p, t) => (Math.abs(units(diff(p))) <= units(t) ? "same" : diff(p) > 0 ? "A" : "B");
  function assess(pairs, t, dim = "VQ") {
    const cells = Array.from({ length: 3 }, () => [0, 0, 0]),
      order = ["base", "same", "candidate"];
    let correct = 0,
      ties = 0,
      reverse = 0;
    for (const p of pairs) {
      const pred = predict(p, t),
        truth = p.ref[dim];
      const role = (s) => (s === "same" ? "same" : p.videos[s].model === p.base ? "base" : "candidate");
      cells[order.indexOf(role(truth))][order.indexOf(role(pred))]++;
      correct += Number(pred === truth);
      ties += Number(pred === "same");
      reverse += Number(![pred, truth].includes("same") && pred !== truth);
    }
    return { cells, correct, ties, reverse, n: pairs.length };
  }
  function calibrate(pairs) {
    const train = pairs.filter((p) => p.split === "cal");
    let best = -1,
      threshold = 0;
    for (let n = 0; n <= ceiling(train); n++) {
      const hits = assess(train, n / 1000).correct;
      if (hits > best) {
        best = hits;
        threshold = n / 1000;
      }
    }
    return threshold;
  }
  function tally(pairs, labels, dim) {
    const out = { base: 0, candidate: 0, same: 0, n: 0 };
    for (const p of pairs) {
      const vote = labels(p)?.[dim];
      if (!["A", "B", "same"].includes(vote)) continue;
      out.n++;
      out[vote === "same" ? "same" : p.videos[vote].model === p.base ? "base" : "candidate"]++;
    }
    return out;
  }
  function agreement(pairs, readers, dim = "Overall") {
    let same = 0,
      total = 0,
      overlap = 0,
      disputed = [];
    for (const p of pairs) {
      const votes = readers.map((r) => r(p)?.[dim]).filter((x) => ["A", "B", "same"].includes(x));
      if (votes.length < 2) continue;
      overlap++;
      if (new Set(votes).size > 1) disputed.push(p.id);
      for (let i = 0; i < votes.length; i++)
        for (let j = 0; j < i; j++) {
          same += Number(votes[i] === votes[j]);
          total++;
        }
    }
    return { same, total, overlap, disputed };
  }

  // Inputs are stored to seven decimals. Compare recorded units, not display strings.
  const units = (n) => Math.round(1e7 * n);
  const ceiling = (ps) => Math.max(0, ...ps.map((p) => Math.ceil(Math.abs(units(diff(p))) / 10000)));
  function wilson(x, n) {
    if (!n) return null;
    const z = 1.959963984540054,
      a = z * z,
      den = 1 + a / n,
      p = x / n;
    const mid = (p + a / (2 * n)) / den,
      half = (z * Math.sqrt((p * (1 - p)) / n + a / (4 * n * n))) / den;
    return [Math.max(0, mid - half), Math.min(1, mid + half)];
  }
  function direction(ps) {
    const rows = ps.filter((p) => p.ref.VQ !== "same");
    const hits = rows.filter((p) => predict(p, 0) === p.ref.VQ).length;
    const newer = rows.filter((p) => p.videos[p.ref.VQ].model === p.candidate).length;
    const scores = new Map();
    for (const p of rows) {
      const a = scores.get(p.source) || [0, 0];
      a[0] += Number(predict(p, 0) === p.ref.VQ);
      a[1]++;
      scores.set(p.source, a);
    }
    const byPrompt = [...scores.values()].map(([h, n]) => h / n);
    return {
      n: rows.length,
      hits,
      newer,
      ties: ps.length - rows.length,
      prompts: scores.size,
      macro: scores.size ? byPrompt.reduce((a, b) => a + b, 0) / scores.size : null,
      interval: wilson(hits, rows.length),
    };
  }
  function temporal(v) {
    const values = v.aesthetic_series;
    const mean = values.reduce((a, b) => a + b) / values.length;
    const sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
    const drops = values.map((s, i) => (i ? values[i - 1] - s : 0));
    const drop = Math.max(...drops),
      i = drops.indexOf(drop);
    return { min: Math.min(...values), sd, drop, at: drop > 0 ? v.sample_indices[i] / v.fps : null };
  }
  // Nominal Krippendorff alpha. CSV A/B placement is arbitrary. Align to version role.
  function alpha(ps, readers, dim = "Overall") {
    let N = 0,
      diag = 0;
    const marg = [0, 0, 0];
    for (const p of ps) {
      const f = [0, 0, 0];
      for (const read of readers) {
        const s = read(p)?.[dim];
        if (!["A", "B", "same"].includes(s)) continue;
        f[s === "same" ? 1 : p.videos[s].model === p.candidate ? 2 : 0]++;
      }
      const n = f.reduce((a, b) => a + b, 0);
      if (n < 2) continue;
      N += n;
      f.forEach((x, i) => {
        marg[i] += x;
        diag += (x * (x - 1)) / (n - 1);
      });
    }
    const m = marg.reduce((a, b) => a + b * (b - 1), 0);
    return N * (N - 1) === m ? null : ((N - 1) * diag - m) / (N * (N - 1) - m);
  }
  // Step the shared clock on the finer sampling grid and seek each stream to its frame centre.
  function step(times, vs, n) {
    const lead = Math.max(...vs.map((v) => v.fps));
    const end = Math.max(...vs.map((v) => v.frames / v.fps));
    const last = Math.ceil(lead * end - 1e-6) - 1;
    const anchor = Math.max(...times.filter((_, i) => vs[i].fps === lead));
    const time =
      Math.max(...times) > Math.max(...vs.filter((v) => v.fps === lead).map((v) => v.frames / v.fps))
        ? Math.max(...times)
        : anchor;
    const idx = Math.max(0, Math.min(last, Math.min(last, Math.floor(time * lead + 1e-6)) + n));
    return vs.map(
      (v) => (Math.min(v.frames - 1, Math.floor(((idx + 0.5) * v.fps) / lead)) + 0.5) / v.fps,
    );
  }

  const api = {
    direction,
    alpha,
    temporal,
    wilson,
    step,
    ceiling,
    keys,
    flip,
    assignment,
    predict,
    assess,
    calibrate,
    tally,
    agreement,
    diff,
  };
  if (typeof module !== "undefined") module.exports = api;
  else root.Bench = api;
})(globalThis);
