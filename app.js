"use strict";
const { pairs, rubric } = window.CINE;
const B = window.Bench;
const routes = {
  review: ["review", "双片盲评"],
  library: ["grid", "样本库"],
  voice: ["note", "我的判词"],
  lab: ["sliders", "算子检验"],
  report: ["chart", "评测报告"],
};
const STORAGE = "cinebench-2.0-89761f4";
const empty = (name) => ({
  name,
  at: 0,
  order: B.assignment(pairs, name),
  votes: {},
  drafts: {},
  seen: [],
});
let db,
  ephemeral = false;
try {
  db = JSON.parse(localStorage.getItem(STORAGE));
} catch (e) {
  ephemeral = true;
}
if (!db?.users?.[db.active]) db = { active: 0, users: [empty("评审员 01")] };
const me = () => db.users[db.active];
const current = () => pairs[me().at];
const done = (r = me()) => Object.keys(r.votes).length;
const save = () => {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(db));
  } catch (e) {
    ephemeral = true;
    say("浏览器存储不可用，请在关闭前导出标注。");
  }
};
const swapped = (p) => !!me().order[p.id];
const side = (p, s) => B.flip(s, swapped(p));
const video = (p, s) => p.videos[side(p, s)];
const fmtChoice = (p, s) => short(side(p, s));
const fresh = () => ({
  labels: {},
  scores: {},
  tags: { A: [], B: [] },
  note: "",
  captions: { A: "", B: "" },
  stamp: null,
});
const getVote = (p) => me().votes[p.id];
const draft = (p) => getVote(p) || (me().drafts[p.id] ??= fresh());
const deferred = (p) => !!me().drafts[p.id]?.deferred;
const isSeen = (p) => me().seen.includes(p.id);
function markSeen(p) {
  if (!getVote(p) && !isSeen(p)) {
    me().seen.push(p.id);
    save();
  }
}
// View settings never change a submitted vote or the reference data.
let page = "review",
  showEN = false,
  libraryFilter = "all",
  group = "all",
  repMode = "public",
  repDim = "Overall";
let threshold = B.calibrate(pairs),
  labSplit = "all",
  labFilter = "all";
let controls = null,
  loop = true,
  rate = 1;
function render() {
  controls?.destroy();
  controls = null;
  $("nav").innerHTML = Object.entries(routes)
    .map(([k, [i, v]]) => btn(k, icon(i, 18) + v, k === page ? "active" : ""))
    .join("");
  $("account").innerHTML =
    ib("keys", "keyboard", "快捷键与说明") +
    `<i></i>` +
    btn(
      "user",
      `<span class="avatar">${two(db.active + 1)}</span><span>${esc(me().name)}</span>${icon("down", 14)}`,
      "profile",
      "切换评审员",
    );
  $("main").className = page;
  ({ review, library, lab, report, voice })[page]();
  if (ephemeral)
    $("main").insertAdjacentHTML(
      "beforeend",
      '<p class="accent">当前浏览器限制了本地存储，关闭前请导出标注。</p>',
    );
}
function navigate(target, i) {
  if (i !== undefined) me().at = (i + pairs.length) % pairs.length;
  if ($("dialog").open) modalClose();
  page = target;
  save();
  render();
  window.scrollTo(0, 0);
}
function review() {
  const p = current(),
    v = getVote(p);
  $("main").innerHTML = `
  <section class="brief">
    <div class="spread">
      <div class="titleline"><span class="code">${p.id}</span><h1>${p.title}</h1>${p.tags.map(chip).join("")}${v ? '<span class="mini good">已提交</span>' : isSeen(p) ? '<span class="mini accent">已看参考</span>' : deferred(p) ? '<span class="mini">暂缓</span>' : ""}</div>
      <div class="pager">${btn("library", `<b>${two(me().at + 1)}</b><span>/</span>${pairs.length}`, "count mono", "所有样本")}${ib("prev", "prev", "上一组（←）")}${ib("next", "next", "下一组（→）")}</div>
    </div>
    <div class="prompt"><span id="briefText">${esc(showEN ? p.prompt : p.brief)}</span>${btn("lang", showEN ? "中文简报" : "EN", "lang", "切换英文原始提示词与中文简报")}</div>
  </section>
  <section class="player" id="player">
    <div class="dual">${ab
      .map((s) => {
        const m = video(p, s);
        return `<div class="screen" data-screen="${s}">
        <video playsinline muted preload="auto" poster="${poster(m)}" src="${m.path}" aria-label="视频 ${s}" data-act="toggle"></video>
        <span class="framing" hidden></span><div class="badge"><strong>${s}</strong>${v?.opened ? `<span>${m.model}</span>` : ""}</div>
        ${ib("enlarge:" + s, "expand", "放大视频 " + s, "zoom")}
      </div>`;
      })
      .join("")}</div>
    <div class="transport">
      <button class="iconbtn play" aria-label="同步播放" title="同步播放或暂停（空格）" data-act="toggle" id="play">${icon("play", 20)}</button>
      ${ib("frame:-1", "first", "上一帧（,）", "frame")}${ib("frame:1", "last", "下一帧（.）", "frame")}
      <span class="now mono" id="now">00:00.0</span>
      <input id="scrub" type="range" aria-label="双片播放进度" step="0.001" min="0" max="1" value="0">
      <span class="mono end" id="end">00:00.0</span>
      <span class="divider"></span>
      <button class="speed mono" id="mask" title="切换原幅、CLIP 中心取景与竖屏构图预览" data-act="mask">原幅</button>${btn("rate", rate + "×", "speed mono", "切换播放速度")}
      ${ib("loop", "loop", "循环播放", loop ? "on" : "")}
      ${ib("full", "expand", "双片全屏（F）")}
    </div>
  </section>
  <div id="decision"></div>
  <footer><div>${icon("layers", 15)} VideoGen-RewardBench <span>·</span> 12 个场景 <span>·</span> 24 组对比</div>
    ${btn("library", `<span class="track"><i style="width:${(done() / pairs.length) * 100}%"></i></span>已评 ${done()} / ${pairs.length}`, "footprogress")}</footer>`;
  controls = makePlayer(p);
  decision();
}
function decision() {
  const p = current(),
    d = draft(p);
  if (getVote(p)) {
    if (!d.opened) return sealed(p, d);
    const winner = d.labels.Overall;
    $("decision").innerHTML = `<section class="panel reveal">
      <div class="spread"><h2>${icon("check", 19)} ${d.exposed ? "复看标注" : "盲评已提交"} <span class="hint">${d.exposed ? "已提前解盲，单独保存" : winner === p.ref.Overall ? "综合偏好与公开标注一致" : "综合偏好与公开标注不同"}</span></h2>
      ${btn("continue", done() === pairs.length ? "查看判词" : "下一组 " + icon("arrow"), "primary")}</div>
      ${verdictBlock(p, d)}<div class="revealcols"><div><table><thead><tr><th>偏好对照</th>${B.keys.map((k) => `<th>${labels[k]}</th>`).join("")}</tr></thead><tbody>
      ${[
        [me().name, d.labels],
        ["公开标注", p.ref],
      ]
        .map(
          ([l, t]) =>
            `<tr><td>${esc(l)}</td>${B.keys.map((k) => `<td class="${t === d.labels && t[k] && t[k] !== p.ref[k] ? "accent" : ""}">${fmtChoice(p, t[k])}</td>`).join("")}</tr>`,
        )
        .join("")}
      </tbody></table></div>
      <div><div class="spread"><strong>单帧美学均分</strong>${btn("case:" + p.id, "查看分析 " + icon("next", 14), "link")}</div>
      ${ab.map((s) => `<div class="barline"><span>${s} · ${video(p, s).model}</span><div class="track"><i style="width:${100 * video(p, s).aesthetic}%"></i></div>${scoreTag(video(p, s).aesthetic)}</div>`).join("")}
      </div></div><div class="spread"><p class="muted">${p.check}</p>${btn("details", icon("note") + "标注详情", "quiet")}</div>
    ${evidence(p)}<div class="endrow">${btn("reflect:" + p.id, icon("note") + "写复盘", "quiet")}</div>
    </section>`;
    return;
  }
  const voteButtons = (k) =>
    choices
      .map((s, i) =>
        btn(
          "vote:" + k + ":" + s,
          k === "Overall"
            ? `<span>${s === "same" ? "持平" : s + " 更好"}</span><kbd>${i + 1}</kbd>`
            : short(s),
          d.labels[k] === side(p, s) ? "selected" : "",
          labels[k] + " · " + short(s),
          `aria-pressed="${d.labels[k] === side(p, s)}"`,
        ),
      )
      .join("");
  const hasNotes =
    d.note ||
    Object.keys(d.scores).length ||
    ab.some((s) => d.tags[s].length || d.captions[s]) ||
    d.stamp != null;
  $("decision").innerHTML = `<section class="panel decide">
    <div class="mainvote"><div class="spread"><h2>哪一版更符合创作意图？</h2>${btn("defer", "证据不足，暂缓", "link defer", "保存草稿，稍后从样本库复核")}</div>
      <div class="overall">${voteButtons("Overall")}</div>
      <div class="actions">${btn("details", icon("note") + (hasNotes ? "编辑补充标注" : "补充标注"), "quiet", "分层评分、缺陷归因与 Caption")}
      ${btn("submit", "写下判词" + icon("enter", 16), "primary")}</div>
    </div>
    <div class="subvote">
      <div class="spread"><h3>分项偏好 <small>选填</small></h3>${btn("guide", icon("book", 16) + "评分标准", "link")}</div>
      ${B.keys
        .slice(0, 3)
        .map(
          (k) =>
            `<div class="vote-row"><div>${labels[k]} <span class="mono">${k}</span></div><div class="segments">${voteButtons(k)}</div></div>`,
        )
        .join("")}
    </div></section>`;
}
function commit() {
  const p = current();
  if (getVote(p)) return;
  const d = draft(p);
  if (!d.labels.Overall) return say("请先选择 A 更好、持平或 B 更好");
  controls?.pause();
  delete d.deferred;
  me().votes[p.id] = { ...d, submitted: new Date().toISOString(), exposed: isSeen(p) };
  delete me().drafts[p.id];
  save();
  decision();
  document.querySelector(".footprogress").innerHTML =
    `<span class="track"><i style="width:${(done() / pairs.length) * 100}%"></i></span>已评 ${done()} / ${pairs.length}`;
  const tag = document.querySelector(".titleline .mini");
  if (tag) tag.remove();
  document
    .querySelector(".titleline")
    .insertAdjacentHTML("beforeend", '<span class="mini good">已提交</span>');
  $("decision").scrollIntoView({ block: "nearest", behavior: "smooth" });
}
// Use elapsed seconds, so different durations do not change the apparent speed.
function makePlayer(p) {
  const vids = all("video"),
    root = $("player"),
    rail = $("scrub");
  let max = Math.max(...ab.map((s) => video(p, s).frames / video(p, s).fps));
  let raf,
    playing = false,
    dead = false,
    focus = "",
    resume = false;
  const time = () => Math.max(...vids.map((v) => v.currentTime));
  function update(t) {
    rail.max = max;
    rail.value = t;
    rail.style.setProperty("--fill", (100 * t) / max + "%");
    $("now").textContent = mm(t);
    $("end").textContent = mm(max);
  }
  function seek(t) {
    t = Math.max(0, Math.min(t, max));
    for (const v of vids) v.currentTime = Math.min(v.duration || max, t);
    update(t);
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(raf);
    vids.forEach((v) => v.pause());
    $("play").innerHTML = icon("play", 20);
    $("play").setAttribute("aria-label", "同步播放");
  }
  function tick() {
    if (!playing || dead) return;
    const t = time();
    update(t);
    if (vids.every((v) => v.ended || v.currentTime >= v.duration - 0.001)) {
      pause();
      if (loop) {
        seek(0);
        play();
      }
      return;
    }
    const active = vids.filter((v) => !v.ended && v.readyState >= 3 && !v.seeking);
    if (active.length === 2 && Math.abs(active[0].currentTime - active[1].currentTime) > 0.085) {
      const slow = active.find((v) => v.currentTime < t);
      if (slow) slow.currentTime = Math.min(t, slow.duration);
    }
    raf = requestAnimationFrame(tick);
  }
  function play() {
    if (time() >= max - 0.01) seek(0);
    playing = true;
    $("play").innerHTML = icon("pause", 20);
    $("play").setAttribute("aria-label", "暂停");
    for (const v of vids) {
      v.playbackRate = rate;
      if (v.duration && v.currentTime >= v.duration - 0.001) continue;
      v.play().catch((e) => {
        if (!dead && playing && e.name !== "AbortError") {
          pause();
          say("视频未能播放，请用 Chrome 打开完整项目。");
        }
      });
    }
    tick();
  }
  function enlarge(s = "") {
    focus = focus === s ? "" : s;
    root.dataset.focus = focus;
    requestAnimationFrame(inspectFrame);
    root.classList.toggle("enlarged", !!focus);
    document.body.classList.toggle("locked", !!focus);
    all(".zoom").forEach((b) => (b.title = focus ? "返回双片（Esc）" : "放大查看"));
  }
  function full() {
    if (focus) return enlarge("");
    if (document.fullscreenElement) return document.exitFullscreen();
    if (root.requestFullscreen) return root.requestFullscreen().catch(() => enlarge("both"));
    enlarge("both");
  }
  for (const v of vids) {
    v.onloadedmetadata = () => {
      if (!dead && vids.every((x) => x.duration)) {
        max = Math.max(...vids.map((x) => x.duration));
        update(time());
      }
    };
    v.onerror = () => {
      if (!dead) say("找不到可播放的媒体，请检查 media 目录。");
    };
  }
  rail.oninput = () => {
    if (playing) {
      resume = true;
      pause();
    }
    seek(+rail.value);
  };
  rail.onchange = () => {
    if (resume) {
      resume = false;
      play();
    }
  };
  update(0);
  return {
    time,
    seek,
    pause,
    full,
    enlarge,
    toggle: () => (playing ? pause() : play()),
    speed() {
      rate = rate === 1 ? 0.5 : rate === 0.5 ? 0.25 : rate === 0.25 ? 1.5 : 1;
      vids.forEach((v) => (v.playbackRate = rate));
      root.querySelector('[data-act="rate"]').textContent = rate + "×";
    },
    frame(n) {
      pause();
      const next = B.step(
        vids.map((v) => v.currentTime),
        ab.map((s) => video(p, s)),
        n,
      );
      vids.forEach((v, i) => (v.currentTime = next[i]));
      update(Math.max(...next));
    },
    destroy() {
      dead = true;
      pause();
      enlarge("");
      for (const v of vids) {
        v.removeAttribute("src");
        v.load();
      }
    },
  };
}

const faults = [
  "关键区域失光",
  "异常补光",
  "色相漂移",
  "材质失真",
  "肢体异常",
  "身份漂移",
  "运镜偏离",
  "时序闪烁",
  "叙事遗漏",
  "风格偏离",
];
const layers = [
  ["技术质量", "画面、身份和动作能否持续成立？"],
  ["形式美学", "构图、光色、材质和运镜怎样组织视线？"],
  ["指令遵循", "明确要求的内容与形式有没有做到？"],
  ["表达有效性", "观众何时读到线索，感受到什么变化？"],
];
function byLayer(renderRow) {
  return layers
    .map(
      ([name, q], i) =>
        `<section class="layer"><h3><span class="code">0${i + 1}</span> ${name}</h3><p class="muted">${q}</p>${rubric
          .filter((row) => row[2] === name)
          .map(renderRow)
          .join("")}</section>`,
    )
    .join("");
}
function guide() {
  modal(
    "评分标准",
    `<p>先按创作简报判断整段表现，再拆分视觉质量、运动质量和文本对齐。综合偏好独立判断，不对分项求平均。两版难分高下时选「持平」，另记同时成立、同时不达标、各有取舍或无稳定差异。证据不足时可暂缓，分项可留空。</p>
  <div class="callout"><b>本组观察重点</b><p>${current().check}</p></div>
  <p class="muted">以下四层用来解释判断，独立于公开标签。2 分表示局部成立但关键时刻失效，4 分表示关键时刻成立且只有次要瑕疵。无关项留空。</p>
  ${byLayer(
    ([
      key,
      title,
      dim,
      q,
      lo,
      mid,
      hi,
      exception,
    ]) => `<details ${current().dims.includes(key) ? "open" : ""}><summary>${title} ${current().dims.includes(key) ? '<small class="accent">本组重点</small>' : ""}</summary>
  <strong>${q}</strong>${[lo, mid, hi].map((text, i) => `<p><span class="code">${2 * i + 1}</span> ${text}</p>`).join("")}<p class="accent">${exception}</p></details>`,
  )}`,
    true,
  );
}
function details() {
  const p = current(),
    d = draft(p),
    read = !!getVote(p),
    ro = read ? "disabled" : "";
  modal(
    read ? "标注详情" : "补充标注",
    `<div class="spread"><span class="muted">${p.id}　${p.title} · ${read ? "提交后锁定" : "选填，自动保存草稿"}</span>
  ${read ? "" : btn("stamp", icon("time") + "记录当前时刻", "quiet")}</div>
  <p>${p.check}</p>
  <div id="stamp">${d.stamp != null ? "证据时间　" + mm(d.stamp) : ""}</div>
  <textarea id="note" maxlength="1000" ${ro} placeholder="观察记录，例如光源变化时，人物的视线是否仍能辨认？">${esc(d.note)}</textarea>
  <h3>缺陷与画面描述</h3>
  <div class="defects">${ab
    .map((s) => {
      const raw = side(p, s);
      return `<div><div class="spread"><strong>视频 ${s}</strong><small>${d.opened ? video(p, s).model : ""}</small></div>
    <div class="tags">${faults.map((t) => btn("tag:" + raw + ":" + t, t, d.tags[raw].includes(t) ? "selected" : "", "", ro)).join("")}</div>
    <textarea maxlength="500" id="caption-${raw}" ${ro} placeholder="Caption · 只记录片中可见事实，不补写提示词中未实现的动作。">${esc(d.captions[raw])}</textarea></div>`;
    })
    .join("")}</div>
  <h3>四层评分 · 选填 <small>2 分为关键处失效，4 分为仅有次要瑕疵，重选取消</small></h3>
  ${byLayer(
    ([
      key,
      title,
      dim,
      q,
      l,
      m,
      h,
      ex,
    ]) => `<div class="scoreline"><div class="spread"><b>${title} ${p.dims.includes(key) ? '<small class="accent">本组重点</small>' : ""}</b>
    <div class="ratings">${ab
      .map((s) => {
        const x = side(p, s);
        return `<div>${s} ${[1, 2, 3, 4, 5].map((n) => btn("score:" + key + ":" + x + ":" + n, n, d.scores[key]?.[x] === n ? "selected" : "", title + " " + s + " " + n + "分", ro)).join("")}</div>`;
      })
      .join("")}</div></div>
    <details><summary>${q}</summary><p>1　${l}<br>3　${m}<br>5　${h}</p><p>${ex}</p></details></div>`,
  )}
  <div class="endrow">${btn("close", read ? "关闭" : "完成标注", "primary")}</div>`,
    true,
  );
  if (!read) {
    $("note").oninput = (e) => {
      d.note = e.target.value;
      save();
    };
    ab.forEach(
      (s) =>
        ($("caption-" + s).oninput = (e) => {
          d.captions[s] = e.target.value;
          save();
        }),
    );
  }
}
function reviewers() {
  modal(
    "切换评审员",
    `<p class="muted">每位评审员有独立的左右顺序、进度和记录。数据保存在当前浏览器，请在换设备前导出。</p>
    ${db.users.map((r, i) => btn("switch:" + i, `<span class="avatar">${two(i + 1)}</span>${esc(r.name)}<small>${done(r)} / ${pairs.length}</small>${db.active === i ? icon("check") : ""}`, "userrow")).join("")}
    <form id="newUser"><input name="name" maxlength="20" placeholder="新评审员代号" required><button class="primary">${icon("plus")}添加</button></form>`,
  );
  $("newUser").onsubmit = (e) => {
    e.preventDefault();
    const name = e.target.elements.name.value.trim();
    if (!name || db.users.some((u) => u.name === name)) return say("请输入不同的评审员代号");
    db.active = db.users.push(empty(name)) - 1;
    repMode = "mine";
    voiceFilter = "all";
    navigate("review");
  };
}
function help() {
  modal(
    "使用 CineBench",
    `<p>两段视频来自同一提示词，先独立选择偏好，再写判词。建议评完后到「我的判词」主动揭晓。两片按秒同步，短片播完保留末帧，相同秒数不保证是同一动作。「原幅」可切换中心裁切与 9:16 构图预览。视频全程静音。</p>
  ${[
    ["空格", "同步播放或暂停"],
    ["←　→", "上一组 / 下一组"],
    [",　.", "逐帧后退 / 前进"],
    ["F", "全屏对照"],
    ["1　2　3", "A 更好 / 持平 / B 更好"],
    ["Enter", "写判词 / 转到下一组"],
    ["Esc", "关闭弹窗或退出放大"],
  ]
    .map(([k, v]) => `<div class="userrow"><span>${v}</span><kbd>${k}</kbd></div>`)
    .join("")}
  <p class="muted">片名与中文简报经编辑整理，EN 可看原始提示词。校准和报告来自公开子集，评审员的个人记录分开统计。本站可离线运行。</p>${sources()}`,
  );
}
function sources() {
  return `<div class="sources">${[
    ["VideoGen-RewardBench", "https://huggingface.co/datasets/KlingTeam/VideoGen-RewardBench"],
    ["VBench", "https://github.com/Vchitect/VBench/blob/master/vbench/aesthetic_quality.py"],
    ["VideoAlign", "https://github.com/KlingAIResearch/VideoAlign"],
  ]
    .map(
      ([n, url]) => `<a target="_blank" rel="noopener" href="${url}">${n} ${icon("external", 13)}</a>`,
    )
    .join("")}</div>`;
}
function heading(title, text, actions = "") {
  return `<section class="sectionhead spread"><div><h1>${title}</h1><p class="muted">${text}</p></div>${actions}</section>`;
}
function library() {
  const filtered = pairs.filter(
    (p) =>
      (group === "all" || p.group === group) &&
      (libraryFilter === "all" ||
        (libraryFilter === "defer" ? deferred(p) : (libraryFilter === "done") === !!getVote(p))),
  );
  $("main").innerHTML =
    heading(
      "样本库",
      `12 个创作简报，每个简报对应两组版本对比。当前已评 ${done()} / ${pairs.length} 组。`,
      btn(
        "continue",
        (done() === pairs.length ? "查看判词" : "继续评测") + " " + icon("arrow"),
        "primary",
      ),
    ) +
    `<div class="spread filter">${tabs(
      [
        ["all", "全部"],
        ["todo", "待评"],
        ["defer", "暂缓"],
        ["done", "已提交"],
      ],
      libraryFilter,
      "filter",
    )}
    <select id="group" aria-label="筛选场景">${["all", ...new Set(pairs.map((p) => p.group))].map((g) => `<option value="${g}" ${g === group ? "selected" : ""}>${g === "all" ? "全部场景" : g}</option>`).join("")}</select></div>
    <div class="cards">${filtered
      .map((p) =>
        btn(
          "goto:" + p.id,
          `<div class="thumbnails">${ab.map((s) => `<img loading="lazy" src="${poster(video(p, s))}" alt="">`).join("")}</div>
      <div class="cardbody"><div class="spread"><span class="mono muted">${p.id}　/　${p.group}</span>${getVote(p) ? '<span class="good">已提交</span>' : deferred(p) ? '<span class="accent">暂缓</span>' : isSeen(p) ? '<span class="accent">已看参考</span>' : "待评"}</div>
      <h3>${p.title}${icon("next")}</h3><div class="tags">${p.tags.map(chip).join("")}</div></div>`,
          "sample",
        ),
      )
      .join("")}</div>
    ${filtered.length ? "" : '<div class="panel empty">当前筛选没有匹配的样本。</div>'}`;
  $("group").onchange = (e) => {
    group = e.target.value;
    library();
  };
}
function spark(v) {
  const y = v.aesthetic_series;
  return `<svg viewBox="0 0 300 55" preserveAspectRatio="none" aria-label="16 帧美学分走势，纵轴 0 到 1" class="spark"><path d="M0 27.5H300" stroke="#444" stroke-dasharray="4 4"/><polyline points="${y.map((n, i) => i * 20 + "," + (55 - 55 * n)).join(" ")}" fill="none" stroke="var(--orange)" stroke-width="1.8"/></svg>`;
}
function evidence(p) {
  const o = p.observation;
  if (!o) return "";
  return `<div class="evidence"><div class="spread"><h3>${o.title}<small>辅助观察 · 非个人判词</small></h3>
    ${btn("moment:" + p.id + ":" + o.t, icon("time", 15) + "定位 " + fmt(o.t, 1) + " 秒", "link accent")}</div>
    <p>${o.body}</p></div>`;
}
function showCase(p) {
  markSeen(p);
  const v = getVote(p);
  if (v) {
    v.opened = true;
    save();
  }
  const delta = Math.abs(B.diff(p)),
    guess = B.predict(p, threshold);
  modal(
    p.id + "　" + p.title,
    `<p>${p.brief}</p>
  <div class="casepair">${ab
    .map((s) => {
      const m = video(p, s);
      return `<div><img src="${poster(m)}" alt="视频 ${s}"><div class="spread"><b>${s} · ${m.model}</b>${scoreTag(m.aesthetic)}</div>${spark(m)}<small>${m.width} × ${m.height}　${m.frames} 帧　${m.fps} fps</small></div>`;
    })
    .join("")}</div>
  <p class="muted">曲线为 16 帧的美学分。均分相差 ${fmt(delta, 4)}，持平阈值 ${fmt(threshold)}，算子判为 ${fmtChoice(p, guess)}。</p>
  <table><thead><tr><th>标注来源</th>${B.keys.map((k) => `<th>${labels[k]}</th>`).join("")}</tr></thead>
  <tbody>${[["公开参考", p.ref], ...(v ? [[me().name, v.labels]] : [])].map(([n, row]) => `<tr><td>${esc(n)}</td>${B.keys.map((k) => `<td>${fmtChoice(p, row[k])}</td>`).join("")}</tr>`).join("")}</tbody></table>
  <div class="callout"><b>复核线索</b><p>${p.check}</p></div>${evidence(p)}
  <table><thead><tr><th>诊断指标</th><th>A</th><th>B</th></tr></thead><tbody>${[
    ["中心取景外面积（约）", "width", (_, v) => pct(v.width - v.height, v.width)],
    ["采样帧最低分", "aesthetic", (_, v) => fmt(B.temporal(v).min, 4)],
    ["帧分标准差", "aesthetic", (_, v) => fmt(B.temporal(v).sd, 4)],
    [
      "最大相邻跌幅 · 后一帧",
      "aesthetic",
      (_, v) => {
        const t = B.temporal(v);
        return fmt(t.drop, 4) + (t.at == null ? "" : " · " + fmt(t.at, 2) + "s");
      },
    ],
    ["平均亮度 / 255", "luma", (n) => fmt(n, 1)],
    ["暗部占比 Y < 32", "dark", (n) => pct(n, 1)],
    ["高亮占比 Y > 239", "bright", (n) => pct(n, 1)],
    ["边缘响应", "edge", (n) => fmt(n, 2)],
    ["帧间相似度", "stability", (n) => fmt(n, 4)],
  ]
    .map(
      ([k, key, f]) =>
        `<tr><td>${k}</td>${ab.map((s) => `<td>${f(video(p, s)[key], video(p, s))}</td>`).join("")}</tr>`,
    )
    .join("")}</tbody></table>
  <p class="muted">分数波动只能定位复查帧。光线、调度或构图的有意变化也会改变分数。原始分辨率和时长可能不同，不能将分差完全归因于版本。</p>
  <div class="endrow">${btn("goto:" + p.id, "回放两版 " + icon("play", 15), "primary")}</div>`,
    true,
  );
}

function stat(k, n, text) {
  return `<div class="stat"><div>${k}</div><b>${n}</b><small>${text}</small></div>`;
}
function lab() {
  const best = B.calibrate(pairs),
    max = B.ceiling(pairs) / 1000;
  $("main").innerHTML =
    heading(
      "单帧美学分能判断版本优劣吗？",
      "先看有明确视觉偏好（VQ）的组，再检查加入持平阈值的代价。",
      btn("method", icon("info") + "计算方法", "quiet"),
    ) +
    `<div class="spread filter"><h2>胜负方向 <small>固定取均分较高者</small></h2>${tabs(
      [
        ["cal", "校准集 · 12"],
        ["test", "验证集 · 12"],
        ["all", "全部 · 24"],
      ],
      labSplit,
      "split",
    )}</div>
  ${directionPanel(pairs.filter((p) => labSplit === "all" || p.split === labSplit))}
  <div class="spread filter"><h2>持平阈值实验 <small>恢复所有 VQ 持平样本</small></h2></div>
  <div class="panel tuning">
     <div><h3>持平阈值 <span id="epsilon" class="accent mono">${fmt(threshold)}</span></h3>
     <p class="muted">两片均分之差的绝对值小于或等于阈值时判持平。</p></div>
     <div class="tuner"><div class="spread"><span class="mono">0.000</span><input id="threshold" aria-label="持平阈值" type="range" min="0" max="${max}" step="0.001" value="${threshold}"><span class="mono">${fmt(max)}</span></div>
     <div class="spread">${btn("set:0", "不设容差", "link")}${btn("set:" + best, "复现三分类规则 " + fmt(best), "link")}</div></div>
  </div>
  <div id="metrics"></div>`;
  $("threshold").oninput = (e) => {
    threshold = +e.target.value;
    metrics();
  };
  metrics();
}
function metrics() {
  const steps = B.ceiling(pairs);
  $("epsilon").textContent = fmt(threshold);
  $("threshold").style.setProperty("--fill", (100000 * threshold) / steps + "%");
  const sub = pairs.filter((p) => labSplit === "all" || p.split === labSplit);
  const a = B.assess(sub, threshold),
    zero = B.assess(sub, 0);
  const flat = sub.filter((p) => p.ref.VQ === "same").length;
  const bins = ["基线版", "持平", "对照版"];
  const unlocked = sub.filter((p) => isSeen(p) || getVote(p)?.opened);
  const cases = labFilter === "all" ? sub : unlocked.filter((p) => B.predict(p, threshold) !== p.ref.VQ);
  const trend = Array.from({ length: steps + 1 }, (_, i) => B.assess(sub, i / 1000));
  $("metrics").innerHTML = `<div class="panel stats study">
    ${stat("三分类命中率", pct(a.correct, a.n), a.correct + " / " + a.n + " 组与 VQ 完全一致")}
    ${stat("零阈值命中率", pct(zero.correct, a.n), zero.correct + " / " + a.n + " 组与 VQ 完全一致")}
    ${stat("方向判反", a.reverse + " 组", "零阈值时 " + zero.reverse + " 组 · 双方均有胜负")}
    ${stat("算子判持平", pct(a.ties, a.n), a.ties + " / " + a.n + " 组 · 留意区分能力")}
  </div><p class="muted benchmark-line">全部预测为持平也能命中 ${flat} / ${a.n} 组。当前规则给出 ${a.n - a.ties} 组明确胜负，其中 ${a.correct - a.cells[1][1]} 组与公开视觉偏好相同。</p><div class="cols">
  <section class="panel chart"><h3>阈值变化 <small><i class="dot"></i>命中率　<i class="dot blue"></i>持平率</small></h3>
  <div class="plot"><div class="axisY"><span>100%</span><span>50%</span><span>0%</span></div>
  <svg viewBox="0 0 450 145" preserveAspectRatio="none" aria-label="阈值变化与指标关系">
    ${[4, 72, 140].map((y) => `<path d="M0 ${y}h450" stroke="#3a3b40" stroke-dasharray="4 4"/>`).join("")}
    ${["correct", "ties"].map((k, j) => `<polyline points="${trend.map((v, i) => (i * 450) / steps + "," + (140 - (136 * v[k]) / a.n)).join(" ")}" fill="none" stroke="${j ? "var(--blue)" : "var(--orange)"}" stroke-width="2.3" vector-effect="non-scaling-stroke"/>`).join("")}
    <path d="M${(450000 * threshold) / steps} 0v145" stroke="white" stroke-dasharray="4 3"/></svg><div class="axisX spread mono"><span>0.000</span><span>${fmt(steps / 2000)}</span><span>${fmt(steps / 1000)}</span></div></div></section>
  <section class="panel chart"><h3>混淆矩阵 <small>行是公开参考，列是算子预测</small></h3>
    <div class="matrix"><span>VQ ↓</span>${bins.map((x) => `<span>${x}</span>`).join("")}${a.cells.map((row, i) => `<span>${bins[i]}</span>` + row.map((n, j) => `<b style="background:rgba(${i === j ? "255,131,77" : "141,163,194"},${0.04 + n * 0.115})">${n}</b>`).join("")).join("")}</div>
    </section></div>
  <div class="spread filter"><h2>样本复核 <small>点「查看」会解盲，未提交组将标为复看</small></h2>${tabs(
    [
      ["all", "全部"],
      ["diff", "已揭晓的分歧"],
    ],
    labFilter,
    "labfilter",
  )}</div>
  <div class="panel tablewrap"><table><thead><tr><th>样本</th><th>场景</th><th>绝对分差</th><th>预测与参考</th><th></th></tr></thead><tbody>
    ${cases.map((p) => `<tr><td class="mono">${p.id}</td><td>${p.title}</td><td>${unlocked.includes(p) ? scoreTag(Math.abs(B.diff(p))) : "—"}</td><td>${!unlocked.includes(p) ? "未揭晓" : B.predict(p, threshold) === p.ref.VQ ? '<span class="good">一致</span>' : '<span class="accent">分歧</span>'}</td><td>${btn("case:" + p.id, "查看 " + icon("next", 14), "link")}</td></tr>`).join("")}
  </tbody></table>${cases.length ? "" : '<p class="empty">已揭晓的样本中暂无分歧</p>'}</div>`;
}
function method() {
  modal(
    "计算方法",
    `<h3>01　单帧美学分</h3><p>参考 VBench 的 aesthetic_quality 实现，每条片等距选取含首尾的 16 帧，以 OpenAI CLIP ViT-L/14 提取中心裁切图像特征，L2 归一化后送入 LAION 线性层。帧分除以 10 再取均值。这里使用 OpenCV 解码和抽样，结果不等同于 VBench 官方全帧评测。</p>
  <h3>02　先判断胜负方向</h3><p>排除公开 VQ 持平后，在其余组中比较两版均分的方向。Wilson 区间暂按视频对独立计算。相同提示词跨产品线复用，且选样有目的性，区间仅作描述。提示词等权先算各题命中率，再对有胜负的题取平均。</p><h3>03　把分数转换为偏好</h3><p>当 |分差| ≤ 阈值时预测持平，否则均分高的一方胜。按场景将每类中的两条提示词各分一条到校准和验证，同一提示词的两组不跨集合。在校准集内按 0.001 步长搜索 0 至校准集最大分差向上取整的网格点。0.114 至 0.291 全部同为 5/12，和全猜平相同。三分类规则取最小的并列阈值。该实验只展示退化风险。</p>
  <h3>04　读懂结果</h3><p>基线版为 kling 或 luma，对照版为 kling1.5 或 luma1.6。比较的是算子和原表 VQ 标签的一致性。仅在两者均非持平且胜者相反时计为判反。盲目增加持平会减少判反，同时可能丧失区分能力。</p>
  <p>每个子集只有 6 条提示词。此处用于教学，交互查看验证集后再调整的阈值属于探索结果。不能据此认定模型整体水平。</p>${sources()}`,
  );
}
const blind = (r) => (p) => {
  const v = r.votes[p.id];
  return v && !v.exposed ? v.labels : null;
};
function barReport(fam, reader) {
  const sub = pairs.filter((p) => p.family === fam),
    first = sub[0];
  const rows = ["Overall", "VQ", "MQ", "TA"];
  return `<section class="panel results"><div class="spread"><h2>${fam}</h2><small>${first.base} → ${first.candidate}</small></div>
    <div class="legend"><span><i class="dot"></i>${first.candidate} 胜</span><span><i class="dot gray"></i>持平</span><span><i class="dot blue"></i>${first.base} 胜</span></div>
    ${rows
      .map((k) => {
        const v = B.tally(sub, reader, k);
        return `<div class="resultline"><div class="spread"><strong>${labels[k]}</strong><small>${v.candidate} 胜 · ${v.same} 平 · ${v.base} 负</small><b class="mono">${pct(v.candidate, v.n)}</b></div>
      <div class="track">${["candidate", "same", "base"].map((x) => `<i style="width:${v.n ? (100 * v[x]) / v.n : 0}%"></i>`).join("")}</div></div>`;
      })
      .join("")}
  </section>`;
}
function tieReport(reader, pub) {
  const counts = B.keys.map((k) => B.tally(pairs, reader, k));
  return `<section class="panel results"><h3>持平出现在哪一项？</h3>
 <table><thead><tr><th>维度</th><th>持平 / 有效</th>${
   pub
     ? "<th>持平率</th>"
     : Object.values(tieText)
         .map((x) => "<th>" + x + "</th>")
         .join("")
 }</tr></thead><tbody>
 ${B.keys
   .map(
     (k, i) =>
       `<tr><td>${labels[k]}</td><td>${counts[i].same} / ${counts[i].n}</td>${
         pub
           ? `<td>${pct(counts[i].same, counts[i].n)}</td>`
           : Object.keys(tieText)
               .map(
                 (key) =>
                   `<td>${pairs.filter((p) => reader(p)?.[k] === "same" && (k === "Overall" ? getVote(p).tieKind : getVote(p).subTies?.[k]) === key).length}</td>`,
               )
               .join("")
       }</tr>`,
   )
   .join("")}
 </tbody></table><p class="muted">${pub ? "上游只给出偏好标签，没有持平理由。综合偏好单独记录，各分项持平时仍然可以有综合胜者。" : "只统计已提交的独立记录。分项未填、暂缓、提前看过参考均不计入。"}</p></section>`;
}
function report() {
  const mine = blind(me()),
    pub = (p) => p.ref,
    isPublic = repMode === "public",
    reader = isPublic ? pub : mine;
  const valid = pairs.filter((p) => reader(p)?.Overall);
  const visible = isPublic ? pub : (p) => (getVote(p)?.opened ? mine(p) : null);
  const vs = B.agreement(pairs, [visible, pub]);
  const vsV = B.agreement(pairs, [visible, (p) => ({ Overall: B.predict(p, 0) })]);
  const cross = B.agreement(pairs, db.users.map(blind), repDim);
  const alpha = B.alpha(pairs, db.users.map(blind), repDim);
  const human = repMode === "team";
  $("main").innerHTML =
    heading(
      "评测报告",
      "版本胜率按产品线分别计算，公开参考和本地评审记录独立保存。",
      btn("export", icon("download") + "导出数据", "primary"),
    ) +
    `<div class="spread filter">${tabs(
      [
        ["public", "公开参考"],
        ["mine", "我的盲评"],
        ["team", "多人一致性"],
      ],
      repMode,
      "mode",
    )}${human ? `<select id="repdim" aria-label="选择偏好维度">${B.keys.map((k) => `<option value="${k}" ${k === repDim ? "selected" : ""}>${labels[k]}</option>`).join("")}</select>` : btn("method", icon("info", 16) + "方法说明", "link")}</div>` +
    (human
      ? `<div class="panel stats">${stat("本地评审员", db.users.length, "含尚未提交的评审员")}${stat("重叠样本", cross.overlap + " 组", "至少两人提交该项盲评")}${stat("两两一致率", pct(cross.same, cross.total), cross.same + " / " + cross.total + " 人次组合")}${stat("有分歧的样本", cross.disputed.length + " 组", "含持平与胜负的分歧")}</div>
  <section class="panel results"><h3>Krippendorff’s α　${alpha === null ? "—" : fmt(alpha)}</h3><p class="muted">名义尺度 · 基线胜 / 持平 / 对照胜。排除未配对票，缺少重叠或所有票都属于同一类时无法估计。</p><h3>分歧复核</h3><p class="muted">同一组内所有评审员两两配对，在还原视频身份后比较。仅计两人均已填写的盲评。多名评审的样本贡献更多人次组合。</p>
   ${cross.disputed.map((id) => btn("case:" + id, id + "　" + pairs.find((p) => p.id === id).title + icon("next"), "userrow")).join("") || '<p class="empty">暂无分歧记录</p>'}
   ${btn("user", icon("plus") + "添加或切换评审员", "quiet")}</section>`
      : `<div class="panel stats">${stat("已覆盖样本", valid.length + " / 24", "综合偏好覆盖率 " + pct(valid.length, 24))}
    ${stat("提示词覆盖", new Set(valid.map((p) => p.source)).size + " / 12", "同一场景去重")}
    ${isPublic ? stat("视觉与综合一致", pct(valid.filter((p) => p.ref.VQ === p.ref.Overall).length, valid.length), "包含持平，三分类完全匹配") : stat("与公开综合偏好一致", pct(vs.same, vs.total), vs.same + " / " + vs.total + " 组 · 已揭晓")}
    ${stat("帧美学与综合一致", pct(vsV.same, vsV.total), vsV.same + " / " + vsV.total + (isPublic ? " 组 · 零阈值" : " 组 · 已揭晓 · 零阈值"))}</div>
   <div class="cols">${barReport("Kling", visible)}${barReport("Luma", visible)}</div>
   ${tieReport(reader, isPublic)}<p class="muted">胜率 = 对照版胜出数 ÷ 该项有效组数，分母含持平。${isPublic ? "每条产品线只有 12 组定向选样，仅解释当前样本。" : `版本胜率和对照一致率仅统计已揭晓的独立记录。已排除 ${done() - valid.length} 条复看记录，未填项不计入分母。`}</p>
   ${
     !isPublic
       ? `<section class="panel results"><h3>我的记录</h3>${
           pairs
             .filter(getVote)
             .map((p) =>
               btn(
                 "goto:" + p.id,
                 `<span>${p.id}　${p.title}</span><small>${getVote(p).exposed ? "复看" : "盲评"} · ${fmtChoice(p, getVote(p).labels.Overall)}　${icon("next", 14)}</small>`,
                 "userrow",
               ),
             )
             .join("") || '<p class="empty">尚未提交，完成一组后即可查看个人报告。</p>'
         }</section>`
       : `<div class="spread filter"><h2>从分歧到数据方案</h2><small>点击案例会解盲</small></div>
    <div class="strategies">${[
      [
        "CB-001",
        "低调光与失光",
        "同场景收集侧光、剪影和真实曝光失败片段。标记面部应当可见的时刻，验收时同时统计误删和漏检。",
      ],
      [
        "CB-005",
        "高光与材质",
        "控制机位、色彩和动作，配对丝绸与金属感错误反射。分别复评材质和风格，避免把综合偏好当材质标签。",
      ],
      [
        "CB-009",
        "完整动作与好看的单帧",
        "对进门、穿越、离开分别标时间戳。将中途切镜、折返和瞬移做成近似负例，回归验证事件完成率。",
      ],
    ]
      .map(([id, title, text]) =>
        btn(
          "case:" + id,
          `<img src="${poster(
            video(
              pairs.find((p) => p.id === id),
              "A",
            ),
          )}" alt=""><div class="cardbody"><small class="accent mono">${id}</small><h3>${title}${icon("next")}</h3><p>${text}</p></div>`,
          "sample",
        ),
      )
      .join("")}</div>`
   }`) +
    sources();
  if (human)
    $("repdim").onchange = (e) => {
      repDim = e.target.value;
      report();
    };
}

function exportMenu() {
  const users = db.users.filter((r) => done(r));
  modal(
    "导出数据",
    `<p class="muted">本地保存。所有偏好已还原为原始 CSV 的 A / B 顺序。留空项为 null，持平为 same。</p>
    ${btn("exportdata:mine", "我的标注 · JSONL　" + done() + " 条 " + icon("download"), "userrow", "", done() ? "" : "disabled")}
    ${btn("exportdata:all", "全部评审员标注 · JSONL　" + users.reduce((n, r) => n + done(r), 0) + " 条 " + icon("download"), "userrow", "", users.length ? "" : "disabled")}
    ${btn("exportdata:ref", "公开参考 · CSV　24 组 " + icon("download"), "userrow")}
    ${btn("exportdata:lab", "算子检验结果 · JSON " + icon("download"), "userrow")}
    <p class="muted">JSONL 含评审员代号、备注、模型名与复看状态。导出文件可能揭示版本或偏好，建议盲评完成后再打开。请将这批评测样本与训练数据隔离。</p>`,
  );
}
// Source coordinates persist through randomization, annotations and export.
function exportData(which) {
  if (which === "ref") {
    const a = document.createElement("a");
    a.href = "data/rewardbench.csv";
    a.download = "rewardbench.csv";
    a.click();
  } else if (which === "lab") {
    download(
      "cinebench-calibration.json",
      JSON.stringify(
        {
          target: "VQ",
          threshold,
          legacyThreshold: B.calibrate(pairs),
          direction: B.direction(pairs),
          directionCal: B.direction(pairs.filter((p) => p.split === "cal")),
          directionTest: B.direction(pairs.filter((p) => p.split === "test")),
          cal: B.assess(
            pairs.filter((p) => p.split === "cal"),
            threshold,
          ),
          test: B.assess(
            pairs.filter((p) => p.split === "test"),
            threshold,
          ),
          rows: pairs.map((p) => ({
            id: p.id,
            split: p.split,
            score_A: p.videos.A.aesthetic,
            score_B: p.videos.B.aesthetic,
            temporal_A: B.temporal(p.videos.A),
            temporal_B: B.temporal(p.videos.B),
            pred: B.predict(p, threshold),
            VQ: p.ref.VQ,
          })),
        },
        null,
        2,
      ),
    );
  } else {
    const lines = [];
    for (const r of which === "mine" ? [me()] : db.users) {
      for (const p of pairs) {
        const d = r.votes[p.id];
        if (!d) continue;
        const record = {
          schema: "cinebench.preference.v2",
          rationale: d.rationale,
          confidence: d.confidence,
          fitness: d.fit,
          tieReason: d.tieKind,
          subTies: d.subTies || {},
          reflection: d.reflection || "",
          unsealed: !!d.opened,
          featured: !!d.star,
          id: p.id,
          reviewer: r.name,
          submitted: d.submitted,
          mode: d.exposed ? "previewed" : "blind",
          left_source: r.order[p.id] ? "B" : "A",
          prompt: p.prompt,
          path_A: p.videos.A.path,
          path_B: p.videos.B.path,
          A_model: p.videos.A.model,
          B_model: p.videos.B.model,
          ...Object.fromEntries(B.keys.map((k) => [k, d.labels[k] ?? null])),
          scores: d.scores,
          defects: d.tags,
          note: d.note,
          caption: d.captions,
          seconds: d.stamp,
        };
        lines.push(JSON.stringify(record));
      }
    }
    if (lines.length)
      download("cinebench-" + which + ".jsonl", lines.join("\n") + "\n", "application/x-ndjson");
  }
  modalClose();
}
function dispatch(action, el) {
  const [a, x, y, z] = action.split(":"),
    p = current();
  if (Object.hasOwn(routes, a)) return navigate(a);
  if (a === "goto")
    return navigate(
      "review",
      pairs.findIndex((t) => t.id === x),
    );
  if (a === "prev" || a === "next") return navigate("review", me().at + (a === "prev" ? -1 : 1));
  if (a === "defer" && !getVote(p)) {
    draft(p).deferred = true;
    save();
    say("已暂缓，保留草稿。可到样本库复核。");
  }
  if (a === "continue" || a === "defer") {
    const order = pairs
      .map((_, i) => (me().at + i + (page === "review" ? 1 : 0)) % pairs.length)
      .filter((i) => !getVote(pairs[i]));
    const n = order.find((i) => !deferred(pairs[i])) ?? (a === "continue" ? order[0] : null);
    if (n == null) {
      if (order.length) {
        libraryFilter = "defer";
        group = "all";
        return navigate("library");
      }
      voiceFilter = "all";
      return navigate("voice");
    }
    return navigate("review", n);
  }
  if (["details", "guide", "user", "keys", "case"].includes(a)) controls?.pause();
  switch (a) {
    case "mask":
      return frameMode();
    case "capture":
      draft(p).stamp = +controls.time().toFixed(3);
      $("point").textContent = fmt(draft(p).stamp, 2) + " s";
      save();
      return;
    case "unseal":
      me().votes[x].opened = true;
      save();
      if (page === "review") {
        decision();
        all(".badge").forEach((b, i) =>
          b.insertAdjacentHTML("beforeend", "<span>" + video(p, ab[i]).model + "</span>"),
        );
      } else voice();
      return;
    case "star":
      me().votes[x].star = !me().votes[x].star;
      save();
      return voice();
    case "voicefilter":
      voiceFilter = x;
      return voice();
    case "folio":
      return folio();
    case "principle":
      return principle();
    case "saveprinciple":
      me().principle = $("principle").value.trim();
      save();
      modalClose();
      return voice();
    case "reflect":
      controls?.pause();
      return reflect(pairs.find((p) => p.id === x));
    case "record":
      me().votes[x].reflection = $("reflect").value;
      save();
      modalClose();
      if (page === "voice") voice();
      else say("复盘已保存");
      return;
    case "keys":
      return help();
    case "user":
      return reviewers();
    case "switch":
      db.active = +x;
      repMode = "mine";
      voiceFilter = "all";
      return navigate("review");
    case "close":
      return modalClose();
    case "lang":
      showEN = !showEN;
      $("briefText").textContent = showEN ? p.prompt : p.brief;
      el.textContent = showEN ? "中文简报" : "EN";
      return;
    case "toggle":
      return controls.toggle();
    case "full":
      return controls.full();
    case "rate":
      return controls.speed();
    case "frame":
      return controls.frame(+x);
    case "loop":
      loop = !loop;
      el.classList.toggle("on", loop);
      return;
    case "enlarge":
      return controls.enlarge(x);
    case "vote": {
      if (getVote(p)) return;
      const l = draft(p).labels,
        s = side(p, y);
      if (l[x] === s && x !== "Overall") delete l[x];
      else l[x] = s;
      save();
      decision();
      return;
    }
    case "submit":
      return verdict();
    case "details":
      return details();
    case "guide":
      return guide();
    case "stamp": {
      if (getVote(p)) return;
      const t = +controls.time().toFixed(3);
      draft(p).stamp = t;
      $("stamp").textContent = "证据时间　" + mm(t);
      save();
      return;
    }
    case "tag": {
      if (getVote(p)) return;
      const arr = draft(p).tags[x],
        i = arr.indexOf(y);
      if (i < 0) arr.push(y);
      else arr.splice(i, 1);
      el.classList.toggle("selected", i < 0);
      save();
      return;
    }
    case "score": {
      if (getVote(p)) return;
      const s = draft(p).scores,
        r = (s[x] ??= {});
      if (r[y] === +z) delete r[y];
      else r[y] = +z;
      if (!Object.keys(r).length) delete s[x];
      el.parentNode
        .querySelectorAll("button")
        .forEach((b) => b.classList.toggle("selected", r[y] === +b.textContent));
      save();
      return;
    }
    case "moment": {
      if ($("dialog").open) modalClose();
      if (page !== "review" || current().id !== x)
        navigate(
          "review",
          pairs.findIndex((t) => t.id === x),
        );
      controls.pause();
      controls.seek(+y);
      $("player").scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    case "case":
      return showCase(pairs.find((t) => t.id === x));
    case "filter":
      libraryFilter = x;
      return library();
    case "method":
      return method();
    case "split":
      labSplit = x;
      return lab();
    case "set":
      threshold = +x;
      $("threshold").value = x;
      return metrics();
    case "labfilter":
      labFilter = x;
      return metrics();
    case "mode":
      repMode = x;
      return report();
    case "export":
      return exportMenu();
    case "exportdata":
      return exportData(x);
  }
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-act]");
  if (!b || b.disabled) return;
  if (b.matches("button") && e.detail > 0) b.blur();
  dispatch(b.dataset.act, b);
});
document.addEventListener("keydown", (e) => {
  if ($("dialog").open || page !== "review" || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Escape") return controls.enlarge("");
  if (e.target.matches("textarea,select,input:not([type=range])")) return;
  if (e.target.matches("button") && ["Enter", " "].includes(e.key)) return;
  if (e.target.matches("input") && e.key.startsWith("Arrow")) return;
  const action = {
    " ": "toggle",
    ",": "frame:-1",
    ".": "frame:1",
    ArrowLeft: "prev",
    ArrowRight: "next",
    f: "full",
    F: "full",
    1: "vote:Overall:A",
    2: "vote:Overall:same",
    3: "vote:Overall:B",
    Enter: getVote(current()) ? "continue" : "submit",
  }[e.key];
  if (action) {
    e.preventDefault();
    if (!e.repeat || action.startsWith("frame")) dispatch(action);
  }
});
render();
