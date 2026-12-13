import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { connectGame, getStatePath, launchBrowser, openGame } from "../dist/playwright.js";
import { serveFixtures } from "./helpers.mjs";

let fixtures;
let browser;

before(async () => {
  fixtures = await serveFixtures();
  browser = await launchBrowser();
});

after(async () => {
  await browser?.close();
  await fixtures?.close();
});

async function open(query = "") {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const game = await openGame(page, fixtures.url(`/test/fixtures/game.html${query}`));
  return { page, game };
}

test("openGame's ready option waits for games that load before accepting input", async () => {
  const page = await browser.newPage();
  const early = await openGame(page, fixtures.url("/test/fixtures/game.html?test&slowload"));
  assert.equal((await early.readState()).ready, false, "hooks appear before the game is ready");
  await early.runActions([{ buttons: ["d"], frames: 30 }]);
  assert.equal((await early.readState()).player.x, 100, "input before ready is ignored");

  const game = await openGame(page, fixtures.url("/test/fixtures/game.html?test&slowload"), {
    ready: (s) => s.ready === true,
  });
  await game.runActions([{ buttons: ["d"], frames: 30 }]);
  assert.equal((await game.readState()).player.x, 160);
  await page.close();
});

test("getStatePath reads dotted paths", () => {
  const state = { player: { pos: [3, 4] }, enemies: [{ hp: 2 }] };
  assert.equal(getStatePath(state, "enemies.0.hp"), 2);
  assert.deepEqual(getStatePath(state, "player.pos"), [3, 4]);
  assert.equal(getStatePath(state, "player.missing.deep"), undefined);
  assert.equal(getStatePath(null, "x"), undefined);
});

test("reads state and detects advanceTime", async () => {
  const { page, game } = await open();
  assert.equal(await game.hasAdvanceTime(), true);
  const state = await game.readState();
  assert.equal(state.mode, "playing");
  assert.deepEqual(state.player, { x: 100, y: 150, grounded: true });
  await page.close();
});

test("input is deterministic: 30 frames of 'd' moves exactly 60 px", async () => {
  const results = [];
  for (let run = 0; run < 2; run += 1) {
    const { page, game } = await open("?test");
    await game.runActions({ steps: [{ buttons: ["d"], frames: 30 }] });
    results.push(await game.readState());
    await page.close();
  }
  assert.equal(results[0].player.x, 160);
  assert.equal(results[0].ticks, 30);
  assert.deepEqual(results[0], results[1]);
});

test("without manual start, real-time frames can sneak in before the first step", async () => {
  // A frame can run between the key press and the first advanceTime() call,
  // so only lower bounds hold here. Manual start (above) makes it exact.
  const { page, game } = await open();
  await game.runActions([{ buttons: ["d"], frames: 30 }]);
  const state = await game.readState();
  assert.ok(state.player.x >= 160, `x was ${state.player.x}`);
  assert.ok(state.ticks >= 30, `ticks was ${state.ticks}`);
  await page.close();
});

test("legacy names and held chords work", async () => {
  const { page, game } = await open("?test");
  await game.runActions([{ buttons: ["left"], frames: 15 }, { buttons: ["right", "space"], frames: 6 }]);
  const state = await game.readState();
  assert.equal(state.player.x, 70 + 12);
  assert.equal(state.player.grounded, false);
  await page.close();
});

test("waitForState can advance game time until a condition holds", async () => {
  const { page, game } = await open("?test");
  await game.runActions([{ buttons: ["space"], frames: 1 }]);
  const landed = await game.waitForState((s) => s.player.grounded, { advanceMs: 50, timeoutMs: 5000 });
  assert.equal(landed.player.y, 150);
  await page.close();
});

test("waitForState times out with the last state in the message", async () => {
  const { page, game } = await open();
  await assert.rejects(
    game.waitForState((s) => s.mode === "won", { timeoutMs: 200 }),
    /condition not met within 200 ms\. Last state: .*"mode":"playing"/,
  );
  await page.close();
});

test("mouse steps click relative to the canvas", async () => {
  const { page, game } = await open();
  await game.runActions([{ buttons: ["left_mouse_button"], mouse_x: 40, mouse_y: 25 }]);
  assert.deepEqual((await game.readState()).lastClick, { x: 40, y: 25 });
  await page.close();
});

test("collects console errors and hands each one out once", async () => {
  const { page, game } = await open();
  await game.runActions([{ buttons: ["x"] }]);
  await page.waitForTimeout(50);
  const problems = game.takeProblems();
  assert.equal(problems.length, 1);
  assert.equal(problems[0].type, "console.error");
  assert.match(problems[0].text, /fixture: X pressed/);
  assert.deepEqual(game.takeProblems(), []);
  assert.equal(game.problems().length, 1);
  await page.close();
});

test("ignoreProblems drops matching errors and expectNoProblems reports the rest", async () => {
  const page = await browser.newPage();
  const quiet = await openGame(page, fixtures.url("/test/fixtures/game.html?test"), {
    ignoreProblems: [/X pressed/],
  });
  await quiet.runActions([{ buttons: ["x"] }]);
  await page.waitForTimeout(50);
  assert.deepEqual(quiet.problems(), []);
  quiet.expectNoProblems();

  const loud = await openGame(page, fixtures.url("/test/fixtures/game.html?test"), { ignoreProblems: ["unrelated"] });
  await loud.runActions([{ buttons: ["x"] }]);
  await page.waitForTimeout(50);
  assert.throws(() => loud.expectNoProblems(), /1 problem\(s\):\n  console\.error: fixture: X pressed/);
  await page.close();
});

test("traceActions records the state after every step", async () => {
  const { page, game } = await open("?test");
  const trace = await game.traceActions([
    { buttons: ["d"], frames: 10 },
    { buttons: [], frames: 5 },
    { buttons: ["d"], frames: 20 },
  ]);
  assert.deepEqual(
    trace.map((entry) => [entry.step, entry.frame, entry.state.player.x]),
    [
      [0, 10, 120],
      [1, 15, 120],
      [2, 35, 160],
    ],
  );
  assert.deepEqual(trace[2].input.buttons, ["d"]);
  await page.close();
});

test("screenshot captures the canvas", async () => {
  const { page, game } = await open();
  const png = await game.screenshot();
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.equal(png.readUInt32BE(16), 400);
  await page.close();
});

test("clear errors when the page has no hooks", async () => {
  const page = await browser.newPage();
  const game = connectGame(page);
  await page.setContent("<p>not a game</p>");
  assert.equal(await game.hasAdvanceTime(), false);
  await assert.rejects(game.readState(), /render_game_to_text is not defined/);
  await page.close();
});
