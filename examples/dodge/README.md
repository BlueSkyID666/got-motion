# Dodge: a web-game-harness example

A complete, small canvas game set up for automated testing with [`web-game-harness`](../../packages/web-game-harness). Use it as a template.

- `src/game.js`: game rules with no DOM. Seeded randomness, so a run repeats exactly.
- `src/main.js`: wires keys, the fixed-step loop and the test hooks (about 10 lines are for testing).
- `tests/dodge.spec.mjs`: `@playwright/test` tests using the `game` fixture.
- `actions/dodge-left.json`: an action script for the CLI.

```bash
npm install                       # from the repository root
npm run dev -w web-game-harness-example-dodge      # play it
npm test -w web-game-harness-example-dodge         # run the tests
npm run harness -w web-game-harness-example-dodge  # play the action script, save screenshots and state
```

Opening the page with `?test` starts the loop paused, so only the harness moves time; without it the game runs normally.
