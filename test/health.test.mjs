import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { CHECKS, evaluate, parseRepo, pathsFrom, recommend, renderReport } from "../site/health.js";
import { listEntries, readDirectory } from "../scripts/lib.mjs";

const now = new Date("2026-12-13T00:00:00Z");
const healthyRepo = {
  full_name: "acme/widget",
  description: "Makes widgets.",
  topics: ["widgets"],
  archived: false,
  license: { spdx_id: "MIT" },
  pushed_at: "2026-12-01T00:00:00Z",
};
const healthyPaths = new Set([
  "readme.md",
  "license",
  "contributing.md",
  "code_of_conduct.md",
  "security.md",
  "changelog.md",
  ".github/",
  ".github/issue_template/",
  ".github/issue_template/bug.yml",
  ".github/pull_request_template.md",
  ".github/workflows/",
  ".github/workflows/ci.yml",
  ".github/dependabot.yml",
  ".github/funding.yml",
]);

const failing = (evaluation) => evaluation.results.filter((r) => !r.passed).map((r) => r.check.id);

test("a well-kept repository passes every check", () => {
  const evaluation = evaluate({ repo: healthyRepo, paths: healthyPaths, releases: 1 }, now);
  assert.deepEqual(failing(evaluation), []);
  assert.equal(evaluation.score, 100);
  assert.equal(evaluation.total, CHECKS.length);
});

test("an empty, long-quiet repository fails every check", () => {
  const repo = { full_name: "acme/empty", archived: false, pushed_at: "2020-01-01T00:00:00Z", topics: [] };
  const evaluation = evaluate({ repo, paths: new Set(), releases: 0 }, now);
  assert.equal(evaluation.passed, 0);
  assert.equal(evaluation.score, 0);
});

test("files are found at the root, in .github/ and in docs/, in any case and extension", () => {
  const repo = { ...healthyRepo, license: null };
  const paths = new Set(pathsFrom([
    { path: "README.rst", type: "blob" },
    { path: "LICENSE-APACHE", type: "blob" },
  ]).concat(
    pathsFrom([{ path: "CONTRIBUTING.md", type: "blob" }, { path: "SECURITY.md", type: "blob" }], ".github/"),
    pathsFrom([{ path: "CODE-OF-CONDUCT.md", type: "blob" }, { path: "CHANGELOG.md", type: "blob" }], "docs/"),
  ));
  const ids = failing(evaluate({ repo, paths, releases: 0 }, now));
  for (const id of ["readme", "license", "contributing", "code-of-conduct", "security-policy", "releases"]) {
    assert.ok(!ids.includes(id), `${id} should pass`);
  }
});

test("a directory named like a document does not count as the document", () => {
  const ids = failing(evaluate({ repo: healthyRepo, paths: new Set(["security/", "docs/contributing/"]), releases: 0 }, now));
  assert.ok(ids.includes("security-policy"));
  assert.ok(ids.includes("contributing"));
});

test("CI and dependency updates are recognised outside GitHub Actions", () => {
  for (const path of [".gitlab-ci.yml", ".circleci/", "jenkinsfile"]) {
    assert.ok(!failing(evaluate({ repo: healthyRepo, paths: new Set([path]), releases: 0 }, now)).includes("ci"), path);
  }
  for (const path of ["renovate.json", ".github/renovate.json5", ".renovaterc"]) {
    const ids = failing(evaluate({ repo: healthyRepo, paths: new Set([path]), releases: 0 }, now));
    assert.ok(!ids.includes("dependency-updates"), path);
  }
});

test("an archived or quiet repository is not active", () => {
  const archived = evaluate({ repo: { ...healthyRepo, archived: true }, paths: healthyPaths, releases: 1 }, now);
  assert.deepEqual(failing(archived), ["active"]);
  const quiet = evaluate({ repo: { ...healthyRepo, pushed_at: "2026-01-01T00:00:00Z" }, paths: healthyPaths, releases: 1 }, now);
  assert.deepEqual(failing(quiet), ["active"]);
});

test("a license GitHub cannot classify still counts when a license file exists", () => {
  const repo = { ...healthyRepo, license: { spdx_id: "NOASSERTION" } };
  assert.ok(!failing(evaluate({ repo, paths: new Set(["copying"]), releases: 0 }, now)).includes("license"));
  assert.ok(failing(evaluate({ repo, paths: new Set(), releases: 0 }, now)).includes("license"));
});

test("parseRepo accepts owner/name, links and git URLs", () => {
  assert.equal(parseRepo("eslint/eslint"), "eslint/eslint");
  assert.equal(parseRepo(" https://github.com/eslint/eslint/tree/main/docs?x=1 "), "eslint/eslint");
  assert.equal(parseRepo("github.com/rust-lang/mdBook.git"), "rust-lang/mdBook");
  assert.equal(parseRepo("git@github.com:owner/repo.git"), "owner/repo");
  assert.equal(parseRepo("not a repo"), null);
  assert.equal(parseRepo(""), null);
});

const directory = await readDirectory(fileURLToPath(new URL("../data", import.meta.url)));
const entries = listEntries(directory);

test("every tool a check recommends is listed in the directory", () => {
  const listed = new Set(entries.map((entry) => entry.repo.toLowerCase()));
  for (const check of CHECKS) {
    assert.ok(directory.categories.some((category) => category.id === check.category), `${check.id}: unknown category`);
    for (const repo of check.tools) assert.ok(listed.has(repo.toLowerCase()), `${check.id}: ${repo} is not in data/`);
  }
});

test("recommendations are the check's own picks, falling back to its category", () => {
  const check = CHECKS.find((c) => c.id === "dependency-updates");
  assert.deepEqual(recommend(check, entries).map((entry) => entry.repo), ["renovatebot/renovate", "dependabot/dependabot-core"]);
  const orphan = { ...check, tools: ["nobody/unlisted"] };
  const fallback = recommend(orphan, entries);
  assert.equal(fallback.length, 3);
  assert.ok(fallback.every((entry) => entry.category === "automation"));
});

test("the Markdown report lists every check and links tools for the gaps", () => {
  const evaluation = evaluate({ repo: healthyRepo, paths: new Set(["readme.md"]), releases: 0 }, now);
  const report = renderReport("acme/widget", evaluation, entries, "https://example.org/");
  assert.match(report, /^## Open-source health check: acme\/widget/);
  assert.equal(report.match(/^\| (?!Check|---)/gm).length, CHECKS.length);
  assert.match(report, /\*\*Security policy:\*\*.*Try: \[/);
  assert.match(report, /https:\/\/example\.org\/check\.html\?repo=acme%2Fwidget/);
});
