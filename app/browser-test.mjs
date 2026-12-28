import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const source = JSON.parse(readFileSync("data.json", "utf8"));
const capture = process.argv.includes("--screenshots");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  p.setDefaultTimeout(4500);
  p.on("pageerror", (e) => {
    console.error(e);
    process.exitCode = 1;
  });
  await p.route(/^https?:/, (route) => route.abort());
  await p.goto(
    pathToFileURL(resolve(process.env.TEST_BUILD || "dist/index.html")).href,
  );
  const snap = async (name) => {
    if (capture) {
      await p.mouse.move(1, 1);
      await p.waitForTimeout(150);
      await p.screenshot({
        path: "../docs/images/" + name + ".png",
        fullPage: true,
      });
    }
  };
  await p.waitForSelector("#summary strong");
  await snap("map");
  for (const area of ["", ...Object.keys(source.outlines)]) {
    await p.selectOption("#borough", area);
    await p.click("#sites");
    await p.waitForSelector(".site-pin");
    await p.waitForSelector(".road-name");
    assert((await p.locator(".leaflet-overlay-pane path").count()) > 20);
    const text = await p.innerText("#site-status");
    assert(!text.includes("unavailable"));
    if (!area) {
      await snap("streets");
      const pin = p.locator(".site-pin.multiple").first();
      await pin.dispatchEvent("click");
      await p.waitForSelector(".site-info");
    }
    await p.click("#sites");
    await p.waitForSelector(".borough-label", { state: "attached" });
  }
  await p.click("#reset");
  console.log("Offline street examples passed");
  await p.click('.borough-label[data-id="Manhattan"] div');
  assert.equal(await p.innerText("#place"), "Manhattan");
  await p.click("#reset");
  assert.equal(await p.locator(".borough-label").count(), 5);
  await p.click("#areas");
  await p.selectOption("#metric", "affected");
  await snap("neighborhoods");
  await p.click("#reset");
  await p.click("#report");
  await snap("report");
  if (capture)
    await p
      .locator("#story section")
      .nth(1)
      .screenshot({ path: "../docs/images/time.png" });
  await p.click("#back");
  await p.click("#boros");
  await p.selectOption("#metric", "share");
  const first = source.sensitivity.find(
    (d) => d.year === 0 && d.method === "resolved" && d.share_rank === 1,
  );
  const values = await p.locator(".borough-label").allTextContents();
  assert(
    values.some(
      (s) =>
        s.includes(first.place) &&
        s.includes((first.share * 100).toFixed(1) + "%"),
    ),
  );
  await snap("boroughs");
  await p.selectOption("#borough", first.place);
  await p.click("#reset");
  await p.selectOption("#year", "2023");
  await p.click("#areas");
  await p.click("#all");
  await p.fill("#search", "East Flatbush-Rugby");
  await p.click("#results .row:first-child");
  assert.equal(await p.innerText("#place"), "East Flatbush-Rugby");
  const area = source.rows.find((r) => r.year === 2023 && r.nta === "BK1703");
  assert.equal(
    await p.innerText("#summary strong"),
    area.crashes.toLocaleString("en-US"),
  );
  await p.click("#reset");
  const zoomLevel = async () =>
    Number(await p.getAttribute("#canvas", "data-zoom"));
  const base = await zoomLevel();
  await p.click("#plus");
  await p.waitForFunction(
    (value) => Number(document.querySelector("#canvas").dataset.zoom) > value,
    base,
  );
  await p.click("#fit");
  await p.waitForFunction(
    (value) => Number(document.querySelector("#canvas").dataset.zoom) === value,
    base,
  );
  await p.mouse.move(830, 520);
  await p.mouse.wheel(0, -170);
  await p.waitForFunction(
    (value) => Number(document.querySelector("#canvas").dataset.zoom) > value,
    base,
  );
  await p.click("#fit");
  await p.click(".zoom [aria-pressed]");
  assert.equal(
    await p.getAttribute(".zoom [aria-pressed]", "aria-pressed"),
    "false",
  );
  await p.click(".zoom [aria-pressed]");
  await p.click("#methods");
  await p.keyboard.press("Escape");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(260);
  await snap("mobile");
  assert(await p.evaluate(() => document.documentElement.scrollWidth === 390));
  await p.setViewportSize({ width: 1150, height: 860 });
  // Exercise actual multitouch events, independently of the on-screen controls.
  const touch = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await touch.route(/^https?:/, (route) => route.abort());
  await touch.goto(
    pathToFileURL(resolve(process.env.TEST_BUILD || "dist/index.html")).href,
  );
  await touch.waitForSelector("#canvas[data-zoom]");
  const beforePinch = Number(await touch.getAttribute("#canvas", "data-zoom"));
  const session = await touch.context().newCDPSession(touch);
  const gesture = async (type, radius) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: radius
        ? [
            { x: 195 - radius, y: 500, id: 1 },
            { x: 195 + radius, y: 500, id: 2 },
          ]
        : [],
    });
  await gesture("touchStart", 35);
  for (const r of [48, 62, 83, 97]) {
    await gesture("touchMove", r);
    await touch.waitForTimeout(55);
  }
  await gesture("touchEnd", 0);
  await touch.waitForFunction(
    (base) => Number(document.querySelector("#canvas").dataset.zoom) > base,
    beforePinch,
    { timeout: 4000 },
  );
  console.log("Pinch zoom passed");
  await touch.click("#reset");
  await touch.tap("#sites");
  await touch.waitForSelector(".site-pin");
  if (capture)
    await touch.screenshot({ path: "../docs/images/mobile-streets.png" });
  await touch.close();
  const places = Object.keys(source.outlines);
  for (const year of ["", "2023", "2024", "2025"]) {
    await p.selectOption("#year", year);
    for (const measure of ["crashes", "affected", "share"]) {
      await p.selectOption("#metric", measure);
      await p.selectOption("#borough", "");
      await p.click("#boros");
      console.log(year || "All years", measure);
      for (const b of places) {
        const xy = await p.evaluate((name) => {
          const element = document.querySelector(
            '#canvas path[data-id="' + name + '"]',
          );
          const rect = element.getBoundingClientRect();
          for (let y = Math.ceil(rect.y) + 10; y < rect.bottom; y += 8)
            for (let x = Math.ceil(rect.x) + 10; x < rect.right; x += 8) {
              if (
                [
                  [0, 0],
                  [2, 2],
                  [-2, -2],
                  [2, -2],
                  [-2, 2],
                ].every(
                  ([dx, dy]) =>
                    document.elementFromPoint(x + dx, y + dy) === element,
                )
              )
                return [x, y];
            }
        }, b);
        assert(xy, b);
        await p.mouse.move(...xy);
        await p.waitForFunction(
          (name) =>
            Array.from(document.querySelectorAll("#tip b")).some(
              (el) => el.textContent === name,
            ),
          b,
        );
      }

      for (const b of ["", ...places]) {
        await p.selectOption("#borough", b);
        const rows = source.rows.filter(
          (r) => (!year || r.year === Number(year)) && (!b || r.borough === b),
        );
        const total = (key) => rows.reduce((n, r) => n + r[key], 0);
        const expected =
          measure === "share"
            ? ((total("affected") * 100) / total("crashes")).toFixed(1) + "%"
            : total(measure).toLocaleString("en-US");
        assert.equal(await p.innerText("#summary strong"), expected);
        assert.equal(await p.locator(".borough-label").count(), b ? 1 : 5);
        await p.click("#report");
        const description = await p.innerText("#story > p");
        for (const key of ["crashes", "affected", "injured", "killed"])
          assert(description.includes(total(key).toLocaleString("en-US")));
        assert.doesNotMatch(
          await p.innerText("#story"),
          /NaN|undefined|Infinity/,
        );
        await p.click("#back");
      }
    }
  }
  await p.click("#reset");
  await p.click("#areas");
  const point = await p.evaluate((areas) => {
    for (let x = 500; x < 1050; x += 10)
      for (let y = 200; y < 740; y += 10) {
        const id = document.elementFromPoint(x, y)?.dataset.id;
        if (areas[id]?.residential) return [x, y, areas[id].name];
      }
  }, source.areas);
  await p.mouse.click(point[0], point[1]);
  assert.equal(await p.innerText("#place"), point[2]);
  console.log(
    "Passed map interactions, offline rendering and 72 report combinations.",
  );
} finally {
  await browser.close();
}
