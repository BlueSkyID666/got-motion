import { defineConfig } from "@playwright/test";
import { SOFTWARE_WEBGL_ARGS } from "web-game-harness/test";

const port = 4180;

export default defineConfig({
  testDir: "tests",
  workers: 1,
  reporter: process.env.CI ? "list" : "line",
  outputDir: "output/test-results",
  webServer: {
    command: `npx vite --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !process.env.CI,
  },
  use: {
    baseURL: `http://localhost:${port}`,
    // ?test starts the game loop paused, so only the harness moves time.
    gameUrl: "/?test",
    gameReady: "ready=true",
    viewport: { width: 800, height: 600 },
    launchOptions: {
      args: SOFTWARE_WEBGL_ARGS,
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    },
  },
});
