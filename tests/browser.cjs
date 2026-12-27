// Requires Playwright and local Chrome. Test data live only in a disposable, offline browser context.
const { chromium } = require("playwright"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const { pathToFileURL } = require("node:url"),
  path = require("node:path");
const url = pathToFileURL(path.join(__dirname, "../index.html")).href;
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({
      offline: true,
      acceptDownloads: true,
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const click = (action) =>
      page
        .locator('[data-act="' + action + '"]')
        .first()
        .click();
    const fetchOutput = async (action) => {
      const received = page.waitForEvent("download");
      await click(action);
      const file = await (await received).path();
      return fs.readFileSync(file, "utf8");
    };
    const ready = () =>
      page.waitForFunction(
        () =>
          document.querySelectorAll("video").length === 2 &&
          Array.from(document.querySelectorAll("video")).every((v) => v.readyState >= 2 && !v.seeking),
      );
    await page.goto(url);
    await click("voice");
    assert.equal(await page.locator(".folios article").count(), 0);
    assert.equal(await page.locator('[data-act="folio"]').isEnabled(), false);
    await click("review");
    await ready();
    assert.equal(await page.locator(".badge span").count(), 0);
    await click("defer");
    await click("library");
    await click("filter:defer");
    assert.equal(await page.locator(".cards .sample").count(), 1);
    await click("goto:CB-001");
    await click("mask");
    await click("rate");
    assert.equal(await page.locator("#mask").innerText(), "1:1");
    await click("mask");
    await click("mask");
    for (let i = 0; i < 3; i++) await click("rate");
    for (let i = 0; i < 24; i++) {
      await ready();
      assert.equal(
        await page.locator(".titleline .code").textContent(),
        "CB-" + String(i + 1).padStart(3, "0"),
      );
      await click("toggle");
      await page.waitForFunction(() =>
        Array.from(document.querySelectorAll("video")).every((v) => v.currentTime > 0.12),
      );
      await click("toggle");
      await page.locator("#scrub").evaluate((e) => {
        e.value = "2.3";
        e.dispatchEvent(new Event("input"));
      });
      await ready();
      await click("frame:1");
      await ready();
      await click("vote:Overall:" + (i % 2 ? "A" : "same"));
      await click("vote:VQ:same");
      await click("submit");
      if (i === 0) {
        await page.locator("#verdict [type=submit]").click();
        assert.ok(await page.locator("#verdict").isVisible());
        await page.check("#prior");
      }
      await page.fill("#reason", "<test> " + i);
      await page.selectOption("#fitA", "yes");
      await page.selectOption("#fitB", "yes");
      await page.selectOption("#confidence", "2");
      await page.selectOption("#whyVQ", "trade");
      if (i % 2 === 0) await page.selectOption("#tieKind", "both");
      await page.locator("#verdict [type=submit]").click();
      await page.waitForSelector("#decision .reveal");
      assert.equal(await page.locator(".badge span").count(), 0);
      await click("continue");
    }
    assert.equal(await page.locator(".folios article").count(), 24);
    await click("unseal:CB-001");
    await click("star:CB-001");
    await click("reflect:CB-001");
    await page.fill("#reflect", "review-text");
    await click("record:CB-001");
    await click("principle");
    await page.fill("#principle", "opening-text");
    await click("saveprinciple");
    const html = await fetchOutput("folio");
    assert.ok(
      html.includes("opening-text") &&
        html.includes("review-text") &&
        html.includes("&lt;test&gt; 0") &&
        !html.includes("CB-002"),
    );
    assert.equal((html.match(/data:image\/jpeg;base64,/g) || []).length, 2);
    await click("report");
    await click("mode:mine");
    assert.ok((await page.locator(".stats").innerText()).includes("0 / 0 组 · 已揭晓"));
    assert.equal(await page.locator(".resultline").filter({ hasText: "0 胜 · 0 平 · 0 负" }).count(), 8);
    await click("export");
    const rows = (await fetchOutput("exportdata:mine")).trim().split("\n").map(JSON.parse);
    assert.equal(rows.length, 24);
    assert.equal(rows.filter((r) => r.mode === "blind").length, 23);
    assert.equal(rows.filter((r) => r.unsealed).length, 1);
    assert.ok(rows.every((r) => r.seconds > 2.3 && r.subTies.VQ === "trade"));
    assert.ok(rows.filter((r, i) => i % 2).every((r) => r.Overall === r.left_source));
    await page.reload();
    await click("voice");
    assert.equal(await page.locator(".folios article").count(), 24);
    await page.setViewportSize({ width: 390, height: 844 });
    for (const tab of ["review", "library", "voice", "lab", "report"]) {
      await click(tab);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390, tab);
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS · offline playback of 48 videos, 24 decisions, disclosure, portfolio, source coordinates and mobile width",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
