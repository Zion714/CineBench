const paths = {
  review: "M3 5h18v14H3z M12 5v14",
  grid: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  sliders:
    "M4 7h6m4 0h6M4 17h10m4 0h2 M14 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M18 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
  chart: "M4 20V9m8 11V4m8 16v-7",
  keyboard: "M2 5h20v14H2z M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8",
  down: "m6 9 6 6 6-6",
  prev: "m15 6-6 6 6 6",
  next: "m9 6 6 6-6 6",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  back: "M20 12H4m6 6-6-6 6-6",
  expand: "M8 4H4v4 M16 4h4v4M8 20H4v-4m12 4h4v-4",
  play: "M6 4 20 12 6 20Z",
  pause: "M6 4h3v16H6zM15 4h3v16h-3z",
  first: "M5 5v14m14-14L9 12l10 7Z",
  last: "M19 5v14M5 5l10 7-10 7Z",
  loop: "M4 11V9a3 3 0 0 1 3-3h12m-3-3 3 3-3 3M20 13v2a3 3 0 0 1-3 3H5m3 3-3-3 3-3",
  text: "M4 6h16M4 12h13M4 18h8",
  note: "M14 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8M10 14l.5-3L19 2.5 21.5 5 13 13.5Z",
  book: "M12 6Q8 3 3 5v14q5-2 9 1 4-3 9-1V5q-5-2-9 1v14",
  enter: "M20 5v10H4m5-5-5 5 5 5",
  close: "m6 6 12 12M6 18 18 6",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  check: "m4 12 5 5 11-11",
  plus: "M12 5v14M5 12h14",
  time: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l4 2",
  external: "M14 4h6v6m0-6L10 14M9 5H4v15h15v-5",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 11v5m0-9v.3",
  focus: "M4 8V4h4m8 0h4v4m0 8v4h-4M8 20H4v-4M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  layers: "M3 7 12 3l9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1",
  eye: "M2 12Q12 -3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
};
const icon = (name, size = 17) =>
  `<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${["play", "pause"].includes(name) ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
const $ = (id) => document.getElementById(id);
const all = (q) => Array.from(document.querySelectorAll(q));
const esc = (x) =>
  String(x ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const btn = (action, label, cls = "", title = "", extra = "") =>
  `<button class="${cls}" data-act="${action}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ""} ${extra}>${label}</button>`;
const ib = (a, i, t, c = "") => btn(a, icon(i), "iconbtn " + c, t);
const chip = (x) => `<span class="chip">${esc(x)}</span>`;
const ab = ["A", "B"],
  choices = ["A", "same", "B"];
const labels = { VQ: "视觉质量", MQ: "运动质量", TA: "文本对齐", Overall: "综合偏好" };
const fmt = (n, d = 3) => Number(n).toFixed(d);
const pct = (i, n) => (n ? ((100 * i) / n).toFixed(1).replace(/\.0$/, "") + "%" : "—");
const two = (n) => String(n).padStart(2, "0");
const mm = (t) =>
  two(Math.floor(t / 60)) + ":" + two(Math.floor(t % 60)) + "." + (Math.floor(t * 10 + 1e-5) % 10);
const nameFor = (p, s) => (s === "same" ? "持平" : p.videos[s]?.model || "—");
const short = (s) => (s === "same" ? "持平" : s || "—");
const poster = (v) => v.path.replace(/\.mp4$/, ".jpg");
const tabs = (items, current, prefix) =>
  `<div class="tabs">${items.map(([k, v]) => btn(prefix + ":" + k, v, k === current ? "selected" : "")).join("")}</div>`;
const scoreTag = (n) => `<span class="mono">${fmt(n, 4)}</span>`;
function download(name, data, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
let toastTimer;
function say(text) {
  clearTimeout(toastTimer);
  $("toast").textContent = text;
  $("toast").classList.add("visible");
  toastTimer = setTimeout(() => $("toast").classList.remove("visible"), 2600);
}
function modal(title, body, wide = false) {
  const d = $("dialog");
  d.className = wide ? "wide" : "";
  d.innerHTML = `<div class="modal-head"><h2>${title}</h2>${ib("close", "close", "关闭")}</div><div class="modal-body">${body}</div>`;
  d.showModal();
  d.scrollTop = 0;
}
const modalClose = () => $("dialog").close();
$("dialog").addEventListener("click", (e) => {
  if (e.target !== $("dialog")) return;
  const box = $("dialog").getBoundingClientRect();
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
    modalClose();
});
