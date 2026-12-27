const { chromium } = require("playwright"),
  fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const root = path.resolve(__dirname, "..");
const dest = (f) => path.join(root, f);
const metrics = JSON.parse(fs.readFileSync(dest("data/metrics.json")));
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage();
    await page.route("**/*", async (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== "http://cinebench.local") return r.abort();
      if (u.pathname === "/") return r.fulfill({ contentType: "text/html", body: "<body></body>" });
      const f = u.pathname.slice(1);
      if (!metrics[f]) return r.abort();
      return r.fulfill({ path: dest(f), contentType: "video/mp4" });
    });
    await page.goto("http://cinebench.local/");
    const result = {};
    for (const [file, v] of Object.entries(metrics)) {
      result[file] = await page.evaluate(
        async ([file, v]) => {
          const clip = document.createElement("video");
          clip.muted = true;
          const event = (name) =>
            new Promise((res, rej) => {
              clip.onerror = () => rej(Error("media"));
              clip["on" + name] = res;
            });
          const url = URL.createObjectURL(await (await fetch(file)).blob());
          const ready = event("loadeddata");
          clip.src = url;
          await ready;
          const c = document.createElement("canvas");
          c.width = 512;
          c.height = Math.round((c.width * v.height) / v.width);
          const ctx = c.getContext("2d");
          const out = [];
          for (const i of v.sample_indices) {
            const wait = event("seeked");
            clip.currentTime = (i + 0.4) / v.fps;
            await wait;
            ctx.drawImage(clip, 0, 0, c.width, c.height);
            out.push(c.toDataURL("image/jpeg", 0.82).split(",")[1]);
          }
          clip.removeAttribute("src");
          clip.load();
          URL.revokeObjectURL(url);
          return out;
        },
        [file, v],
      );
      assert.equal(result[file].length, 16);
      if (Object.keys(result).length % 8 === 0) console.log(Object.keys(result).length);
    }
    fs.writeFileSync(dest("data/stills.js"), "window.STILLS=" + JSON.stringify(result) + ";\n");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
