# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

For the detailed day-by-day history, see [docs/DEVLOG.md](./docs/DEVLOG.md).

## [0.1.0] - Unreleased

This is the first versioned release. It includes a 12-route campaign with medals, ghosts, skins, and power-ups, the Forge in-game editor and the standalone level editor, optional Supabase-backed community levels, and a PWA deployment to GitHub Pages. It also includes the repository cleanup below.

### Added
- `examples/dodge`: a small canvas game with `@playwright/test` tests, showing how to set up a game for `web-game-harness`.
- A `test-web-game` agent skill for Codex and other agents, shipped in `web-game-harness`.
- A release workflow that publishes `web-game-harness` to npm with provenance when a `web-game-harness-v*` tag is pushed.
- 38 Vitest unit tests for levels, the `.level.json` format, Forge undo/redo commands, campaign progress and math helpers (`npm run test:unit`).
- A campaign smoke test that launches a route from the menu, drives the marble, and checks that replays are deterministic.
- **`web-game-harness`** (`packages/web-game-harness`), a reusable, separately published library for deterministic browser-game testing. It ships browser hooks, a fixed-step loop, a Playwright API, and a CLI compatible with Codex's former `develop-web-game` client. It has its own test suite of 39 tests, which use a real browser.
- The game's smoke tests now use `web-game-harness` for server startup, browser launch, state reads and pointer-lock handling.
- MIT license, contributing guide, code of conduct, security policy, and issue/PR templates.
- CI workflow that type-checks, builds, and runs the browser smoke tests on every push and pull request.
- Dependabot updates for npm packages and GitHub Actions.

### Changed
- Rewrote the README with features, controls, scripts, testing, and project structure.
- Moved the development log to `docs/DEVLOG.md` and the design docs to `docs/design/`.

### Fixed
- The Forge palette now really closes. `.forge-palette` set `display: flex`, which overrides the `hidden` attribute, so after closing it a 288 px panel stayed over the top-left of the level. A smoke step now fails if any `[hidden]` element is still on screen.
- The Forge smoke test waits for each result (palette closed, object placed, measurement taken, autosave written) instead of sleeping fixed times, and `SMOKE_SLOW_FRAME_MS=600` (or `SMOKE_CPU_THROTTLE=10`) reproduces a slow runner locally. GitHub runners render Forge at 400–600 ms a frame in software, which had made it fail intermittently; it now passes with 1.2 s frames.
- The title menu fits on 1280×720 and 1366×768 screens. The layout reserved 11rem for a banner that is hidden while the menu is open, which pushed Settings and Quit off-screen. A smoke step now checks every menu entry is visible at 720p.
- `window.advanceTime` now simulates Forge's Play mode too, using the same rule as real-time frames. Before, Forge Play froze when driven by tests.
- Smoke tests wait for the game to report `ready` before interacting, and the real-time Forge marble step waits for movement instead of sleeping a fixed 400 ms. Both had made CI fail intermittently on slow runners.
- Automated runs are now deterministic. Once a test calls `window.advanceTime`, real-time frames stop processing input and stepping physics, so the same inputs always produce the same state.
- The Forge smoke test no longer fails when an earlier step leaves the canvas in pointer lock.
- Smoke tests now report browser-launch and server-startup errors instead of exiting silently.

### Removed
- Unused Vite template assets.

