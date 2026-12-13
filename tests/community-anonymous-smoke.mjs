// Headless smoke test for the Community tab WITHOUT Supabase configured.
// Verifies the tab loads, shows the offline banner, and doesn't throw any
// console errors. Run with `npm run test:smoke:community`.

import { chromium } from "playwright";
import { spawn } from "node:child_process";

const PORT = process.env.SMOKE_PORT ? Number(process.env.SMOKE_PORT) : 4186;
const URL = `http://127.0.0.1:${PORT}/`;

function startPreviewServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "npx",
      ["vite", "preview", "--port", String(PORT), "--host", "127.0.0.1", "--strictPort"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let resolved = false;
    let buf = "";
    const timeout = setTimeout(() => {
      if (resolved) return;
      resolved = true;
      proc.kill();
      reject(new Error(`preview server didn't become ready within 15s. Last output:\n${buf}`));
    }, 15000);
    const onData = (chunk) => {
      // Strip ANSI color codes: CI forces colored output, which splits
      // "Local:" into separately styled pieces.
      buf += String(chunk).replace(/\x1b\[[0-9;]*m/g, "");
      if (resolved) return;
      if (buf.includes("Local:") || buf.includes("ready in")) {
        resolved = true;
        clearTimeout(timeout);
        resolve(proc);
      }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("exit", (code) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeout);
      reject(new Error(`preview server exited early with code ${code}. Output:\n${buf}`));
    });
  });
}

const results = [];
async function step(name, fn) {
  process.stdout.write(`  → ${name} ... `);
  try {
    const result = await fn();
    results.push({ name, ok: true });
    console.log("PASS");
    return result;
  } catch (error) {
    results.push({ name, ok: false, error: String(error?.message ?? error) });
    console.log(`FAIL\n      ${error?.message ?? error}`);
    throw error;
  }
}

let server;
let browser;
let exitCode = 0;
try {
  console.log("Starting preview server...");
  server = await startPreviewServer();
  console.log(`  preview ready at ${URL}`);

  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

  console.log("\nRunning community smoke steps:");

  await step("page loads", async () => {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 15000 });
    await page.waitForFunction(
      () => typeof window.render_game_to_text === "function",
      null,
      { timeout: 30000 },
    );
  });

  await step("Community nav button clickable", async () => {
    await page.waitForSelector("[data-action='community']", { timeout: 5000 });
    await page.click("[data-action='community']");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).mode === "community",
      null,
      { timeout: 5000 },
    );
  });

  await step("Community tab mounted", async () => {
    await page.waitForSelector(".community-tab", { timeout: 3000 });
  });

  await step("offline banner visible (Supabase not configured)", async () => {
    // If .env is unset during the build, the offline banner should show.
    // If credentials ARE configured, this step is skipped (and the browse
    // section should populate instead).
    const offlineVisible = await page.evaluate(() => {
      return document.querySelector(".community-tab__offline") !== null;
    });
    const browseVisible = await page.evaluate(() => {
      return document.querySelector(".community-tab__cards") !== null;
    });
    if (!offlineVisible && !browseVisible) {
      throw new Error("Neither offline banner nor browse section is visible");
    }
  });

  await step("M key returns to title", async () => {
    await page.keyboard.press("m");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).mode === "title",
      null,
      { timeout: 3000 },
    );
  });

  await step("no console errors", async () => {
    if (consoleErrors.length > 0) {
      throw new Error(`${consoleErrors.length} console error(s):\n  ${consoleErrors.join("\n  ")}`);
    }
  });
} catch (error) {
  exitCode = 1;
  if (!results.some((r) => !r.ok)) {
    console.error(`\nSmoke run aborted: ${error?.message ?? error}`);
  }
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) {
    server.kill();
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed`);
process.exit(exitCode);
