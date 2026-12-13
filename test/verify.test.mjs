import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, classifyWebsite, fetchWebsite, mapLimit, renderReport, STALE_AFTER_DAYS, statsFor } from "../scripts/verify.mjs";

const now = new Date("2026-06-01T00:00:00Z");
const entry = { name: "Tool", repo: "owner/tool", category: "testing" };
const healthy = {
  full_name: "owner/tool",
  archived: false,
  license: { spdx_id: "MIT" },
  pushed_at: "2026-05-01T00:00:00Z",
  stargazers_count: 1234,
};

test("a healthy repository has no findings", () => {
  assert.deepEqual(classify(entry, healthy, now), []);
  assert.deepEqual(classify(entry, { ...healthy, full_name: "Owner/Tool" }, now), [], "case changes are fine");
});

test("each problem is reported", () => {
  assert.deepEqual(classify(entry, null, now), [{ level: "error", message: "repository not found" }]);
  const old = new Date(now.getTime() - (STALE_AFTER_DAYS + 10) * 86_400_000).toISOString();
  const messages = classify(
    entry,
    { ...healthy, archived: true, full_name: "new-owner/tool", license: { spdx_id: "NOASSERTION" }, pushed_at: old },
    now,
  ).map((finding) => finding.message);
  assert.deepEqual(messages, [
    "repository is archived",
    "repository moved to new-owner/tool",
    "GitHub detects no open-source license; add `license:` if you have checked it",
    `no commits for ${STALE_AFTER_DAYS + 10} days`,
  ]);
  assert.deepEqual(
    classify(entry, { ...healthy, license: null }, now).map((finding) => finding.message),
    ["GitHub detects no open-source license; add `license:` if you have checked it"],
  );
  assert.deepEqual(classify({ ...entry, license: "BSD-2-Clause" }, { ...healthy, license: { spdx_id: "NOASSERTION" } }, now), []);
});

test("the report lists only entries with findings", () => {
  const clean = renderReport([{ entry, findings: [] }], now);
  assert.match(clean, /Checked 1 entries on 2026-06-01/);
  assert.match(clean, /Every entry is reachable/);

  const report = renderReport(
    [
      { entry, findings: [{ level: "error", message: "repository not found" }] },
      { entry: { ...entry, name: "Fine" }, findings: [] },
    ],
    now,
  );
  assert.match(report, /\| \[Tool\]\(https:\/\/github.com\/owner\/tool\) \| `data\/testing.yml` \| ❌ repository not found \|/);
  assert.doesNotMatch(report, /Fine/);
});

test("stats keep what the website shows", () => {
  assert.deepEqual(statsFor(healthy), { stars: 1234, pushedAt: "2026-05-01T00:00:00Z", license: "MIT", archived: false });
  assert.equal(statsFor({ ...healthy, license: null }, { license: "CC0-1.0" }).license, "CC0-1.0");
});

test("websites are reported only when the page is gone or the site is down", () => {
  const url = "https://example.org";
  for (const status of [200, 204, 301, 401, 403, 429]) assert.deepEqual(classifyWebsite(url, { status }), [], String(status));
  assert.deepEqual(classifyWebsite(url, { status: 404 }), [{ level: "warning", message: "website https://example.org answers 404 (page gone)" }]);
  assert.match(classifyWebsite(url, { status: 410 })[0].message, /410 \(page gone\)/);
  assert.match(classifyWebsite(url, { status: 503 })[0].message, /503 \(server error\)/);
  assert.deepEqual(classifyWebsite(url, { error: "ENOTFOUND" }), [
    { level: "warning", message: "website https://example.org could not be reached (ENOTFOUND)" },
  ]);
});

test("a website is asked with HEAD, then GET when HEAD is refused", async () => {
  const calls = [];
  const fake = (answers) => async (url, options) => {
    calls.push(options.method);
    return { status: answers[options.method] };
  };
  assert.deepEqual(await fetchWebsite("https://example.org", fake({ HEAD: 200 })), { status: 200 });
  assert.deepEqual(calls, ["HEAD"]);
  calls.length = 0;
  assert.deepEqual(await fetchWebsite("https://example.org", fake({ HEAD: 405, GET: 200 })), { status: 200 });
  assert.deepEqual(calls, ["HEAD", "GET"]);
});

test("network failures become an error code, not an exception", async () => {
  const failing = async () => {
    throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
  };
  assert.deepEqual(await fetchWebsite("https://nowhere.invalid", failing), { error: "ENOTFOUND" });
});

test("mapLimit keeps order and never runs more than the limit at once", async () => {
  let running = 0;
  let peak = 0;
  const results = await mapLimit([5, 1, 4, 2, 3], 2, async (n) => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, n));
    running--;
    return n * 10;
  });
  assert.deepEqual(results, [50, 10, 40, 20, 30]);
  assert.equal(peak, 2);
});
