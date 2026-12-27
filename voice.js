"use strict";
const fitText = { yes: "可用", no: "不可用", hold: "待复核" };
const tieText = { both: "两版都成立", neither: "两版都未达标", trade: "各有取舍", close: "无稳定差异" };
const partTies = (d) => B.keys.filter((k) => k !== "Overall" && d.labels[k] === "same");
function tieLine(v) {
  return partTies(v)
    .map((k) => labels[k] + "持平 · " + (tieText[v.subTies?.[k]] || "未说明"))
    .join("　/　");
}
let voiceFilter = "all";

function field(label, id, items, selected) {
  return `<label class="field"><span>${label}</span><select id="${id}" required><option value="">请选择</option>${Object.entries(
    items,
  )
    .map(([k, v]) => `<option value="${k}" ${selected === k ? "selected" : ""}>${v}</option>`)
    .join("")}</select></label>`;
}
function verdict() {
  const p = current(),
    d = draft(p);
  if (getVote(p)) return;
  if (!d.labels.Overall) return say("先选择 A、持平或 B。证据不足时可以暂缓。");
  controls.pause();
  const tie = d.labels.Overall === "same";
  const chosen = fmtChoice(p, d.labels.Overall);
  d.fit ??= {};
  if (d.stamp == null) d.stamp = Number(controls.time().toFixed(3));
  modal(
    "写下我的判断",
    `<div class="spread"><b>${p.id} · ${p.title}</b><span class="code">${tie ? "持平" : chosen + " 更好"}</span></div>
 <p>${p.brief}</p>
 <form class="verdict" id="verdict">
 <div class="notehead"><label for="reason">决定性证据</label>${btn("capture", icon("time", 15) + '<span id="point">' + fmt(d.stamp, 2) + " s</span> · 使用当前时刻", "link accent", "", 'type="button"')}</div>
 <textarea id="reason" required maxlength="800" placeholder="哪一刻，哪一个细节改变了你的判断？如果换一个创作目标，选择会变吗？">${esc(d.rationale ?? d.note.slice(0, 800))}</textarea>
 ${tie ? field("综合持平的原因", "tieKind", tieText, d.tieKind) : ""}
 ${
   partTies(d).length
     ? `<div class="fitgrid">${partTies(d)
         .map((k) => field(labels[k] + "为何持平", "why" + k, tieText, d.subTies?.[k]))
         .join("")}</div>`
     : ""
 }
 <div class="fitgrid">${ab.map((s) => field("视频 " + s + " 能否用于本片", "fit" + s, fitText, d.fit[side(p, s)])).join("")}
 ${field("判断把握", "confidence", { 1: "低 · 还需复核", 2: "中 · 有所取舍", 3: "高 · 证据明确" }, String(d.confidence || ""))}</div>
 <label class="prior"><input type="checkbox" id="prior" ${isSeen(p) || d.prior ? "checked" : ""} ${isSeen(p) ? "disabled" : ""}>我在评审前已看过这组参考答案或相关解析</label>
 <small>复看仍可收入个人作品集，但不计入独立盲评统计。提交后锁定原判，参考答案由你主动揭晓。</small>
 <div class="actions">${btn("close", "返回看片", "quiet", "", 'type="button"')}<button type="submit" class="primary">锁定判词 ${icon("check", 15)}</button></div>
 </form>`,
    true,
  );
  const sync = () => {
    d.rationale = $("reason").value;
    d.tieKind = tie ? $("tieKind").value : null;
    d.confidence = Number($("confidence").value);
    d.subTies = Object.fromEntries(partTies(d).map((k) => [k, $("why" + k).value]));
    d.prior = $("prior").checked;
    for (const s of ab) d.fit[side(p, s)] = $("fit" + s).value;
    save();
  };
  $("verdict").oninput = sync;
  $("verdict").onsubmit = (e) => {
    e.preventDefault();
    sync();
    if (!d.rationale.trim()) {
      $("reason").focus();
      return;
    }
    if (
      tie &&
      ((d.tieKind === "both" && !Object.values(d.fit).every((v) => v === "yes")) ||
        (d.tieKind === "neither" && !Object.values(d.fit).every((v) => v === "no")))
    ) {
      $("tieKind").setCustomValidity("请检查持平原因与两版的可用性是否一致");
      $("tieKind").reportValidity();
      $("tieKind").setCustomValidity("");
      return;
    }
    if (d.prior) markSeen(p);
    modalClose();
    commit();
  };
}
function judgementLine(p, v) {
  const s = fmtChoice(p, v.labels.Overall);
  return [
    s === "持平" ? "综合持平 · " + (tieText[v.tieKind] || "未说明") : s + " 更好",
    ...ab.map((x) => x + " " + fitText[v.fit[side(p, x)]]),
    "把握 " + ["", "低", "中", "高"][v.confidence],
    v.exposed ? "复看" : "独立记录",
  ].join("　·　");
}
function verdictBlock(p, v) {
  return `<div class="own"><div class="spread"><b>${judgementLine(p, v)}</b>${btn("moment:" + p.id + ":" + v.stamp, icon("time", 15) + fmt(v.stamp, 2) + " s", "link accent")}</div><p class="quote">${esc(v.rationale)}</p>${tieLine(v) ? `<small>${tieLine(v)}</small>` : ""}</div>`;
}
function sealed(p, v) {
  $("decision").innerHTML =
    `<section class="panel reveal"><div class="spread"><h2>${icon("check", 19)} 判词已锁定 <small>尚未揭晓</small></h2>${btn("continue", done() === pairs.length ? "查看我的判词" : "下一组 " + icon("arrow"), "primary")}</div>
 ${verdictBlock(p, v)}
 <div class="spread"><div class="tags">${btn("details", icon("note") + "标注详情", "quiet")}${btn("voice", "我的判词", "quiet")}</div>${btn("unseal:" + p.id, icon("eye") + "对照公开判断", "link")}</div></section>`;
}
function conflicts(p, v = getVote(p)) {
  return B.keys.filter((k) => v?.labels[k] && v.labels[k] !== p.ref[k]);
}
function compareText(p, v) {
  return B.keys
    .filter((k) => v.labels[k])
    .map((k) => labels[k] + " " + fmtChoice(p, v.labels[k]) + " / " + fmtChoice(p, p.ref[k]))
    .join("　·　");
}
function stillAt(v, t) {
  const frames = window.STILLS?.[v.path];
  if (!frames) return { url: poster(v), time: 0 };
  const ix = v.sample_indices.reduce(
    (best, f, i) => (Math.abs(f / v.fps - t) < Math.abs(v.sample_indices[best] / v.fps - t) ? i : best),
    0,
  );
  return { url: "data:image/jpeg;base64," + frames[ix], time: v.sample_indices[ix] / v.fps };
}
function illustrations(p, v) {
  return ab
    .map((s) => {
      const row = stillAt(video(p, s), v.stamp);
      const caption = s + " · " + fmt(row.time, 2) + " s";
      return `<figure><img src="${row.url}" alt="${caption}"><figcaption>${caption}</figcaption></figure>`;
    })
    .join("");
}
function printNotes(p, v) {
  const items = rubric
    .filter(([k]) => v.scores[k])
    .map(([k, title]) => title + " " + ab.map((s) => v.scores[k][side(p, s)] ?? "—").join(" / "));
  return (
    (items.length ? `<p>分项评分（A / B）　${items.join("　·　")}</p>` : "") +
    ab
      .map((s) => {
        const raw = side(p, s),
          text = [v.captions[raw], v.tags[raw].join("、")].filter(Boolean).join("　·　");
        return text ? `<p>${s}　${esc(text)}</p>` : "";
      })
      .join("")
  );
}
function principle() {
  modal(
    "我的评审原则",
    `<p>当形式和表达冲突时，哪一条标准优先？什么情况下你愿意接受一次技术瑕疵？</p>
 <textarea maxlength="600" id="principle" placeholder="用自己的话写下一个原则、一个例外和你愿意改变判断的条件。">${esc(me().principle)}</textarea>
 <p class="muted">这段话可随时修订，展示在作品集开头。每组锁定的原判会保留。</p>
 <div class="endrow">${btn("saveprinciple", "保存原则", "primary")}</div>`,
    true,
  );
}
function voice() {
  const records = pairs.filter(getVote),
    chosen = records.filter((p) => getVote(p).star),
    open = records.filter((p) => getVote(p).opened);
  const different = open.filter((p) => conflicts(p).length);
  const filters = { all: records, diff: different, star: chosen };
  $("main").innerHTML =
    heading(
      "我的判词",
      "先记录选择和证据。揭晓后可以另写复盘，原始判断始终保留。",
      btn("folio", icon("download") + "导出作品集", "primary", "", records.length ? "" : "disabled"),
    ) +
    `<div class="panel stats">${stat("已写判词", records.length + " / 24", esc(me().name))}${stat("已对照", open.length + " 组", "只展示已主动揭晓的结果")}${stat("存在分歧", different.length + " 组", "至少一项已填偏好不同")}${stat("精选案例", chosen.length + " 组", "有精选时仅导出所选案例")}</div>
 <section class="panel principle"><div class="spread"><h3>我的评审原则</h3>${btn("principle", icon("note", 15) + (me().principle ? "编辑" : "写下原则"), "link accent")}</div><p class="quote">${esc(me().principle || "先挑一条你愿意坚持的判断标准，再说明什么情况下你会破例。")}</p></section>
 <div class="spread filter">${tabs(
   [
     ["all", "全部记录"],
     ["diff", "有分歧"],
     ["star", "精选案例"],
   ],
   voiceFilter,
   "voicefilter",
 )}
 ${done() < pairs.length ? btn("continue", "继续盲评 " + icon("arrow", 16), "primary") : ""}</div>
 <div class="folios">${
   filters[voiceFilter]
     .map((p) => {
       const v = getVote(p),
         diff = conflicts(p, v);
       return `<article class="panel results">
 <div class="spread"><h3><span class="code">${p.id}</span> ${p.title}</h3>${btn("star:" + p.id, v.star ? "★ 已精选" : "☆ 加入精选", v.star ? "link accent" : "link")}</div>
 <div class="folioBody">
 ${btn("goto:" + p.id, `<div class="thumbnails">${illustrations(p, v)}</div>`, "filmstrip", "回看双片")}
 ${verdictBlock(p, v)}</div>
 ${
   v.opened
     ? `<div class="spread verdictResult"><b class="${diff.length ? "accent" : "good"}">${diff.length ? "分歧 · " + diff.join(" / ") : "已填项一致"}</b>${btn("case:" + p.id, "查看指标 " + icon("next", 14), "link")}</div>
 <p class="muted">我的判断 / 公开标注　${compareText(p, v)}</p>
 ${v.reflection ? `<p class="quote">复盘　${esc(v.reflection)}</p>` : ""}`
     : '<p class="muted">参考未揭晓</p>'
 }
 <div class="actions">${btn("goto:" + p.id, "回看双片", "quiet")}${v.opened ? btn("reflect:" + p.id, icon("note") + "编辑复盘", "quiet") : btn("unseal:" + p.id, icon("eye") + "对照公开判断", "quiet")}</div>
 </article>`;
     })
     .join("") ||
   `<div class="panel empty"><h3>${records.length ? "此分类暂时没有记录" : "从一个镜头开始"}</h3><p>${records.length ? "可在全部记录中揭晓对照或加入精选。" : "选择偏好后，记下改变判断的时刻，再分别判断两版能否用于本片。"}</p>${btn("review", "去看片 " + icon("arrow"), "quiet")}</div>`
 }</div>`;
}
function reflect(p) {
  const v = getVote(p);
  modal(
    "复盘 · " + p.title,
    `${verdictBlock(p, v)}<p>我的判断 / 公开标注　${compareText(p, v)}</p><p class="muted">比较两套标准。如果交给下一位标注员，哪些情况应当接受，哪些必须淘汰？</p>
 <textarea maxlength="1200" id="reflect" placeholder="写下你坚持或改变判断的依据，以及下一轮需要补充的数据。">${esc(v.reflection)}</textarea><div class="endrow">${btn("record:" + p.id, "保存复盘", "primary")}</div>`,
    true,
  );
}
function folio() {
  let list = pairs.filter(getVote);
  if (list.some((p) => getVote(p).star)) list = list.filter((p) => getVote(p).star);
  if (!list.length) return;
  const missing = list.some((p) =>
    ab.some((s) => {
      const clip = video(p, s);
      const frames = window.STILLS?.[clip.path];
      return !frames || frames.length !== clip.sample_indices.length;
    }),
  );
  if (missing) return say("预览帧尚未就绪，请稍后再试或检查 data/stills.js。");
  // A single offline, print-friendly document. User text is always escaped.
  const text = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CineBench · 个人镜头评审</title>
 <style>body{margin:40px auto;width:min(90%,860px);overflow-wrap:anywhere;font:16px/1.8 -apple-system,"PingFang SC",sans-serif;color:#202225}h1,h2{line-height:1.35}article{border-top:1px solid #bcc1c6;padding:24px 0;break-inside:avoid}p{white-space:pre-wrap}b{color:#a44016}blockquote{margin:20px 0;padding:16px;border-left:3px solid #e25a1f;background:#faf4ef;white-space:pre-wrap}small,figcaption{color:#626467;font-size:13px}.film{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0}img{width:100%;display:block}figcaption{margin-top:4px}footer{border-top:1px solid #bbb;padding-top:20px}article p{font-size:15px}.tags{color:#777;font-size:13px}@media print{@page{margin:16mm}body{margin:0;width:100%;font-size:13px}article{break-before:page}article:first-of-type{break-before:auto}article p,small{font-size:12px}}</style>
 <h1>CineBench · 个人镜头评审</h1><p>${esc(me().name)}　/　${list.length} 组　/　A、B 按本人的观看顺序记录</p>${me().principle ? `<h2>我的评审原则</h2><p>${esc(me().principle)}</p>` : ""}<p class="tags">下图各取最接近证据时刻的一张采样帧，时间以图注为准。动作、节奏与精确光色请回看完整视频。</p>
 ${list
   .map((p) => {
     const v = getVote(p);
     return `<article><small>${p.id}　·　${v.exposed ? "看过参考后复评" : "独立记录"}</small><h2>${p.title}</h2><p>${p.brief}</p>
 <div class="film">${illustrations(p, v)}</div><p><b>${judgementLine(p, v)}　·　证据时刻 ${fmt(v.stamp, 2)} 秒</b></p><blockquote>${esc(v.rationale)}</blockquote>
 ${tieLine(v) ? `<p>${tieLine(v)}</p>` : ""}${printNotes(p, v)}
 ${v.note && v.note !== v.rationale ? `<p>补充观察　${esc(v.note)}</p>` : ""}
 ${
   v.opened
     ? `<p>A　${video(p, "A").model}　/　B　${video(p, "B").model}</p><small>个人 / 公开　${compareText(p, v)}</small>`
     : `<small>未揭晓参考　${B.keys
         .filter((k) => v.labels[k])
         .map((k) => labels[k] + " " + fmtChoice(p, v.labels[k]))
         .join("　·　")}</small>`
 }
 ${v.reflection ? `<p>揭晓后复盘　${esc(v.reflection)}</p>` : ""}</article>`;
   })
   .join("")}
 <footer><small>素材与参考来自 <a href="https://huggingface.co/datasets/KlingTeam/VideoGen-RewardBench">KlingTeam / VideoGen-RewardBench</a>，按 <a href="https://www.apache.org/licenses/LICENSE-2.0">Apache 2.0</a> 发布。配图为原片抽帧后缩放的预览。文字判断来自当前评审员。</small></footer></html>`;
  download("CineBench-个人判词.html", text, "text/html;charset=utf-8");
}
function inspectFrame() {
  const player = $("player");
  if (!player) return;
  const mode = player.dataset.inspection || "off";
  const ratio = mode === "square" ? 1 : 9 / 16;
  for (const node of all(".screen")) {
    const v = video(current(), node.dataset.screen);
    const h = Math.min(node.clientHeight, (node.clientWidth * v.height) / v.width);
    const guide = node.querySelector(".framing");
    guide.style.width = ratio * h + "px";
    guide.style.height = h + "px";
    guide.hidden = mode === "off";
  }
}
function frameMode() {
  const root = $("player"),
    mode = { off: "square", square: "tall", tall: "off" }[root.dataset.inspection || "off"];
  root.dataset.inspection = mode;
  inspectFrame();
  $("mask").textContent = { off: "原幅", square: "1:1", tall: "9:16" }[mode];
  $("mask").classList.toggle("accent", mode !== "off");
  if (mode !== "off")
    say(
      mode === "square"
        ? "方框模拟 CLIP 的中心取景范围，未重新评分。"
        : "竖屏居中裁切预览，仅检查构图。",
    );
}
window.addEventListener("resize", inspectFrame);
document.addEventListener("fullscreenchange", inspectFrame);

function directionPanel(ps) {
  const a = B.direction(ps),
    lo = pct(a.interval[0], 1),
    hi = pct(a.interval[1], 1);
  return `<div class="panel stats">
 ${stat("方向命中率", pct(a.hits, a.n), a.hits + " / " + a.n + " 组 · 排除 " + a.ties + " 组持平")}
 ${stat("95% Wilson 区间", lo + "–" + hi, "假定各对独立，仅作描述")}
 ${stat("提示词等权命中率", pct(a.macro, 1), a.prompts + " 条有明确胜负的提示词")}
 ${stat("固定选较新版本", a.newer + " / " + a.n, "不看画面的比较基线")}
 </div><p class="muted benchmark-line">同一提示词的两个版本对可能相关。先按提示词计算命中率再等权平均，可以检查重复计数对结果的影响。结果只代表本次选样。</p>`;
}
