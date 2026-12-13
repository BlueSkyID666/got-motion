import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer, stripAnsi } from "../dist/server.js";

const node = process.execPath;

// A child that prints a coloured, Vite-style banner (the case that broke
// readiness checks matching on plain "Local:") and serves HTTP.
const coloredServer = `
const http = require("node:http");
const s = http.createServer((q, r) => r.end("ok"));
s.listen(0, "127.0.0.1", () => {
  const port = s.address().port;
  console.log("  \\x1b[32m➜\\x1b[39m  \\x1b[1mLocal\\x1b[22m:   \\x1b[36mhttp://127.0.0.1:\\x1b[1m" + port + "\\x1b[22m/\\x1b[39m");
});
`;

test("stripAnsi removes colour codes", () => {
  assert.equal(stripAnsi("\x1b[1mLocal\x1b[22m: \x1b[36mhttp://x\x1b[39m"), "Local: http://x");
});

test("detects the URL from coloured output and stops the server", async () => {
  const server = await startServer({ command: node, args: ["-e", coloredServer], timeoutMs: 10_000 });
  try {
    assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.match(server.output(), /Local:/);
    assert.equal(await (await fetch(server.url)).text(), "ok");
  } finally {
    await server.stop();
  }
  await assert.rejects(fetch(server.url));
});

test("readyPattern is matched against output without colour codes", async () => {
  const server = await startServer({ command: node, args: ["-e", coloredServer], readyPattern: /Local:\s+http/ });
  await server.stop();
});

test("url polling waits until the server answers", async () => {
  const quiet = `
    const http = require("node:http");
    setTimeout(() => http.createServer((q, r) => r.end("late")).listen(Number(process.argv[1]), "127.0.0.1"), 300);
  `;
  const port = 20000 + Math.floor(Math.random() * 20000);
  const url = `http://127.0.0.1:${port}/`;
  const server = await startServer({ command: node, args: ["-e", quiet, String(port)], url, timeoutMs: 10_000 });
  try {
    assert.equal(server.url, url);
    assert.equal(await (await fetch(url)).text(), "late");
  } finally {
    await server.stop();
  }
});

test("reports the server's output when it exits early", async () => {
  await assert.rejects(
    startServer({ command: node, args: ["-e", 'console.error("port in use"); process.exit(3)'] }),
    (error) => /exited early \(code 3\)/.test(error.message) && /port in use/.test(error.message),
  );
});

test("reports the output on timeout", async () => {
  await assert.rejects(
    startServer({ command: node, args: ["-e", 'console.log("still booting"); setInterval(() => {}, 1000)'], timeoutMs: 500 }),
    (error) => /not ready after 500 ms/.test(error.message) && /still booting/.test(error.message),
  );
});

test("reports a missing command", async () => {
  await assert.rejects(
    startServer({ command: "definitely-not-a-real-command-xyz" }),
    /could not run "definitely-not-a-real-command-xyz"/,
  );
});

test("stop() also stops servers started through a shell (grandchild processes)", async () => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "wgh-shell-"));
  const script = join(dir, "server.cjs");
  await writeFile(script, coloredServer);
  // "; true" stops the shell from exec-ing node directly, so node is a grandchild.
  const server = await startServer({ command: `"${node}" "${script}"; true`, shell: true, timeoutMs: 10_000 });
  const url = server.url;
  assert.equal(await (await fetch(url)).text(), "ok");
  await server.stop();
  await assert.rejects(fetch(url, { signal: AbortSignal.timeout(2000) }), "the grandchild server should be gone");
  await rm(dir, { recursive: true, force: true });
});
