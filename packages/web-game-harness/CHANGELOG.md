# Changelog

This package follows [Semantic Versioning](https://semver.org/).

## 0.1.0 - Unreleased

First release.

- Browser side: `installGameHooks()` exposes `render_game_to_text` and `advanceTime`. `createFixedStepLoop()` runs real-time play and test stepping through the same fixed-step update code, and has a `manual` start mode for exactly reproducible runs.
- Playwright side:
  - `connectGame()` / `openGame()` read state (`openGame({ ready })` waits for games that load assets after exposing their hooks), advance time, wait on state predicates, play action scripts, collect console errors, take canvas screenshots, and release pointer lock.
  - `launchBrowser()` launches Chromium with software WebGL and supports `CHROMIUM_PATH`.
  - `startServer()` starts a dev server and waits for it to be ready. It strips ANSI colour codes, so readiness checks also work in CI, and `stop()` ends the whole process tree (including commands run through a shell).
- Action scripts: compatible with the `develop-web-game` `{ "steps": [...] }` format, extended to any keyboard key, with validation errors that name the exact field.
- `@playwright/test` fixture (`web-game-harness/test`): every test gets an open, ready `game`. Options `gameUrl`, `gameReady`, `gameIgnoreProblems`, `failOnGameProblems` and `gameTimeoutMs`. A test fails if its page logged an error, and the errors are attached to the report.
- Agent skill `skills/test-web-game/SKILL.md`, a replacement for the retired `develop-web-game` skill, shipped in the package.
- Step traces: `traceActions()` and `runActions(script, { onStep })` record the state after every step.
- Problem filters: `ignoreProblems` drops known errors, and `expectNoProblems()` throws a readable list of the rest.
- CLI: `web-game-harness` accepts the original `web_game_playwright_client.js` flags and adds `--serve`, `--viewport`, `--chromium-path`, `--wait-for path=value`, `--trace`, `--ignore-error`, a `summary.json`, and a non-zero exit code when the page logs errors.
