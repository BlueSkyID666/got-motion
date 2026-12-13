# web-game-harness

Deterministic, agent-friendly testing for browser games.

Your game exposes two small hooks: `render_game_to_text()`, which returns its state as JSON, and `advanceTime(ms)`, which steps it forward. `web-game-harness` then drives the game from Playwright or the command line, so you can read state and step frames exactly instead of guessing from screenshots and sleeping.

```ts
const game = await openGame(page, "http://localhost:5173/?test");
await game.runActions({ steps: [{ buttons: ["d"], frames: 30 }] }); // hold D for 30 frames
const state = await game.readState<{ player: { x: number } }>();
expect(state.player.x).toBe(160); // the same on every run
```

## Why

Canvas and WebGL games are hard to test. There is no DOM to query, real-time frame timing makes runs differ, and screenshots are expensive to compare. AI coding agents have the same problem: they can only check whether a change worked if they can read the game's state.

The `render_game_to_text` / `advanceTime` convention solves this. It was popularised by the `develop-web-game` skill for OpenAI Codex, which was removed from [openai/skills](https://github.com/openai/skills) in April 2026. Games built with that skill still follow the convention but no longer have maintained tooling. This package gives them:

- **The same action format and CLI flags**, so existing scripts keep working.
- **Any keyboard key.** The original client only knew arrows, Enter, Space, A and B, so WASD, Shift and E were impossible to press.
- **A typed Playwright API** for real test suites, not just one-off runs.
- **Browser helpers** that make a game deterministic in the first place.
- **Fixes for problems found in real use**, described under [Gotchas](#gotchas).

It is used by [Got Motion](https://github.com/jhando95/got-motion), a Three.js + Rapier marble platformer whose smoke tests run on it.

## Install

```bash
npm install -D web-game-harness playwright
npx playwright install chromium
```

Requires Node.js 22 or newer. `playwright` is only needed for the testing side; the browser helpers have no dependencies.

## 1. Make your game testable

```ts
import { createFixedStepLoop, installGameHooks } from "web-game-harness";

const loop = createFixedStepLoop({
  update: (dt) => world.step(dt), // always a fixed dt (1/60 s by default)
  render: () => renderer.draw(world),
  manual: new URLSearchParams(location.search).has("test"), // see "Exact reproducibility"
});

installGameHooks({
  loop,
  getState: () => ({
    coordinates: "origin top-left, +x right, +y down",
    mode: world.mode, // "menu" | "playing" | "won" ...
    player: { x: world.player.x, y: world.player.y, grounded: world.player.grounded },
    enemies: world.enemies.map((e) => ({ x: e.x, y: e.y, hp: e.hp })),
    score: world.score,
  }),
});

loop.start();
```

`createFixedStepLoop` runs real-time play and test stepping through the **same** update code, always with the same step size. When a test calls `advanceTime`, the loop switches to manual mode: animation frames keep rendering but stop updating, so the test controls time.

Already have your own loop? Pass `advance` instead of `loop`:

```ts
installGameHooks({
  getState: () => world.snapshot(),
  advance: (ms) => {
    for (let i = 0; i < Math.max(1, Math.round(ms / 16.67)); i++) world.step(1 / 60);
    renderer.draw(world);
  },
});
```

**What to put in the state:** keep it short and about what a player can see and act on: modes, positions, velocities, timers, score, and nearby entities. Say which way the axes point. It doesn't need to be complete; it needs to be enough to check behaviour without looking at pixels.

## 2. Test it with Playwright

With `@playwright/test`, import `test` from `web-game-harness/test`. Each test gets a `game` that is already open and ready, and it fails if the page logged an error or threw.

```ts
// playwright.config.ts
import { defineConfig } from "@playwright/test";
import { SOFTWARE_WEBGL_ARGS } from "web-game-harness/test";

export default defineConfig({
  webServer: { command: "npx vite --port 5173", url: "http://localhost:5173" },
  use: {
    baseURL: "http://localhost:5173",
    gameUrl: "/?test",          // page to open for each test
    gameReady: "ready=true",    // wait until state.ready === true
    launchOptions: { args: SOFTWARE_WEBGL_ARGS },
  },
});
```

```ts
// jump.spec.ts
import { test, expect } from "web-game-harness/test";

type State = { player: { x: number; y: number; grounded: boolean } };

test("jumping lands back on the ground", async ({ game }) => {
  await game.runActions([{ buttons: ["space"], frames: 1 }]);
  expect((await game.readState<State>()).player.grounded).toBe(false);

  // Step game time (not wall-clock time) until the condition holds.
  const landed = await game.waitForState<State>((s) => s.player.grounded, { advanceMs: 50 });
  expect(landed.player.y).toBe(150);
});
```

| Option | Default | Description |
| --- | --- | --- |
| `gameUrl` | `/` | Page to open, resolved against `baseURL` |
| `gameReady` | none | `path=value` to wait for before the test, e.g. `ready=true` or `scene="title"` |
| `gameIgnoreProblems` | `[]` | Errors to ignore: substrings or regular expressions |
| `failOnGameProblems` | `true` | Fail a test whose page logged an error or threw |
| `gameTimeoutMs` | `30000` | Time allowed for the hooks to appear, then for `gameReady` |

Override any of them for a group of tests with `test.use({ ... })`. When a run has problems, they are attached to the report as `game-problems.json`.

To see where a run went wrong, not only how it ended, use `traceActions`. It returns the state after every step:

```ts
const trace = await game.traceActions<State>(script);
const firstFall = trace.find((entry) => !entry.state.player.grounded);
```

Without `@playwright/test`, use `openGame` from `web-game-harness/playwright` with any runner, and `launchBrowser()` to get a browser:

```ts
import { launchBrowser, openGame, startServer } from "web-game-harness/playwright";

const server = await startServer({ command: "npx", args: ["vite", "--port", "5173"] });
const browser = await launchBrowser(); // software WebGL on; honours CHROMIUM_PATH
const game = await openGame(await browser.newPage(), `${server.url}?test`);
// ...
await browser.close();
await server.stop();
```

## 3. Or use the CLI

```bash
npx web-game-harness \
  --url "http://localhost:5173/?test" \
  --actions-json '{"steps":[{"buttons":["d"],"frames":30},{"buttons":["space"],"frames":4}]}' \
  --iterations 3
```

After each pass it writes `shot-N.png`, `state-N.json`, `trace-N.json` with `--trace`, and `errors-N.json` if the page logged errors, all into `output/web-game/`. It also writes a `summary.json`. It exits `2` when the page logs errors, so it can gate CI or an agent's loop.

| Option | Description |
| --- | --- |
| `--url <url>` | Page to open (required) |
| `--actions-file <file>` / `--actions-json <json>` / `--click <x,y>` | The input to play (one is required) |
| `--serve <command>` | Start a server first and wait for `--url` to answer |
| `--wait-for <path=value>` | Wait until the state matches before starting, e.g. `ready=true` or `menu.view="main"` |
| `--click-selector <css>` | Click an element once before the first pass (e.g. a Start button) |
| `--iterations <n>` | Number of passes (default 3) |
| `--pause-ms <ms>` | Real-time pause after each pass (default 250) |
| `--screenshot-dir <dir>` | Output folder (default `output/web-game`) |
| `--viewport <WxH>` | Browser size (default `1280x720`) |
| `--headless <true\|false>` | Default `true` |
| `--chromium-path <path>` | Chromium binary (default `$CHROMIUM_PATH`, then Playwright's) |
| `--trace` | Also save the state after every step |
| `--ignore-error <text>` | Ignore page errors containing this text (repeatable) |
| `--no-fail-on-error` | Exit 0 even when the page logged errors |

The flags of the original `web_game_playwright_client.js` are all accepted, so you can swap `node "$WEB_GAME_CLIENT" ...` for `npx web-game-harness ...`.

## Action scripts

```json
{
  "steps": [
    { "buttons": ["d", "shift"], "frames": 20 },
    { "buttons": [], "frames": 10 },
    { "buttons": ["left_mouse_button"], "frames": 2, "mouse_x": 120, "mouse_y": 80 }
  ]
}
```

Each step holds its `buttons` for `frames` frames (default 1, at 1000/60 ms each), then releases them. An empty `buttons` list is a pause. A bare array of steps works too.

| You write | Pressed |
| --- | --- |
| `up` `down` `left` `right` | Arrow keys |
| `space` `enter` `escape`/`esc` `tab` `shift` `ctrl` `alt` `meta` `backspace` | That key |
| `w`, `D`, `7` | `KeyW`, `KeyD`, `Digit7` |
| `KeyW`, `ShiftLeft`, `F5`, ... | Any [Playwright key name](https://playwright.dev/docs/api/class-keyboard#keyboard-down), unchanged |
| `left_mouse_button` `right_mouse_button` `middle_mouse_button` | Mouse button at `mouse_x`, `mouse_y` (canvas-relative, default centre) |

For a chord like Ctrl+Z, put both keys in one step: `{ "buttons": ["ctrl", "z"] }`. Invalid scripts fail with the exact location, e.g. `steps[3].frames: expected a positive integer, got 0`.

## Gotchas

These came from testing a real game, and the harness handles or documents each one.

- **Exact reproducibility needs a manual start.** If the game is running in real time, an animation frame can run between "press D" and the first `advanceTime`, so a key is held for one extra step. Start the loop with `manual: true` under test (for example when the URL has `?test`), and runs become identical down to the last tick.
- **Coloured server output breaks readiness checks.** CI sets `FORCE_COLOR`, so Vite prints `Local:` with colour codes in the middle, and a check for the plain text `"Local:"` never matches. `startServer` strips ANSI codes before matching, and can poll a URL instead.
- **Pointer lock swallows clicks.** Games with mouse-look lock the pointer on click. While it is locked, every click goes to the canvas, so HUD buttons can't be clicked. Call `game.releasePointerLock()` first.
- **`favicon.ico` 404s count as console errors.** Add `<link rel="icon" href="data:,">` to a page with no icon, or expect that error.
- **Hooks appear before the game is ready.** Games often install their hooks and then load physics engines, levels or textures asynchronously, ignoring input until they finish. Expose a `ready` flag and wait for it with `openGame(page, url, { ready: (s) => s.ready })` or `--wait-for ready=true`. Without that, the first inputs are silently lost.
- **Your own loop must stop simulating while a test drives.** If `requestAnimationFrame` keeps stepping physics between `advanceTime` calls, identical inputs drift apart. `createFixedStepLoop` handles this. With a custom loop, set a flag in `advanceTime` and make real-time frames only draw.
- **WebGL in headless Chromium** needs software rendering. `launchBrowser()` turns on SwiftShader.

## API

### `web-game-harness` (browser)

- `installGameHooks({ getState, advance? | loop?, target? }) → uninstall()`
- `createFixedStepLoop({ update, render?, stepMs?, maxFrameMs?, manual? }) → { start, stop, advance, resume, manual, steps, elapsedMs }`
- `parseActionScript(input)`, `resolveButton(name)`, `ActionScriptError`, `BUTTON_ALIASES`
- Types: `GameTestHooks`, `ActionScript`, `ActionStep`, `NormalizedStep`

### `web-game-harness/playwright` (Node)

- `openGame(page, url, { ready?, timeoutMs?, ignoreProblems?, canvasSelector?, frameMs? }) → GameHarness`
- `connectGame(page, { ignoreProblems?, canvasSelector?, frameMs? }) → GameHarness`. Call it before `page.goto` to capture errors during load.
  - `waitForHooks()`, `hasAdvanceTime()`
  - `readState<T>()`, `readStateText()`
  - `advance(ms)`, `advanceFrames(n)`
  - `waitForState(predicate, { timeoutMs?, intervalMs?, advanceMs? })`
  - `runActions(script, { onStep? })`, `traceActions<T>(script) → TraceEntry<T>[]`
  - `releasePointerLock()`
  - `canvas()`, `screenshot(path?)`
  - `problems()`, `takeProblems()`, `expectNoProblems()`
- `launchBrowser({ chromiumPath?, ...playwrightLaunchOptions })`
- `startServer({ command, args?, url?, readyPattern?, timeoutMs?, cwd?, env?, shell? }) → { url, output(), stop() }`
- `getStatePath(state, "player.pos.0")`, `stripAnsi(text)`, `SOFTWARE_WEBGL_ARGS`

### `web-game-harness/test` (`@playwright/test`)

- `test` with the `game` fixture and the options above, `expect`
- `readyCheck("path=value") → (state) => boolean`
- Re-exports `SOFTWARE_WEBGL_ARGS`, `getStatePath` and the harness types

`web-game-harness/actions` and `web-game-harness/server` export those parts on their own.

## Agent skill

The package ships a skill for coding agents in `skills/test-web-game/SKILL.md`. It replaces the retired `develop-web-game` skill: how to make a game testable, play scripts after each change, read screenshots, state and errors, and keep what works as tests. To install it for Codex:

```bash
mkdir -p "${CODEX_HOME:-$HOME/.codex}/skills"
cp -r node_modules/web-game-harness/skills/test-web-game "${CODEX_HOME:-$HOME/.codex}/skills/"
```

Other agents that read `SKILL.md` files can use the same folder.

## Example

[`examples/dodge`](https://github.com/jhando95/got-motion/tree/main/examples/dodge) is a small complete game with `@playwright/test` tests and an action script, run in CI on every change.

## Contributing

Issues and pull requests are welcome at [jhando95/got-motion](https://github.com/jhando95/got-motion/issues). The package lives in `packages/web-game-harness`:

```bash
npm install
npm run build -w web-game-harness
npm test -w web-game-harness   # unit tests, real-browser tests and the @playwright/test fixture suite
```

Releases are published from CI with npm provenance; see [RELEASING.md](./RELEASING.md).

## License

[MIT](./LICENSE)
