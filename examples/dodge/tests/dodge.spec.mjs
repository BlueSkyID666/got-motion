import { expect, test } from "web-game-harness/test";

// Every test gets `game`: the page at /?test, opened, ready, and failed
// automatically if it logs an error. Time only moves when the test moves it.

const start = { buttons: ["space"], frames: 1 };

test("starts on the title screen and Space starts a run", async ({ game }) => {
  expect((await game.readState()).mode).toBe("title");
  await game.runActions([start]);
  const state = await game.readState();
  expect(state.mode).toBe("playing");
  expect(state.score).toBe(0);
});

test("arrow keys move the player at 160 px/s and stop at the walls", async ({ game }) => {
  await game.runActions([start, { buttons: ["left"], frames: 30 }]);
  expect((await game.readState()).player.x).toBeCloseTo(160 - 80, 1);

  await game.runActions([{ buttons: ["right"], frames: 60 }]);
  expect((await game.readState()).player.x).toBeCloseTo(80 + 160, 1);

  await game.runActions([{ buttons: ["d"], frames: 120 }]);
  expect((await game.readState()).player.x).toBe(320 - 12);
});

test("blocks that fall past the bottom score a point each", async ({ game }) => {
  const trace = await game.traceActions([start, { buttons: ["left"], frames: 40 }, { buttons: [], frames: 300 }]);
  const scores = trace.map((entry) => entry.state.score);
  expect(scores).toEqual([0, 0, 5]);
  expect(trace.at(-1).state.mode).toBe("playing");
});

test("touching a block ends the run, and Space restarts it keeping the best score", async ({ game }) => {
  await game.runActions([start]);
  const over = await game.waitForState((s) => s.mode === "gameover", { advanceMs: 100, timeoutMs: 30_000 });
  expect(over.score).toBeGreaterThan(0);
  expect(over.best).toBe(over.score);

  await game.runActions([start]);
  const again = await game.readState();
  expect(again).toMatchObject({ mode: "playing", score: 0, best: over.best });
  expect(again.blocks).toEqual([]);
});

test("the same inputs give the same run", async ({ game, page }) => {
  const script = [start, { buttons: ["right"], frames: 25 }, { buttons: [], frames: 200 }, { buttons: ["left"], frames: 50 }];
  const first = await game.traceActions(script);

  await page.reload();
  await game.waitForHooks();
  const second = await game.traceActions(script);

  expect(second.map((entry) => entry.state)).toEqual(first.map((entry) => entry.state));
});

test("the canvas shows the game", async ({ game }, testInfo) => {
  await game.runActions([start, { buttons: [], frames: 120 }]);
  const png = await game.screenshot();
  await testInfo.attach("playing.png", { body: png, contentType: "image/png" });
  expect(png.byteLength).toBeGreaterThan(1000);
});
