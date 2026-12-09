// End-to-end multiplayer test in real browsers: node --test test/e2e.test.mjs
// Uses playwright-core with an installed Chrome or Edge (PW_CHANNEL=chrome|msedge),
// so no browser download is needed. Skips if neither is available.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRelay } from "../relay.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
let chromium;
try { ({ chromium } = await import("playwright-core")); } catch { /* not installed */ }

let relay;
let base;
let browser;

async function launch() {
  const channels = process.env.PW_CHANNEL ? [process.env.PW_CHANNEL] : ["chrome", "msedge"];
  for (const channel of channels) {
    try { return await chromium.launch({ channel, headless: true }); } catch { /* try next */ }
  }
  return null;
}

before(async () => {
  relay = createRelay({ staticDir: root, rejoinMs: 20_000 });
  base = `http://127.0.0.1:${await relay.listen(0)}/`;
  if (chromium) browser = await launch();
});
after(async () => {
  if (browser) await browser.close();
  await relay.close();
});

async function player(name) {
  const context = await browser.newContext({ locale: "en-US", viewport: { width: 1200, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  return { name, context, page, errors };
}

async function enterName(page, name) {
  await page.locator("#mp-name-input").fill(name);
  await page.locator("#mp-name-form button[type=submit]").click();
}

const visible = (page, sel, timeout = 10_000) => page.locator(sel).first().waitFor({ state: "visible", timeout });

/** Place a pin somewhere on the map and confirm it. */
async function guess(p, x = 600, y = 400) {
  await visible(p.page, "#confirm-btn");
  await p.page.locator("#map").click({ position: { x, y } });
  await p.page.locator("#confirm-btn").click();
}

test("two players: lobby, synchronised rounds, reconnect, final ranking, rematch, host leaving", { timeout: 120_000 }, async (t) => {
  if (!browser) { t.skip("no Chrome/Edge available for playwright-core"); return; }

  const anna = await player("Anna");
  const ben = await player("Ben");

  // Host creates a room.
  await anna.page.goto(base);
  await anna.page.locator("#mp-btn").click();
  await enterName(anna.page, "Anna");
  await visible(anna.page, "#mp-lobby");
  const code = (await anna.page.locator("#mp-code").textContent()).trim();
  assert.match(code, /^[A-Z2-9]{6}$/);
  const link = await anna.page.locator("#mp-link").inputValue();
  assert.ok(link.endsWith(`#room=${code}`));
  assert.equal(await anna.page.locator("#mp-start").isDisabled(), true);

  // Guest opens the invite link.
  await ben.page.goto(link);
  await enterName(ben.page, "Ben");
  await visible(ben.page, "#mp-lobby");
  await anna.page.locator("#mp-players li").nth(1).waitFor();
  assert.equal(await anna.page.locator("#mp-players li").count(), 2);
  assert.equal(await ben.page.locator("#mp-start").isHidden(), true);

  // Host picks 5 rounds; the guest sees the settings read-only.
  await anna.page.locator('[data-mp-setting="rounds"] button[data-value="5"]').click();
  await anna.page.locator('[data-mp-setting="timer"] button[data-value="60"]').click();
  await ben.page.waitForFunction(() => document.getElementById("mp-settings-summary").textContent.includes("5 rounds"));

  await anna.page.locator("#mp-start").click();

  // A third player can't join a running game.
  const late = await player("Late");
  await late.page.goto(link);
  await enterName(late.page, "Late");
  await visible(late.page, "#mp-message");
  assert.match(await late.page.locator("#mp-message-text").textContent(), /already started/);
  await late.context.close();

  for (let round = 0; round < 5; round++) {
    await visible(anna.page, "#confirm-btn");
    await visible(ben.page, "#confirm-btn");
    const cityA = await anna.page.locator("#target-name").textContent();
    const cityB = await ben.page.locator("#target-name").textContent();
    assert.equal(cityA, cityB, "both players get the same city");
    assert.equal(await anna.page.locator("#round-label").textContent(), `${round + 1} / 5`);

    if (round === 1) {
      // Guest reloads mid-round and gets back into the running game.
      await ben.page.reload();
      await visible(ben.page, "#confirm-btn", 15_000);
      assert.equal(await ben.page.locator("#target-name").textContent(), cityA);
    }

    await guess(anna, 500, 350);
    // The host waits for the guest, with a tick for its own answer.
    await visible(anna.page, "#mp-ticks .tick.done");
    assert.equal(await anna.page.locator("#mp-board").isHidden(), true);
    await guess(ben, 700, 420);

    await visible(anna.page, "#mp-board");
    await visible(ben.page, "#mp-board");
    assert.equal(await anna.page.locator("#mp-board-rows tr").count(), 2);
    assert.equal(await anna.page.locator("#map .marker.pin").count(), 2);
    await visible(ben.page, "#hint");
    assert.match(await ben.page.locator("#hint").textContent(), /Waiting for Anna/);
    assert.equal(await ben.page.locator("#mp-next").isHidden(), true);
    await anna.page.locator("#mp-next").click();
  }

  // Final ranking on both screens; totals agree.
  await visible(anna.page, "#mp-final");
  await visible(ben.page, "#mp-final");
  assert.equal(await anna.page.locator("#mp-podium li").count(), 2);
  assert.equal(await anna.page.locator("#mp-final-head th").count(), 4);
  assert.equal(await anna.page.locator("#mp-final-rows tr").count(), 6);
  const totals = (p) => p.locator("#mp-final-rows tr.total-row").textContent();
  assert.equal(await totals(anna.page), await totals(ben.page));
  assert.equal(await ben.page.locator("#mp-rematch").isHidden(), true);

  // Rematch: everyone goes straight into a new game.
  await anna.page.locator("#mp-rematch").click();
  await visible(ben.page, "#confirm-btn");
  assert.equal(await ben.page.locator("#round-label").textContent(), "1 / 5");

  // Host quits: the game ends for the guest with a message.
  await visible(anna.page, "#quit-btn");
  await anna.page.locator("#quit-btn").click();
  await visible(ben.page, "#mp-message");
  assert.match(await ben.page.locator("#mp-message-text").textContent(), /host left/i);

  assert.deepEqual([...anna.errors, ...ben.errors], []);
  await anna.context.close();
  await ben.context.close();
});

test("two players: Countries mode", { timeout: 90_000 }, async (t) => {
  if (!browser) { t.skip("no Chrome/Edge available for playwright-core"); return; }
  const anna = await player("Anna");
  const ben = await player("Ben");

  await anna.page.goto(base);
  await anna.page.locator("#mp-btn").click();
  await enterName(anna.page, "Anna");
  await visible(anna.page, "#mp-lobby");
  await ben.page.goto(await anna.page.locator("#mp-link").inputValue());
  await enterName(ben.page, "Ben");
  await visible(ben.page, "#mp-lobby");

  // Countries hides the city pool and the hint; the guest sees the mode.
  await anna.page.locator('[data-mp-setting="game"] button[data-value="countries"]').click();
  await anna.page.locator('[data-mp-setting="rounds"] button[data-value="5"]').click();
  assert.equal(await anna.page.locator("#mp-pool-field").isHidden(), true);
  assert.equal(await anna.page.locator("#mp-show-country-toggle").isHidden(), true);
  await ben.page.waitForFunction(() => /^Countries · 5 rounds · \d+ s per country$/.test(document.getElementById("mp-settings-summary").textContent));

  await anna.page.locator("#mp-players li").nth(1).waitFor();
  await anna.page.locator("#mp-start").click();
  for (let round = 0; round < 5; round++) {
    await visible(anna.page, "#confirm-btn");
    await visible(ben.page, "#confirm-btn");
    const a = await anna.page.locator("#target-name").textContent();
    assert.equal(await ben.page.locator("#target-name").textContent(), a, "both players get the same country");
    assert.equal(await anna.page.locator("#target-country").textContent(), "");
    await guess(anna, 500, 350);
    await guess(ben, 700, 420);
    await visible(anna.page, "#mp-board");
    await visible(ben.page, "#mp-board");
    // The country is outlined for everyone; host and guest agree on the scores.
    assert.equal(await anna.page.locator("#map .target-country").count(), 1);
    assert.equal(await ben.page.locator("#map .target-country").count(), 1);
    assert.equal(await anna.page.locator("#mp-board-rows").textContent(), await ben.page.locator("#mp-board-rows").textContent());
    assert.match(await anna.page.locator("#mp-board-title").textContent(), new RegExp(a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    await anna.page.locator("#mp-next").click();
  }
  await visible(ben.page, "#mp-final");
  assert.equal(await ben.page.locator("#mp-final-head th").nth(1).textContent(), "Country");
  assert.deepEqual([...anna.errors, ...ben.errors], []);
  await anna.context.close();
  await ben.context.close();
});

test("invalid room and single-player still work", { timeout: 60_000 }, async (t) => {
  if (!browser) { t.skip("no Chrome/Edge available for playwright-core"); return; }
  const p = await player("Solo");
  await p.page.goto(`${base}#room=ZZZZZZ`);
  await enterName(p.page, "Solo");
  await visible(p.page, "#mp-message");
  assert.match(await p.page.locator("#mp-message-text").textContent(), /doesn't exist/);
  await p.page.locator("#mp-message-back").click();
  await visible(p.page, "#main-menu");
  assert.equal(new URL(p.page.url()).hash, "");

  // Single-player round still scores locally.
  await p.page.locator("#start-btn").click();
  await guess(p);
  await visible(p.page, "#result");
  assert.match(await p.page.locator("#result-points").textContent(), /^\+\d/);

  // Single-player Countries mode: country prompt, outline after the guess.
  await p.page.locator("#quit-btn").click();
  await p.page.locator("#options-btn").click();
  await p.page.locator('[data-setting="game"] button[data-value="countries"]').click();
  await p.page.locator("#options-done").click();
  assert.match(await p.page.locator("#settings-summary").textContent(), /^Countries · /);
  await p.page.locator("#start-btn").click();
  await guess(p);
  await visible(p.page, "#result");
  assert.equal(await p.page.locator("#map .target-country").count(), 1);
  assert.deepEqual(p.errors, []);
  await p.context.close();
});
