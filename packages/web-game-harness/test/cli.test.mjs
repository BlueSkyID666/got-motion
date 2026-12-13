import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { packageRoot, serveFixtures } from "./helpers.mjs";

const run = promisify(execFile);
const cli = join(packageRoot, "dist/cli.js");
let fixtures;
let outDir;

before(async () => {
  fixtures = await serveFixtures();
  outDir = await mkdtemp(join(tmpdir(), "wgh-cli-"));
});

after(async () => {
  await fixtures?.close();
  await rm(outDir, { recursive: true, force: true });
});

test("plays the script, saving screenshots, state and a summary", async () => {
  const dir = join(outDir, "ok");
  const { stdout } = await run(process.execPath, [
    cli,
    "--url", fixtures.url("/test/fixtures/game.html?test"),
    "--actions-json", JSON.stringify({ steps: [{ buttons: ["d"], frames: 30 }] }),
    "--iterations", "2",
    "--pause-ms", "0",
    "--screenshot-dir", dir,
  ]);
  assert.match(stdout, /Pass 2\/2/);
  const files = (await readdir(dir)).sort();
  assert.deepEqual(files, ["shot-0.png", "shot-1.png", "state-0.json", "state-1.json", "summary.json"]);
  const second = JSON.parse(await readFile(join(dir, "state-1.json"), "utf8"));
  assert.equal(second.player.x, 220);
  const summary = JSON.parse(await readFile(join(dir, "summary.json"), "utf8"));
  assert.equal(summary.deterministic, true);
  assert.equal(summary.errorCount, 0);
});

test("stops and exits 2 when the page logs an error", async () => {
  const dir = join(outDir, "errors");
  await assert.rejects(
    run(process.execPath, [
      cli,
      "--url", fixtures.url("/test/fixtures/game.html"),
      "--actions-json", '[{"buttons":["x"]}]',
      "--pause-ms", "50",
      "--screenshot-dir", dir,
    ]),
    (error) => error.code === 2 && /logged 1 error/.test(error.stderr),
  );
  const errors = JSON.parse(await readFile(join(dir, "errors-0.json"), "utf8"));
  assert.match(errors[0].text, /fixture: X pressed/);
  assert.equal((await readdir(dir)).includes("shot-1.png"), false);
});

test("--ignore-error lets a known error through and --trace saves every step", async () => {
  const dir = join(outDir, "trace");
  await run(process.execPath, [
    cli,
    "--url", fixtures.url("/test/fixtures/game.html?test"),
    "--actions-json", '[{"buttons":["x"]},{"buttons":["d"],"frames":5}]',
    "--iterations", "1",
    "--pause-ms", "50",
    "--ignore-error", "X pressed",
    "--trace",
    "--screenshot-dir", dir,
  ]);
  const trace = JSON.parse(await readFile(join(dir, "trace-0.json"), "utf8"));
  assert.equal(trace.length, 2);
  assert.equal(trace[1].state.player.x, trace[0].state.player.x + 10);
  const summary = JSON.parse(await readFile(join(dir, "summary.json"), "utf8"));
  assert.equal(summary.errorCount, 0);
  assert.equal(summary.passes[0].trace, join(dir, "trace-0.json"));
});

test("--wait-for holds off until a slow-loading game is ready", async () => {
  const dir = join(outDir, "slow");
  await run(process.execPath, [
    cli,
    "--url", fixtures.url("/test/fixtures/game.html?test&slowload"),
    "--wait-for", "ready=true",
    "--actions-json", '[{"buttons":["d"],"frames":30}]',
    "--iterations", "1",
    "--pause-ms", "0",
    "--screenshot-dir", dir,
  ]);
  const state = JSON.parse(await readFile(join(dir, "state-0.json"), "utf8"));
  assert.equal(state.ready, true);
  assert.equal(state.player.x, 160);
});

test("bad usage exits 1 and prints help", async () => {
  await assert.rejects(
    run(process.execPath, [cli, "--url", "http://x"]),
    (error) => error.code === 1 && /Pass one of/.test(error.stderr) && /Usage:/.test(error.stderr),
  );
});
