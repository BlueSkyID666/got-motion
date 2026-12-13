/**
 * A `@playwright/test` fixture that opens the game under test and hands each
 * test a ready {@link GameHarness}.
 *
 * ```ts
 * // playwright.config.ts
 * import { defineConfig } from "@playwright/test";
 * import { SOFTWARE_WEBGL_ARGS } from "web-game-harness/test";
 * export default defineConfig({
 *   use: {
 *     baseURL: "http://localhost:5173",
 *     gameUrl: "/?test",
 *     gameReady: "ready=true",
 *     launchOptions: { args: SOFTWARE_WEBGL_ARGS },
 *   },
 * });
 *
 * // game.spec.ts
 * import { test, expect } from "web-game-harness/test";
 * test("jumping leaves the ground", async ({ game }) => {
 *   await game.runActions([{ buttons: ["space"], frames: 5 }]);
 *   expect((await game.readState<{ grounded: boolean }>()).grounded).toBe(false);
 * });
 * ```
 *
 * After each test the fixture fails it if the page logged an error or threw,
 * unless `failOnGameProblems` is false.
 */
import { expect, test as base } from "@playwright/test";
import { getStatePath, openGame, type GameHarness } from "./playwright.js";

export { expect };
export { SOFTWARE_WEBGL_ARGS, getStatePath } from "./playwright.js";
export type { GameHarness, PageProblem, TraceEntry } from "./playwright.js";

export interface GameTestOptions {
  /** Page to open, resolved against `baseURL`. Default `/`. */
  gameUrl: string;
  /**
   * Wait until the state matches before the test starts, written as
   * `path=value`: `"ready=true"`, `"scene=\"title\""` or `"level.id=1"`.
   * The value is read as JSON, or as text when it is not JSON. Default: no
   * wait beyond the hooks. (Playwright treats function-valued options as
   * fixtures, so this is a string.)
   */
  gameReady: string | undefined;
  /** Console errors and exceptions to ignore, matched against their text. */
  gameIgnoreProblems: Array<string | RegExp>;
  /** Fail the test when the page reported problems. Default true. */
  failOnGameProblems: boolean;
  /** Time allowed for the hooks, then readiness. Default 30000 ms. */
  gameTimeoutMs: number;
}

export interface GameTestFixtures {
  /** The game, opened and ready. */
  game: GameHarness;
}

/** Turn `path=value` into a check on the state. */
export function readyCheck(condition: string): (state: unknown) => boolean {
  const index = condition.indexOf("=");
  const path = condition.slice(0, Math.max(index, 0)).trim();
  if (!path) throw new Error(`gameReady must look like ready=true, got "${condition}"`);
  const raw = condition.slice(index + 1).trim();
  let expected: unknown = raw;
  try {
    expected = JSON.parse(raw);
  } catch {
    // Plain text is compared as a string.
  }
  const target = JSON.stringify(expected);
  return (state) => JSON.stringify(getStatePath(state, path)) === target;
}

export const test = base.extend<GameTestOptions & GameTestFixtures>({
  gameUrl: ["/", { option: true }],
  gameReady: [undefined, { option: true }],
  gameIgnoreProblems: [[], { option: true }],
  failOnGameProblems: [true, { option: true }],
  gameTimeoutMs: [30_000, { option: true }],
  game: async ({ page, gameUrl, gameReady, gameIgnoreProblems, failOnGameProblems, gameTimeoutMs }, use, testInfo) => {
    const game = await openGame(page, gameUrl, {
      ignoreProblems: gameIgnoreProblems,
      timeoutMs: gameTimeoutMs,
      ...(gameReady ? { ready: readyCheck(gameReady) } : {}),
    });
    await use(game);
    const problems = game.problems();
    if (problems.length > 0) {
      await testInfo.attach("game-problems.json", {
        body: JSON.stringify(problems, null, 2),
        contentType: "application/json",
      });
    }
    if (failOnGameProblems && testInfo.status === "passed") game.expectNoProblems();
  },
});
