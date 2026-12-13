---
name: test-web-game
description: Use when building or changing a browser game (canvas, WebGL, Three.js, Phaser, plain JS) and you need to check that it actually plays correctly. Drives the game with scripted key and mouse input in real Chromium through web-game-harness, reads its state as JSON, steps time deterministically, saves screenshots, and fails on console errors.
---

# Test a web game

Games break in ways that type checks and unit tests miss: a key that does nothing, a menu that hides a button, physics that drifts. Check every change by playing it. Loop: **change → play a script → read state and screenshots → fix**.

The tool is [`web-game-harness`](https://www.npmjs.com/package/web-game-harness). Install it once per project:

```bash
npm install --save-dev web-game-harness playwright
npx playwright install chromium
```

## 1. Make the game testable (once)

The harness talks to two functions on `window`. Add them before testing anything else.

- `render_game_to_text()` returns a small JSON string: the mode (title, playing, paused, game over), the player, nearby objects, score and anything else a player could see. Say which way the axes point.
- `advanceTime(ms)` runs the simulation forward by `ms` of game time, then draws. Tests use it instead of waiting in real time.

With a fixed-step loop this is a few lines:

```js
import { createFixedStepLoop, installGameHooks } from "web-game-harness";

const params = new URLSearchParams(location.search);
const loop = createFixedStepLoop({ update, render, manual: params.has("test") });
installGameHooks({ getState: () => ({ ready, mode, player, score }), loop });
loop.start();
```

Rules that keep runs reproducible:

- Read input once per fixed step, not in event handlers that move things directly.
- Under `?test`, start paused (`manual: true`) so nothing moves until the harness steps time.
- Once `advanceTime` has been called, real-time frames must only draw. `createFixedStepLoop` does this; a hand-written loop needs a flag.
- Seed any randomness.
- If assets or physics load after the hooks appear, expose `ready` and wait for it (`--wait-for ready=true`).

## 2. Play a script after every change

```bash
npx web-game-harness \
  --serve "npx vite --port 5173 --strictPort" \
  --url "http://localhost:5173/?test" \
  --wait-for ready=true \
  --actions-json '{"steps":[{"buttons":["space"],"frames":1},{"buttons":["right"],"frames":30},{"buttons":[],"frames":60}]}' \
  --iterations 2 --trace
```

- Each step holds `buttons` for `frames` frames (1/60 s each), then releases them. `[]` waits.
- Buttons: `up down left right space enter escape tab shift a`–`z` `0`–`9`, any key name such as `KeyQ` or `ArrowUp`, and `left_mouse_button` / `right_mouse_button` with `mouse_x`, `mouse_y` in canvas pixels.
- Put longer scripts in a file and pass `--actions-file`.
- If a Start button must be clicked first, add `--click-selector "#start"`.

Outputs in `output/web-game/`: `shot-N.png`, `state-N.json`, `trace-N.json` (state after every step, with `--trace`), `errors-N.json` and `summary.json`. Exit code `2` means the page logged an error or threw.

## 3. Check the result

1. **Errors first.** If the exit code is 2, read `errors-N.json` and fix the first error before anything else. Use `--ignore-error <text>` only for noise you have confirmed is harmless.
2. **Open the screenshots** and look at them. Is everything that should be on screen there? Is anything there that should have gone (a closed menu, a dead enemy)? The screenshot is what a player sees; if it is not in the screenshot, it is broken.
3. **Read the state.** Does it match the screenshot and what the script should have done? Moving right for 30 frames at 120 px/s should add 60 px. Use `trace-N.json` to find the step where it went wrong.
4. **Play the whole chain**, not only the first input. Collecting a key should open a door *and* let the player through. Losing the last life should show game over *and* restart cleanly.
5. Fix, then run the script again. Repeat until the state, the screenshots and the errors are all right.

Cover what changed and what it could break: movement and its limits (walls, edges), the main action (jump, shoot, select), win and lose, score and health, pause and restart, and menus.

## 4. Keep it as a test

When a behaviour works, lock it in with `@playwright/test` so later changes cannot break it silently:

```js
// playwright.config.mjs: use: { baseURL, gameUrl: "/?test", gameReady: "ready=true" }
import { test, expect } from "web-game-harness/test";

test("right arrow moves the player", async ({ game }) => {
  await game.runActions([{ buttons: ["right"], frames: 30 }]);
  expect((await game.readState()).player.x).toBeCloseTo(160, 1);
});
```

The `game` fixture opens the page, waits until it is ready, and fails the test if the page logged an error. `game.waitForState(check, { advanceMs: 100 })` steps game time until something happens; `game.traceActions(script)` returns the state after every step.

## When something looks wrong

- **Input is ignored at the start:** the game was not ready yet. Wait for `ready`.
- **The same script gives different results:** real-time frames are still updating, or randomness is not seeded.
- **Clicks on HUD buttons do nothing:** the canvas holds pointer lock. Call `game.releasePointerLock()` or press Escape first.
- **Black screenshots with WebGL:** the harness turns on software WebGL by default; if it is still black, run with `--headless false` to compare.
- **A closed panel is still on screen:** a CSS `display` rule beats the `hidden` attribute. Add `[hidden] { display: none }` for that class.
