# Contributing to Got Motion

Thanks for your interest in improving Got Motion! Bug reports, level designs, gameplay tuning, and code are all welcome.

## Ways to contribute

- **Report a bug:** open an [issue](https://github.com/jhando95/got-motion/issues/new/choose) with steps to reproduce, your browser and OS, and any console errors.
- **Suggest a feature or level idea:** open a feature request issue.
- **Submit a level:** build a route in Forge or the standalone editor, export it as `.level.json`, and open a pull request that adds it to `src/game/content/serialized/levels/`. The unit tests automatically validate every level file.
- **Send code:** for anything bigger than a small fix, open an issue first so we can agree on the approach.
- **Improve `web-game-harness`:** the testing library in `packages/web-game-harness` is useful beyond this game. Bug reports from other games are especially welcome.

## Development setup

```bash
nvm use            # Node version from .nvmrc (22.12+ required)
npm install
npm run game       # game at http://127.0.0.1:5173/
npm run editor     # standalone editor at http://127.0.0.1:5173/editor.html
```

Community features are optional. See the README if you want to work on them against your own Supabase project.

## Before opening a pull request

```bash
npm run build      # type-check + production build
npx playwright install chromium   # first time only
npm test           # browser smoke tests against the build
```

`npm test` builds and tests the `web-game-harness` package first, then runs the game's smoke tests. CI runs the same checks on every pull request.

## Guidelines

- **Keep pull requests focused.** One change per PR is easier to review.
- **Follow the existing structure.** Simulation logic goes in `src/game/simulation/`, rendering in `src/render/`, and UI in `src/ui/` or the relevant feature folder. See [src/README.md](./src/README.md).
- **Stay type-safe.** The build runs `tsc` with `noUnusedLocals` and `noUnusedParameters`.
- **Add a unit test** in `tests/unit/` for logic that doesn't need a browser (level data, commands, progression). Run `npm run test:unit`.
- **Add a smoke step** in `tests/forge-smoke.mjs` when you change Forge interactions or fix a regression there.
- **Expose state for tests.** New gameplay state should be visible through `window.render_game_to_text()` so it can be tested without pixel checks.
- **Write clear commit messages.** We use [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(forge): …`, `fix(physics): …`, or `docs: …`.
- **Never commit secrets.** `.env` is gitignored, and only the Supabase *anon* key belongs in client code.

## Code of Conduct

By participating you agree to follow the [Code of Conduct](./CODE_OF_CONDUCT.md).

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](./LICENSE).
