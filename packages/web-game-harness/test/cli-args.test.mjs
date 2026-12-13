import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCliArgs, parseStateCondition, UsageError } from "../dist/cli-args.js";

test("accepts the original develop-web-game client flags", () => {
  const options = parseCliArgs([
    "--url", "http://localhost:5173",
    "--actions-file", "actions.json",
    "--click-selector", "#start-btn",
    "--iterations", "3",
    "--pause-ms", "250",
    "--headless", "false",
    "--screenshot-dir", "out",
  ]);
  assert.equal(options.url, "http://localhost:5173");
  assert.equal(options.actionsFile, "actions.json");
  assert.equal(options.clickSelector, "#start-btn");
  assert.equal(options.iterations, 3);
  assert.equal(options.pauseMs, 250);
  assert.equal(options.headless, false);
  assert.equal(options.screenshotDir, "out");
  assert.equal(options.failOnError, true);
});

test("parses --click, --viewport and --no-fail-on-error", () => {
  const options = parseCliArgs(["--url", "u", "--click", "120, 80", "--viewport", "800x600", "--no-fail-on-error"]);
  assert.deepEqual(options.click, { x: 120, y: 80 });
  assert.deepEqual(options.viewport, { width: 800, height: 600 });
  assert.equal(options.failOnError, false);
});

test("--trace and repeated --ignore-error", () => {
  const plain = parseCliArgs(["--url", "u", "--click", "1,1"]);
  assert.equal(plain.trace, false);
  assert.deepEqual(plain.ignoreErrors, []);
  const options = parseCliArgs(["--url", "u", "--click", "1,1", "--trace", "--ignore-error", "a", "--ignore-error", "b c"]);
  assert.equal(options.trace, true);
  assert.deepEqual(options.ignoreErrors, ["a", "b c"]);
});

test("--help returns null", () => {
  assert.equal(parseCliArgs(["--help"]), null);
});

test("rejects bad input with a clear message", () => {
  const bad = [
    [[], /--url is required/],
    [["--url", "u"], /Pass one of/],
    [["--url", "u", "--click", "1,2", "--actions-json", "[]"], /only one of/],
    [["--url", "u", "--click", "nope"], /--click must look like/],
    [["--url", "u", "--click", "1,2", "--iterations", "0"], /--iterations must be an integer >= 1/],
    [["--url", "u", "--click", "1,2", "--headless", "maybe"], /--headless must be true or false/],
    [["--url", "u", "--click", "1,2", "--viewport", "big"], /--viewport must look like/],
    [["--url"], /--url needs a value/],
    [["--url", "u", "--bogus"], /Unknown option "--bogus"/],
  ];
  for (const [argv, message] of bad) {
    assert.throws(() => parseCliArgs(argv), (error) => error instanceof UsageError && message.test(error.message));
  }
});

test("--wait-for parses JSON values and falls back to strings", () => {
  assert.deepEqual(parseStateCondition("ready=true"), { path: "ready", value: true, source: "ready=true" });
  assert.equal(parseStateCondition('mode="title"').value, "title");
  assert.equal(parseStateCondition("level.id=neon").value, "neon");
  assert.equal(parseStateCondition("lives=3").value, 3);
  assert.equal(parseCliArgs(["--url", "u", "--click", "1,2", "--wait-for", "ready=true"]).waitFor.path, "ready");
  for (const bad of ["ready", "=true", "a..b=1", "a b=1"]) {
    assert.throws(() => parseStateCondition(bad), UsageError, bad);
  }
});
