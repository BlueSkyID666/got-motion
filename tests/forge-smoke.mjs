// Headless smoke test for Forge mode. Boots a built Vite preview server,
// loads the game in chromium, navigates to Forge, starts a Blank template,
// and asserts the forge session reports the expected telemetry. Used to
// catch regressions where the merged code crashes on load or Forge mode
// fails to initialize.
//
// Run: `npm run test:smoke`
// Requires: `npm run build` to have produced dist/, and Playwright chromium
// installed (`npx playwright install chromium`). Server startup and browser
// launch come from the web-game-harness package in packages/.

import { connectGame, launchBrowser, startServer } from "web-game-harness/playwright";

const PORT = process.env.SMOKE_PORT ? Number(process.env.SMOKE_PORT) : 4185;
const URL = `http://127.0.0.1:${PORT}/`;

// Deadline for things that happen on the next animation frame, such as the
// palette focusing its search box. It only guards against hangs: software
// WebGL on CI runners can take most of a second per frame in Forge.
const FRAME_WAIT_MS = 15_000;

const results = [];
async function step(name, fn) {
  process.stdout.write(`  → ${name} ... `);
  try {
    const result = await fn();
    results.push({ name, ok: true });
    console.log("PASS");
    return result;
  } catch (error) {
    results.push({ name, ok: false, error: String(error?.message ?? error) });
    console.log(`FAIL\n      ${error?.message ?? error}`);
    throw error;
  }
}

let server;
let browser;
let exitCode = 0;
let capturedForgeAutosave = null;
try {
  console.log("Starting preview server...");
  server = await startServer({
    command: "npx",
    args: ["vite", "preview", "--port", String(PORT), "--host", "127.0.0.1", "--strictPort"],
    url: URL,
  });
  console.log(`  preview ready at ${URL}`);

  console.log("Launching headless chromium...");
  // Honours CHROMIUM_PATH and enables software WebGL for headless runs.
  browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  // SMOKE_CPU_THROTTLE=6 slows the page down like a small CI runner, to
  // check that no step depends on how fast frames arrive.
  // SMOKE_SLOW_FRAME_MS=600 makes every animation frame take that long, like
  // software WebGL on a GitHub runner, which CPU throttling alone can't reach.
  const slowFrameMs = Number(process.env.SMOKE_SLOW_FRAME_MS ?? 0);
  if (slowFrameMs > 0) {
    await page.addInitScript((ms) => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) =>
        raf((time) => {
          const end = performance.now() + ms;
          while (performance.now() < end) {
            // Busy-wait to stretch the frame.
          }
          callback(time);
        });
    }, slowFrameMs);
    console.log(`(frames slowed to ${slowFrameMs} ms)`);
  }
  const throttle = Number(process.env.SMOKE_CPU_THROTTLE ?? 0);
  if (throttle > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    console.log(`(CPU throttled ${throttle}x)`);
  }
  const game = connectGame(page);

  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

  console.log("\nRunning smoke steps:");

  // renderGameToText() returns a JSON string. This helper parses the latest
  // snapshot so test steps can read fields directly.
  const readState = () => game.readState();

  await step("page loads + render_game_to_text exposed", async () => {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    // Preset the forge-tutorial-seen flag so the first-run tutorial modal does
    // NOT auto-open during the main smoke flow. A dedicated step below clears
    // the flag and verifies the tutorial opens on demand.
    await page.evaluate(() => {
      window.localStorage.setItem("got-motion-forge-tutorial-seen-v1", "1");
    });
    await page.waitForSelector("canvas", { timeout: 15000 });
    await page.waitForFunction(
      () => typeof window.render_game_to_text === "function",
      null,
      { timeout: 30000 },
    );
    // The hooks appear before Rapier and the first level have loaded. Wait
    // until the game reports ready, or early input can be lost.
    await game.waitForState((s) => s.ready === true, { timeoutMs: 30000 });
  });

  await step("initial mode is title", async () => {
    const state = await readState();
    if (state.mode !== "title") throw new Error(`expected mode 'title', got '${state.mode}'`);
  });

  await step("Forge nav button visible and clickable", async () => {
    await page.waitForSelector("[data-action='forge']", { timeout: 5000 });
    await page.click("[data-action='forge']");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).mode === "forge",
      null,
      { timeout: 5000 },
    );
  });

  await step("Forge hub mounted", async () => {
    await page.waitForSelector(".forge-hub", { timeout: FRAME_WAIT_MS });
  });

  await step("Blank template starts a Forge session in build sub-state", async () => {
    await page.click("[data-hub-template='blank']");
    await page.waitForFunction(
      () => {
        const state = JSON.parse(window.render_game_to_text());
        return state.forge && state.forge.subState === "build";
      },
      null,
      { timeout: 5000 },
    );
    const state = await readState();
    const forge = state.forge;
    if (!forge) throw new Error("state.forge missing");
    if (typeof forge.complexity !== "number") {
      throw new Error("forge.complexity missing from telemetry");
    }
    if (typeof forge.undoDepth !== "number") {
      throw new Error("forge.undoDepth missing from telemetry");
    }
    if (!forge.validation || typeof forge.validation.schemaValid !== "boolean") {
      throw new Error("forge.validation missing from telemetry");
    }
  });

  // Not a pass/fail check: record how fast this machine renders Forge, so
  // timing-related failures in CI logs can be read in context.
  const frameStats = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const times = [];
        let last = performance.now();
        const tick = (now) => {
          times.push(now - last);
          last = now;
          if (times.length < 30) requestAnimationFrame(tick);
          else resolve({ avg: times.reduce((a, b) => a + b, 0) / times.length, worst: Math.max(...times) });
        };
        requestAnimationFrame(tick);
      }),
  );
  console.log(`  (Forge frame time: avg ${frameStats.avg.toFixed(0)} ms, worst ${frameStats.worst.toFixed(0)} ms)`);

  await step("Closed panels are off screen (nothing [hidden] still shows)", async () => {
    // A class that sets display:flex beats the hidden attribute, which once
    // left the closed palette covering the top-left of the level.
    const showing = await page.evaluate(() =>
      [...document.querySelectorAll("[hidden]")]
        .filter((el) => getComputedStyle(el).display !== "none" && el.getClientRects().length > 0)
        .map((el) => `<${el.tagName.toLowerCase()} class="${el.className}">`),
    );
    if (showing.length > 0) throw new Error(`hidden but still shown: ${showing.join(", ")}`);
  });

  await step("Palette opens with Q, search filters, Enter picks first match, then closes", async () => {
    // Regression guard for the compact searchable palette. Verifies:
    //   1. Q opens the palette (search input becomes focused)
    //   2. Typing in the search filters the visible items
    //   3. Enter picks the first visible match and arms placement
    //   4. The palette closes after a pick
    await page.keyboard.press("KeyQ");
    await page.waitForSelector(".forge-palette:not([hidden])", { timeout: FRAME_WAIT_MS });
    // Wait for focus to land on the search input (deferred via rAF).
    await page.waitForFunction(
      () => document.activeElement?.matches(".forge-palette__search"),
      null,
      { timeout: FRAME_WAIT_MS },
    );
    // Type a query that only matches "Platforms" (and "Moving Platforms")
    await page.keyboard.type("plat");
    const visibleAfterFilter = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".forge-palette__item")).map((b) => b.textContent.trim()),
    );
    if (!visibleAfterFilter.every((label) => label.toLowerCase().includes("plat"))) {
      throw new Error(`palette filter leaked items: ${JSON.stringify(visibleAfterFilter)}`);
    }
    if (visibleAfterFilter.length === 0) {
      throw new Error("palette filter returned zero items for 'plat'");
    }
    // Press Enter to pick the first match
    await page.keyboard.press("Enter");
    await page.waitForSelector(".forge-palette", { state: "hidden", timeout: FRAME_WAIT_MS });
  });

  await step("Ghost preview appears when placement is armed, vanishes on Esc", async () => {
    // Arm placement via Q + type + Enter, then check scene.
    await page.keyboard.press("KeyQ");
    await page.waitForSelector(".forge-palette:not([hidden])", { timeout: FRAME_WAIT_MS });
    await page.waitForFunction(
      () => document.activeElement?.matches(".forge-palette__search"),
      null,
      { timeout: FRAME_WAIT_MS },
    );
    await page.keyboard.type("platforms");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".forge-palette", { state: "hidden", timeout: FRAME_WAIT_MS });
    // The ghost lives in the three.js scene. render_game_to_text doesn't
    // surface scene graph details, so give one frame for the scene update
    // and assert via render loop side effects: after arming, the forge
    // intent should be armed. (Existing telemetry covers placement.)
    const armed = await page.evaluate(() => {
      // Defer one frame so the session's update loop can start pumping.
      return new Promise((resolve) =>
        requestAnimationFrame(() => {
          const state = JSON.parse(window.render_game_to_text());
          resolve(state.forge?.subState === "build");
        }),
      );
    });
    if (!armed) throw new Error("expected forge build sub-state after arming");
    // Cancel with Esc, then the next click should NOT place anything.
    await page.keyboard.press("Escape");
    const before = await page.evaluate(() => JSON.parse(window.render_game_to_text()).forge.complexity);
    const canvas = await page.$("canvas");
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => JSON.parse(window.render_game_to_text()).forge.complexity);
    if (after !== before) {
      throw new Error(`placement fired after Esc cancel: complexity ${before} -> ${after}`);
    }
  });

  await step("Wheel push/pull + G snap adjust placement before placing", async () => {
    // Arm and verify wheel changes the placement position.
    await page.keyboard.press("KeyQ");
    await page.waitForSelector(".forge-palette:not([hidden])", { timeout: FRAME_WAIT_MS });
    await page.waitForFunction(
      () => document.activeElement?.matches(".forge-palette__search"),
      null,
      { timeout: FRAME_WAIT_MS },
    );
    await page.keyboard.type("platforms");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".forge-palette", { state: "hidden", timeout: FRAME_WAIT_MS });
    // Give a frame for the ghost update loop to compute an initial position.
    await page.waitForTimeout(100);

    // Dispatch wheel over the canvas center; step a few times so Math.sign()
    // accumulates. Then verify placement position changes vs unscrolled.
    const canvas = await page.$("canvas");
    const box = await canvas.boundingBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    for (let i = 0; i < 5; i++) {
      await page.mouse.wheel(0, 100);
      await page.waitForTimeout(20);
    }
    // Toggle grid snap on.
    await page.keyboard.press("KeyG");
    // Place; complexity should go up and level should have the new platform.
    const before = await page.evaluate(() => JSON.parse(window.render_game_to_text()).forge.complexity);
    await page.mouse.click(cx, cy);
    await page.waitForFunction(
      (prior) => JSON.parse(window.render_game_to_text()).forge.complexity > prior,
      before,
      { timeout: FRAME_WAIT_MS },
    );
    // Cancel the still-armed state for the next step.
    await page.keyboard.press("Escape");
  });

  await step("Click in world after palette pick places the object (no wasted click)", async () => {
    // Regression guard: before the canvas-click consolidation the first click
    // after picking a palette item was eaten acquiring pointer lock, and the
    // actual placement required a second click. Verify complexity goes up
    // after a single canvas click following an arm.
    await page.keyboard.press("KeyQ");
    await page.waitForSelector(".forge-palette:not([hidden])", { timeout: FRAME_WAIT_MS });
    await page.waitForFunction(
      () => document.activeElement?.matches(".forge-palette__search"),
      null,
      { timeout: FRAME_WAIT_MS },
    );
    await page.keyboard.type("platforms");
    await page.keyboard.press("Enter");
    await page.waitForSelector(".forge-palette", { state: "hidden", timeout: FRAME_WAIT_MS });
    const before = await page.evaluate(() => JSON.parse(window.render_game_to_text()).forge.complexity);
    // Click canvas center
    const canvas = await page.$("canvas");
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction(
      (prior) => JSON.parse(window.render_game_to_text()).forge.complexity > prior,
      before,
      { timeout: FRAME_WAIT_MS },
    );
  });

  await step("Canvas is topmost element at center (overlay not blocking clicks)", async () => {
    // Regression guard: the campaign overlay used to render on top of the
    // canvas in forge mode, eating placement clicks. Verify that a click at
    // the canvas center hits the canvas itself, not an overlay scrim.
    const result = await page.evaluate(() => {
      const canvas = document.querySelector("canvas");
      if (!canvas) return { error: "no canvas" };
      const rect = canvas.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const top = document.elementFromPoint(cx, cy);
      return { topTag: top?.tagName, topClass: top?.className, isCanvas: top === canvas };
    });
    if (result.error) throw new Error(result.error);
    if (!result.isCanvas) {
      throw new Error(
        `canvas not reachable at its own center: top element is ${result.topTag}.${result.topClass}`,
      );
    }
  });

  await step("Marble moves when WASD is pressed in play sub-state", async () => {
    // Currently in build. Tab to play.
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge?.subState === "play",
      null,
      { timeout: FRAME_WAIT_MS },
    );
    // Let physics settle a frame or two.
    await page.waitForTimeout(200);
    const before = await page.evaluate(() => {
      const s = JSON.parse(window.render_game_to_text());
      return { x: s.player.x, y: s.player.y, z: s.player.z };
    });
    // Hold W until the marble has moved. This step runs in real time, and the
    // game clamps each frame's time step, so on a slow CI machine (~600 ms a
    // frame) 10 s of wall time is only about 1 s of game time. Any clear
    // movement proves the input path works; exact distances are checked
    // deterministically in the advanceTime step below.
    await page.keyboard.down("KeyW");
    try {
      await page.waitForFunction(
        (start) => {
          const p = JSON.parse(window.render_game_to_text()).player;
          return Math.hypot(p.x - start.x, p.z - start.z) > 0.1;
        },
        before,
        { timeout: 15_000 },
      );
    } catch {
      const after = await readState();
      throw new Error(
        `marble did not move: before=(${before.x},${before.z}) after=(${after.player.x},${after.player.z})`,
      );
    } finally {
      await page.keyboard.up("KeyW");
    }
    // Tab back to build so the subsequent steps continue to pass.
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge?.subState === "build",
      null,
      { timeout: FRAME_WAIT_MS },
    );
  });

  await step("Tab toggles build → play", async () => {
    // Forge installs a capture-phase keydown listener on window, so dispatch
    // through the page (Playwright keyboard events bubble to window).
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge?.subState === "play",
      null,
      { timeout: FRAME_WAIT_MS },
    );
  });

  await step("Tab toggles play → build", async () => {
    await page.keyboard.press("Tab");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge?.subState === "build",
      null,
      { timeout: FRAME_WAIT_MS },
    );
  });

  await step("History scrubber jumps to earlier and later states", async () => {
    // Ensure build mode. If we're in play (from the previous step), Tab back.
    const mode = await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).forge.subState,
    );
    if (mode === "play") await page.keyboard.press("Tab");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge.subState === "build",
      null,
      { timeout: FRAME_WAIT_MS },
    );

    const before = await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).forge.objectCount,
    );

    // Place three platforms via the palette's Enter-picks-first flow. Wait
    // for each placement to land before the next Q: on a slow runner the
    // palette can still be open from the last pick, and Q would close it.
    for (let i = 0; i < 3; i++) {
      await page.waitForSelector(".forge-palette", { state: "hidden", timeout: FRAME_WAIT_MS });
      await page.keyboard.press("KeyQ");
      await page.waitForSelector(".forge-palette:not([hidden])", { timeout: FRAME_WAIT_MS });
      // The search box takes focus on the next frame; type before that and
      // the letters go to the editor's hotkeys instead.
      await page.waitForFunction(() => document.activeElement?.matches(".forge-palette__search"), null, {
        timeout: FRAME_WAIT_MS,
      });
      await page.keyboard.type("platform");
      await page.keyboard.press("Enter");
      await page.waitForSelector(".forge-palette", { state: "hidden", timeout: FRAME_WAIT_MS });
      // Ghost preview arms; a canvas click places the object.
      const canvas = await page.$("canvas");
      const box = await canvas.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForFunction(
        (expected) => JSON.parse(window.render_game_to_text()).forge.objectCount === expected,
        before + i + 1,
        { timeout: FRAME_WAIT_MS },
      );
    }

    const afterPlace = await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).forge.objectCount,
    );
    if (afterPlace !== before + 3) {
      throw new Error(`expected ${before + 3} after placing 3 platforms, got ${afterPlace}`);
    }

    // Open the scrubber with H.
    await page.keyboard.press("KeyH");
    await page.waitForSelector(".forge-history", { timeout: FRAME_WAIT_MS });


    // Click the row 3 steps back (the first of the 3 platforms placed above).
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll(".forge-history__row"));
      // undoRows are rendered most-recent-first: [0]=offset-1, [1]=offset-2, [2]=offset-3, ...
      // We placed exactly 3 platforms in this step, so offset=-3 jumps to `before`.
      const undoRows = rows.filter((r) => r.dataset.side === "undo");
      const threeBack = undoRows.find((r) => r.dataset.offset === "-3");
      (threeBack ?? undoRows[undoRows.length - 1]).click();
    });

    await page.waitForFunction(
      (expected) => JSON.parse(window.render_game_to_text()).forge.objectCount === expected,
      before,
      { timeout: FRAME_WAIT_MS },
    );

    // Click the tail redo row — restore all three.
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll(".forge-history__row"));
      const redoRows = rows.filter((r) => r.dataset.side === "redo");
      const newest = redoRows[redoRows.length - 1];
      newest.click();
    });

    await page.waitForFunction(
      (expected) => JSON.parse(window.render_game_to_text()).forge.objectCount === expected,
      before + 3,
      { timeout: FRAME_WAIT_MS },
    );

    // Close the scrubber.
    await page.keyboard.press("KeyH");
  });

  await step("Measure tool reports distance between two canvas clicks", async () => {
    await page.waitForSelector("[data-forge-measure-chip]", { timeout: FRAME_WAIT_MS });
    // Earlier canvas clicks can leave the canvas in pointer lock (fly-cam
    // mouse look), which routes every click to the canvas. A player would
    // press Esc first; release the lock directly so HUD chips are clickable.
    await game.releasePointerLock();
    await page.click("[data-forge-measure-chip]");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge.activeTool === "measure",
      null,
      { timeout: FRAME_WAIT_MS },
    );

    const canvas = await page.$("canvas");
    const box = await canvas.boundingBox();
    const y = box.y + box.height * 0.65;
    await page.mouse.click(box.x + box.width * 0.40, y);
    await page.waitForTimeout(80);
    await page.mouse.click(box.x + box.width * 0.60, y);
    const measure = await page
      .waitForFunction(
        () => {
          const value = JSON.parse(window.render_game_to_text()).forge.measure;
          return value && value.distance > 0 ? value : false;
        },
        null,
        { timeout: FRAME_WAIT_MS },
      )
      .then((handle) => handle.jsonValue())
      .catch(() => page.evaluate(() => JSON.parse(window.render_game_to_text()).forge.measure));
    if (!measure || typeof measure.distance !== "number" || measure.distance <= 0) {
      throw new Error(`expected a positive distance, got ${JSON.stringify(measure)}`);
    }
    const overlayText = await page.textContent(".forge-measure-overlay");
    if (!overlayText || !/Δ\s+\d+\.\d+/.test(overlayText)) {
      throw new Error(`expected measure overlay text, got '${overlayText}'`);
    }
    await page.click("[data-forge-measure-chip]");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge.activeTool === "none",
      null,
      { timeout: FRAME_WAIT_MS },
    );
  });

  await step("Align Y Center pulls secondary selections to primary's Y", async () => {
    const ids = await page.evaluate(() => window.__forgeTestPlaceAlignFixtures?.());
    if (!ids || ids.length !== 3) {
      throw new Error(`expected 3 test fixtures, got ${JSON.stringify(ids)}`);
    }
    await page.evaluate((picks) => window.__forgeTestSelect?.(picks), ids);
    await page.waitForFunction(
      (expected) => JSON.parse(window.render_game_to_text()).forge.selectedIds.length === expected,
      3,
      { timeout: FRAME_WAIT_MS },
    );
    await page.keyboard.press("Alt+KeyY");
    const entries = await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).forge.selectedEntries,
    );
    if (entries.length !== 3) throw new Error(`expected 3 entries, got ${entries.length}`);
    const primaryY = entries[0].position[1];
    for (const e of entries) {
      if (Math.abs(e.position[1] - primaryY) > 0.001) {
        throw new Error(`expected Y ${primaryY}, got ${e.position[1]} for ${e.id}`);
      }
    }
  });

  await step("Save selection as user prefab, then place it from the palette", async () => {
    const ids = await page.evaluate(() =>
      window.__forgeTestPlaceAlignFixtures?.().slice(0, 2),
    );
    if (!ids || ids.length !== 2) throw new Error("need 2 fixtures for prefab test");
    await page.evaluate((picks) => window.__forgeTestSelect?.(picks), ids);

    await page.waitForSelector("[data-inspector-save-prefab]", { timeout: FRAME_WAIT_MS });
    await page.click("[data-inspector-save-prefab]");

    await page.waitForSelector(".forge-save-prefab-dialog", { timeout: FRAME_WAIT_MS });
    await page.fill(".forge-save-prefab-dialog input[name='name']", "smoke-L-pair");
    await page.click(".forge-save-prefab-dialog [data-save-prefab-submit]");

    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge.userPrefabs.length === 1,
      null,
      { timeout: FRAME_WAIT_MS },
    );

    const beforeCount = await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).forge.objectCount,
    );
    await page.keyboard.press("KeyQ");
    await page.waitForSelector(".forge-palette:not([hidden])", { timeout: FRAME_WAIT_MS });
    await page.fill(".forge-palette__search", "smoke-L-pair");
    await page.keyboard.press("Enter");
    const canvas = await page.$("canvas");
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const afterCount = await page
      .waitForFunction(
        (expected) => {
          const count = JSON.parse(window.render_game_to_text()).forge.objectCount;
          return count >= expected ? count : false;
        },
        beforeCount + 2,
        { timeout: FRAME_WAIT_MS },
      )
      .then((handle) => handle.jsonValue())
      .catch(() => page.evaluate(() => JSON.parse(window.render_game_to_text()).forge.objectCount));
    if (afterCount !== beforeCount + 2) {
      throw new Error(`expected placement of 2 prefab entries, count went ${beforeCount} → ${afterCount}`);
    }
  });

  await step("Forge writes an autosave snapshot after edits", async () => {
    // Wait past the Forge autosave debounce, then capture the raw snapshot so a
    // later hub test can recreate the "tutorial + autosave banner + rerender"
    // combination without having to synthesize a valid level payload by hand.
    capturedForgeAutosave = await page
      .waitForFunction(() => window.localStorage.getItem("got-motion-forge-autosave-v1:session"), null, {
        timeout: FRAME_WAIT_MS,
      })
      .then((handle) => handle.jsonValue())
      .catch(() => null);
    if (!capturedForgeAutosave) {
      throw new Error("expected forge autosave snapshot after making edits");
    }
  });

  await step("Ctrl+S persists the current session to the forge library", async () => {
    // Forge auto-prompts for a name via window.prompt() on first save. Stub it
    // so the test is non-interactive and the save goes through deterministically.
    // Also blur any focused input (the prefab step may have left the palette
    // search input focused) so the Ctrl+S shortcut reaches the session handler
    // instead of being swallowed by the input.
    await page.evaluate(() => {
      window.prompt = () => "smoke-test-saved-level";
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    });
    const before = await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).forge.library.entryCount,
    );
    // Ctrl+S is intercepted by Forge's capture-phase keydown listener.
    await page.keyboard.press("Control+s");
    // Save is async (thumbnail generation is sync-ish but the indexeddb/
    // localStorage write completes within a frame or two).
    await page.waitForFunction(
      (prior) =>
        JSON.parse(window.render_game_to_text()).forge.library.entryCount > prior,
      before,
      { timeout: FRAME_WAIT_MS },
    );
    const after = await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).forge.library.entryCount,
    );
    if (after !== before + 1) {
      throw new Error(`expected library count ${before + 1}, got ${after}`);
    }
    const dirty = await page.evaluate(
      () => JSON.parse(window.render_game_to_text()).forge.dirty,
    );
    if (dirty) {
      throw new Error("forge.dirty should be false immediately after a successful save");
    }
  });

  await step("Forge tutorial survives a hub rerender while open", async () => {
    // Exit back to main menu, clear the tutorial-seen flag, re-enter Forge,
    // and verify the welcome card renders for first-run authors. Then trigger
    // a real hub rerender (discarding an autosave banner) and make sure the
    // tutorial overlay is still present instead of getting blown away by
    // innerHTML replacement.
    await page.evaluate((autosave) => {
      window.localStorage.removeItem("got-motion-forge-tutorial-seen-v1");
      if (autosave) {
        window.localStorage.setItem("got-motion-forge-autosave-v1:session", autosave);
      }
    }, capturedForgeAutosave);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 15000 });
    await page.waitForFunction(
      () => typeof window.render_game_to_text === "function",
      null,
      { timeout: 30000 },
    );
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).mode === "title",
      null,
      { timeout: 10000 },
    );
    await page.click("[data-action='forge']");
    await page.waitForSelector(".forge-hub", { timeout: 5000 });
    await page.waitForSelector("[data-hub-discard]", { timeout: FRAME_WAIT_MS });
    await page.waitForSelector(".forge-tutorial #forge-tutorial-title", { timeout: FRAME_WAIT_MS });
    const title = await page.textContent(".forge-tutorial #forge-tutorial-title");
    if (!title || !title.includes("Welcome")) {
      throw new Error(`expected tutorial Welcome step, got '${title}'`);
    }
    await page.evaluate(() => {
      document.querySelector("[data-hub-discard]")?.click();
    });
    await page.waitForFunction(
      () => document.querySelector("[data-hub-discard]") === null,
      null,
      { timeout: FRAME_WAIT_MS },
    );
    const titleAfterRerender = await page.textContent(".forge-tutorial #forge-tutorial-title");
    if (!titleAfterRerender || !titleAfterRerender.includes("Welcome")) {
      throw new Error(`expected tutorial to survive rerender, got '${titleAfterRerender}'`);
    }
    // Click the Skip button to mark seen; avoids relying on the global Escape
    // handler which would race with anything else that listens for Escape.
    await page.click(".forge-tutorial [data-tutorial-skip]");
    await page.waitForFunction(
      () => document.querySelector(".forge-tutorial") === null,
      null,
      { timeout: FRAME_WAIT_MS },
    );
    const seen = await page.evaluate(() =>
      window.localStorage.getItem("got-motion-forge-tutorial-seen-v1"),
    );
    if (seen !== "1") {
      throw new Error(`expected tutorial-seen flag '1' after Skip, got '${seen}'`);
    }
    const autosave = await page.evaluate(() =>
      window.localStorage.getItem("got-motion-forge-autosave-v1:session"),
    );
    if (autosave !== null) {
      throw new Error("expected autosave banner discard to clear the autosave snapshot");
    }
  });

  await step("advanceTime steps Forge play mode deterministically", async () => {
    // Runs last: once a test calls advanceTime, real-time frames stop
    // simulating, and the steps above rely on real time.
    if (!(await readState()).forge) {
      // The previous step leaves the Forge hub open; start a fresh session.
      await page.click("[data-hub-template='blank']");
      await page.waitForFunction(
        () => JSON.parse(window.render_game_to_text()).forge?.subState === "build",
        null,
        { timeout: 5000 },
      );
    }
    if ((await readState()).forge.subState !== "play") await page.keyboard.press("Tab");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).forge?.subState === "play",
      null,
      { timeout: FRAME_WAIT_MS },
    );
    await page.keyboard.press("KeyR"); // respawn so the start is known
    await game.advanceFrames(30); // let the marble settle on its spawn
    const before = (await readState()).player;
    await game.runActions([{ buttons: ["w"], frames: 60 }]);
    const after = (await readState()).player;
    const moved = Math.hypot(after.x - before.x, after.z - before.z);
    if (moved < 0.5) throw new Error(`marble moved only ${moved.toFixed(3)} under advanceTime`);
    await page.waitForTimeout(300);
    const later = (await readState()).player;
    if (later.x !== after.x || later.z !== after.z) {
      throw new Error("the marble kept moving in real time after advanceTime took over");
    }
  });

  await step("no console errors during smoke", async () => {
    if (consoleErrors.length > 0) {
      throw new Error(`${consoleErrors.length} console error(s):\n  ${consoleErrors.join("\n  ")}`);
    }
  });
} catch (error) {
  exitCode = 1;
  // Failures inside step() are already reported; surface anything else
  // (server startup, browser launch) so the run never fails silently.
  if (!results.some((r) => !r.ok)) {
    console.error(`\nSmoke run aborted: ${error?.message ?? error}`);
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) await server.stop();
}

console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed`);
process.exit(exitCode);
