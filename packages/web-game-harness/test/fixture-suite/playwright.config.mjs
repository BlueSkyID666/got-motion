// Runs web-game-harness/test the way a game project would use it.
import { defineConfig } from "@playwright/test";
import { SOFTWARE_WEBGL_ARGS } from "../../dist/test.js";

const port = 4179;

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.mjs",
  workers: 1,
  reporter: process.env.CI ? "list" : "line",
  outputDir: "../../output/fixture-suite",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    gameUrl: "/test/fixtures/game.html?test",
    launchOptions: {
      args: SOFTWARE_WEBGL_ARGS,
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    },
  },
  webServer: {
    command: `node serve.mjs ${port}`,
    cwd: import.meta.dirname,
    url: `http://127.0.0.1:${port}/test/fixtures/game.html`,
    reuseExistingServer: false,
  },
});
