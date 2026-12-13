// The GitHub Action and the shared signal gathering, against a fake GitHub API.
import { test } from "node:test";
import assert from "node:assert/strict";
import { formatOutputs, githubRequest, runHealthCheck } from "../action/main.mjs";
import { CHECKS } from "../site/health.js";

const now = new Date("2026-12-13T00:00:00Z");
const tree = (...paths) => ({
  tree: paths.map((path) => (path.endsWith("/") ? { path: path.slice(0, -1), type: "tree", sha: `sha-${path}` } : { path, type: "blob" })),
});

/** A fake api.github.com: path → JSON, anything else is a 404. Records requests. */
function fakeApi(routes) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    const path = url.replace("https://api.github.com", "");
    calls.push({ path, headers: options.headers });
    const body = routes[path];
    return body === undefined
      ? { ok: false, status: 404, json: async () => ({}) }
      : { ok: true, status: 200, json: async () => body };
  };
  return { fetchImpl, calls };
}

const repo = {
  full_name: "acme/widget",
  name: "widget",
  owner: { login: "acme" },
  default_branch: "main",
  description: "Makes widgets.",
  topics: ["widgets"],
  archived: false,
  license: { spdx_id: "Apache-2.0" },
  pushed_at: "2026-12-01T00:00:00Z",
};

const routes = {
  "/repos/acme/widget": repo,
  "/repos/acme/widget/git/trees/main": tree("README.md", "LICENSE", "CONTRIBUTING.md", ".github/", "docs/"),
  "/repos/acme/widget/git/trees/sha-.github/?recursive=1": tree("workflows/", "workflows/ci.yml", "dependabot.yml"),
  "/repos/acme/widget/git/trees/sha-docs/": tree("CHANGELOG.md"),
  "/repos/acme/widget/releases?per_page=1": [],
  "/repos/acme/.github/git/trees/HEAD": tree("CODE_OF_CONDUCT.md", "SECURITY.md"),
};

test("checks a repository through the API, including the owner's defaults", async () => {
  const { fetchImpl, calls } = fakeApi(routes);
  const result = await runHealthCheck({
    repository: "https://github.com/acme/widget",
    request: githubRequest("secret-token", fetchImpl),
    entries: [{ name: "Release Drafter", repo: "release-drafter/release-drafter", description: "x", category: "releases" }],
    siteUrl: "https://example.org/",
    now,
  });
  assert.deepEqual(result.outputs.missing.split(","), ["issue-templates", "pr-template", "code-scanning", "funding"]);
  assert.equal(result.outputs.total, String(CHECKS.length));
  assert.equal(result.outputs.passed, String(CHECKS.length - 4));
  assert.match(result.outputs.badge, /^\[!\[Open-source health: \d+ of \d+ checks pass\]\(https:\/\/img\.shields\.io\/badge\/.+\)\]\(https:\/\/example\.org\/check\.html\?repo=/);
  assert.equal(result.belowMinimum, false);
  assert.match(result.report, /\| Code of conduct \| ✅ \(from the owner's `\.github` repository\) \|/);
  assert.match(result.report, /\| Releases with notes \| ✅ \|/);
  assert.ok(calls.every((call) => call.headers.authorization === "Bearer secret-token"));
  assert.ok(calls.length <= 8, `${calls.length} requests`);
});

test("a score below min-score is reported", async () => {
  const { fetchImpl } = fakeApi(routes);
  const result = await runHealthCheck({ repository: "acme/widget", request: githubRequest("", fetchImpl), minScore: 90, siteUrl: "https://example.org/", now });
  assert.equal(result.belowMinimum, true);
});

test("a missing repository or a bad name is an error", async () => {
  const { fetchImpl } = fakeApi({});
  await assert.rejects(
    runHealthCheck({ repository: "acme/nothing", request: githubRequest("", fetchImpl), siteUrl: "https://example.org/" }),
    /Repository not found: acme\/nothing/,
  );
  await assert.rejects(runHealthCheck({ repository: "nonsense", request: githubRequest("", fetchImpl) }), /not a repository/);
});

test("no token means no authorization header", async () => {
  const { fetchImpl, calls } = fakeApi(routes);
  await githubRequest("", fetchImpl)("/repos/acme/widget");
  assert.equal(calls[0].headers.authorization, undefined);
});

test("outputs with newlines use a delimiter", () => {
  const text = formatOutputs({ score: "85", report: "line one\nline two" });
  assert.match(text, /^score=85\n/);
  const [, delimiter] = /report<<(\S+)\n/.exec(text);
  assert.ok(text.endsWith(`line one\nline two\n${delimiter}\n`));
});
