// Headless smoke test for the campaign: start the first route from the title
// menu and drive the marble, stepping the game only through advanceTime so
// the run is deterministic. Run with `npm run test:smoke:campaign` after
// `npm run build`.

import { launchBrowser, openGame, startServer } from "web-game-harness/playwright";

const PORT = process.env.SMOKE_PORT ? Number(process.env.SMOKE_PORT) : 4187;
const URL = `http://127.0.0.1:${PORT}/`;

const results = [];
async function step(name, fn) {
  process.stdout.write(`  → ${name} ... `);
  try {
    await fn();
    results.push({ name, ok: true });
    console.log("PASS");
  } catch (error) {
    results.push({ name, ok: false });
    console.log(`FAIL\n      ${error?.message ?? error}`);
    throw error;
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

let server;
let browser;
let exitCode = 0;
try {
  server = await startServer({
    command: "npx",
    args: ["vite", "preview", "--port", String(PORT), "--host", "127.0.0.1", "--strictPort"],
    url: URL,
  });
  browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

  console.log("\nRunning campaign smoke steps:");
  let game;

  await step("game finishes loading and reports ready", async () => {
    // The game exposes its hooks before Rapier and the first level have
    // loaded, and ignores input until then.
    game = await openGame(page, URL, { ready: (s) => s.ready === true });
    const state = await game.readState();
    assert(state.mode === "title", `expected title, got ${state.mode}`);
  });

  await step("every main-menu entry is visible at 1280x720", async () => {
    // Regression guard: the title layout used to reserve space for a hidden
    // banner, pushing Settings and Quit off-screen on 720p and 768p laptops.
    await page.waitForSelector(".campaign-main-menu [data-action]");
    // The shell animates its gap for 180 ms when the menu opens; let it settle.
    await page
      .waitForFunction(() => document.documentElement.scrollHeight <= window.innerHeight, null, { timeout: 2000 })
      .catch(() => {});
    const layout = await page.evaluate(() => {
      const panel = document.querySelector(".campaign-panel").getBoundingClientRect();
      const limit = Math.min(panel.bottom, window.innerHeight);
      const items = [...document.querySelectorAll(".campaign-main-menu [data-action]")];
      return {
        count: items.length,
        offscreen: items
          .filter((item) => item.getBoundingClientRect().bottom > limit)
          .map((item) => item.dataset.action),
        pageHeight: document.documentElement.scrollHeight,
      };
    });
    assert(layout.count >= 7, `expected at least 7 menu entries, found ${layout.count}`);
    assert(layout.offscreen.length === 0, `menu entries cut off: ${layout.offscreen.join(", ")}`);
    assert(layout.pageHeight <= 720, `page is ${layout.pageHeight}px tall in a 720px window`);
  });

  await step("Enter, Enter launches the first route (game time only)", async () => {
    await game.runActions([{ buttons: ["enter"] }, { frames: 10 }, { buttons: ["enter"] }, { frames: 10 }]);
    const state = await game.readState();
    assert(state.mode === "playing", `expected playing, got ${state.mode}`);
    assert(state.level?.id === "bounce-foundry", `expected bounce-foundry, got ${state.level?.id}`);
  });

  await step("countdown holds the clock at zero, then releases it", async () => {
    const staged = await game.readState();
    assert(staged.run.timeMs === 0, `clock should be frozen during the countdown, got ${staged.run.timeMs}`);
    const live = await game.waitForState((s) => s.run.timeMs > 0, { advanceMs: 100, timeoutMs: 10_000 });
    assert(live.mode === "playing", `expected playing after countdown, got ${live.mode}`);
  });

  await step("holding W rolls the marble forward", async () => {
    const before = (await game.readState()).player;
    await game.runActions([{ buttons: ["w"], frames: 60 }]);
    const after = (await game.readState()).player;
    // Measured: about 1.5 units and speed 2.4 after one second from a standstill.
    assert(after.z - before.z > 1, `marble moved only ${(after.z - before.z).toFixed(3)} units forward`);
    assert(after.speed > 1.5, `expected the marble to be rolling, got speed ${after.speed}`);
  });

  await step("Esc pauses the run and freezes the clock", async () => {
    await game.runActions([{ buttons: ["escape"] }, { frames: 2 }]);
    const paused = await game.readState();
    assert(paused.mode === "pause", `expected pause, got ${paused.mode}`);
    await game.advanceFrames(60);
    const later = await game.readState();
    assert(later.run.timeMs === paused.run.timeMs, "clock advanced while paused");
  });

  await step("the same inputs give the same result, whatever real time passes", async () => {
    const script = [
      { buttons: ["w"], frames: 90 },
      { buttons: ["w", "d"], frames: 30 },
      { buttons: ["space"], frames: 2 },
      { frames: 30 },
    ];
    const finals = [];
    for (const realDelayMs of [0, 400]) {
      const replayPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const replay = await openGame(replayPage, URL, { ready: (s) => s.ready === true });
      await replay.runActions([{ buttons: ["enter"] }, { frames: 10 }, { buttons: ["enter"] }, { frames: 10 }]);
      await replay.waitForState((s) => s.run.timeMs > 0, { advanceMs: 100, timeoutMs: 10_000 });
      await replayPage.waitForTimeout(realDelayMs);
      await replay.runActions(script);
      const state = await replay.readState();
      finals.push(JSON.stringify({ player: state.player, timeMs: state.run.timeMs }));
      assert(replay.problems().length === 0, replay.problems().map((p) => p.text).join("\n"));
      await replayPage.close();
    }
    assert(finals[0] === finals[1], `runs diverged:\n  ${finals[0]}\n  ${finals[1]}`);
  });

  await step("no console errors", async () => {
    const problems = game.problems();
    assert(problems.length === 0, problems.map((p) => p.text).join("\n"));
  });
} catch {
  exitCode = 1;
} finally {
  await browser?.close();
  await server?.stop();
}

console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed`);
process.exit(exitCode);
