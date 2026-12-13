# Got Motion

[![CI](https://github.com/jhando95/got-motion/actions/workflows/ci.yml/badge.svg)](https://github.com/jhando95/got-motion/actions/workflows/ci.yml)
[![Deploy](https://github.com/jhando95/got-motion/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/jhando95/got-motion/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

A modern arcade marble-platformer for the browser. Roll, jump, and blast through timed routes, chase medal times against your own ghost, and build your own levels with the in-game **Forge** editor. It's inspired by console-era arcade marble racers like Marble Blast Ultra.

Built with [Three.js](https://threejs.org/) for rendering, [Rapier](https://rapier.rs/) for physics, and TypeScript + Vite. It installs as a Progressive Web App and works offline.

**▶ Play it: https://jhando95.github.io/got-motion/**

![Gameplay screenshot of the Bounce Foundry route](./docs/images/gameplay.png)

## Packages

This repository also publishes **[`web-game-harness`](./packages/web-game-harness)**, a library for deterministic, agent-friendly testing of browser games. It grew out of Got Motion's test suite. It supports the `render_game_to_text()` / `advanceTime(ms)` convention used by Codex's former `develop-web-game` skill, ships a replacement agent skill, and the game's own smoke tests run on it. [`examples/dodge`](./examples/dodge) is a small game showing the whole setup.

## Features

- **12-route campaign** across difficulty chapters, with bronze/silver/gold medal targets, unlocks, and a practice mode with checkpoint reloads.
- **Physics-driven movement**: jump buffering, coyote time, a chargeable blast "surge", boost pads, fans, flow streams, bumpers, trapdoors, moving platforms, and hazards.
- **Power-ups**: Super Jump, Super Speed, Super Bounce, Gyrocopter, and time-travel clocks.
- **Ghost racing**: your best run is recorded and replayed so you can race yourself.
- **Customization**: unlockable marble skins and trails.
- **Forge**, an in-game level editor: fly-cam building, a searchable object palette, ghost placement preview, undo/redo with a history scrubber, a measure tool, align/distribute, user prefabs, autosave, and one-key switching between Build and Play.
- **Standalone level editor** (`editor.html`) for authoring the shipped `.level.json` campaign files.
- **Community levels** (optional): publish and browse player-made levels through a Supabase backend. The game runs fine without it.
- **Keyboard, mouse, and gamepad** support, including controller rumble.
- **Procedural audio**: all sound effects are synthesized at runtime, so there are no audio assets.

## Quick Start

Requires **Node.js 22.12+** (the exact version is pinned in `.nvmrc`).

```bash
git clone https://github.com/jhando95/got-motion.git
cd got-motion
nvm use        # optional, if you use nvm
npm install
npm run game   # opens http://127.0.0.1:5173/
```

The standalone level editor runs with `npm run editor` (http://127.0.0.1:5173/editor.html).

## Controls

| Action | Keyboard + Mouse | Gamepad |
| --- | --- | --- |
| Drive / steer | `W` `A` `S` `D` or arrow keys | Left stick / D-pad |
| Jump | `Space` | A |
| Blast (surge) | `Shift` | RT / RB |
| Use power-up | `E` | X |
| Rotate camera | Hold left mouse + drag | Right stick |
| Reset camera | `C` | Right stick click |
| Restart route | `R` | Y |
| Reload practice checkpoint | `T` | LB |
| Menu | `Esc` / `M` | Start |
| Performance overlay | `P` | Back / Select |

**Forge:** click the canvas for mouse-look, `WASD` to fly, `Q` for the object palette, click to place, `Tab` to switch Build/Play, `Ctrl+Z` / `Ctrl+Shift+Z` to undo/redo, `Ctrl+S` to save, `Esc` to release the mouse. The full list is in the in-game Settings screen.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run game` | Dev server, opens the game |
| `npm run editor` | Dev server, opens the standalone level editor |
| `npm run typecheck` | Type-check with `tsc` |
| `npm run build` | Type-check and produce a production build in `dist/` |
| `npm run preview:game` | Serve the production build locally |
| `npm test` | Run everything: unit tests, `web-game-harness` tests, and the browser smoke tests (needs `npm run build` first) |
| `npm run test:unit` | Fast unit tests for levels, the level format, Forge undo/redo, and medals (no browser) |
| `npm run test:harness` | Test the `web-game-harness` package only |
| `npm run test:example` | Test the `examples/dodge` game |
| `npm run verify:community` | Read-only check of your Supabase setup |

### Tests

Unit tests (`tests/unit/`, run with [Vitest](https://vitest.dev/)) check every campaign level's layout and medal targets, the `.level.json` format, Forge's undo/redo commands, campaign progress, and the math helpers. They run in about a second and need no browser.

The smoke tests in `tests/` start a `vite preview` server and drive the built game in headless Chromium through Playwright. They exercise the title screen, Forge (palette, placement, undo history, measure, align, prefabs, autosave, save), the campaign (menu launch, countdown, driving, pause), and the Community offline state. They also fail on any console error. The campaign test also checks determinism: replaying the same inputs must give exactly the same marble state, however much real time passes in between.

```bash
npx playwright install chromium   # first time only
npm run build
npm test
```

To use a Chromium that's already installed, set `CHROMIUM_PATH=/path/to/chromium`.

The game exposes `window.render_game_to_text()` (a JSON snapshot of game state) and `window.advanceTime(ms)` (deterministic stepping). The tests drive these hooks through [`web-game-harness`](./packages/web-game-harness), which also handles server startup and browser launch.

## Project Structure

```
index.html            Game entry point
editor.html           Standalone level editor entry point
src/
  game/               Runtime orchestration, simulation, input, campaign content
  physics/            Rapier world and marble body
  render/             Three.js scene, camera rig, world visuals
  ui/                 HUD and menu overlays
  forge/              In-game level editor
  editor/             Standalone level editor
  shared/             Code shared by both editors
  community/          Optional Supabase-backed level sharing
  audio/              Procedural audio
packages/
  web-game-harness/   Reusable game-testing library (published to npm separately)
examples/
  dodge/              Small game showing how to test with web-game-harness
supabase/migrations/  Database schema for Community
tests/                Playwright smoke tests
docs/                 Design specs, implementation plans, and the development log
```

See [src/README.md](./src/README.md) for architecture notes and [docs/DEVLOG.md](./docs/DEVLOG.md) for the full development history.

### Level files

Campaign routes can be authored in the standalone editor and saved as `.level.json` files in `src/game/content/serialized/levels/`, where they are picked up automatically. Browser drafts and autosaves live in `localStorage`, so use **Save File** / **Download JSON** for anything you want to keep or commit.

## Community Hosting (optional)

The Community tab uses [Supabase](https://supabase.com). Without it, the tab shows an "offline" banner and everything else works normally.

1. Create a free Supabase project. Copy the **Project URL** and **anon public** key from **Settings → API**.
2. `cp .env.example .env` and fill in both values. `.env` is gitignored.
3. In **SQL Editor**, run `supabase/migrations/20260414_community_levels.sql`.
4. Under **Authentication → Providers**, enable GitHub, Google, and/or Discord with OAuth apps from each provider, using the callback URL Supabase shows you.
5. Under **Authentication → URL Configuration**, add `http://localhost:5173/**` and `http://127.0.0.1:5173/**` as redirect URLs.
6. Run `npm run verify:community`. This is a read-only check of your env, tables, RLS policies, and RPC.
7. Restart `npm run game`, sign in, and publish a Forge level or two as seed content.

## Deployment

Every push to `main` builds and deploys the game to GitHub Pages using [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml). The workflow enables Pages automatically on its first run. The PWA manifest and service worker (`public/`) make the deployed site installable on desktop and mobile through the browser's **Install** / **Add to Home Screen** option.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) to get started, and follow the [Code of Conduct](./CODE_OF_CONDUCT.md). Report security issues privately as described in [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE) © Jeff Handorff
