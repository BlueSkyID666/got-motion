import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    // Simulated DOM: some game modules read localStorage or location at import time.
    environment: "happy-dom",
  },
});
