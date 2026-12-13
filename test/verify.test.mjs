import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, renderReport, STALE_AFTER_DAYS, statsFor } from "../scripts/verify.mjs";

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
