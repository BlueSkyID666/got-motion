import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { badgeColor, badgeMarkdown, badgeUrl, CHECKS, evaluate, needsOwnerDefaults, parseRepo, pathsFrom, recommend, renderReport } from "../site/health.js";
import { listEntries, readDirectory } from "../scripts/lib.mjs";

const directory = await readDirectory(fileURLToPath(new URL("../data", import.meta.url)));
const entries = listEntries(directory);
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
  ".github/workflows/codeql.yml",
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

test("code scanning recognises scanner workflow names with YAML extensions", () => {
  for (const name of ["codeql.yml", "codeql-analysis.yml", "scorecard.yaml", "semgrep.yml", "trivy-scan.yaml"]) {
    const paths = new Set([`.github/workflows/${name}`]);
    assert.ok(!failing(evaluate({ repo: healthyRepo, paths, releases: 0 }, now)).includes("code-scanning"), name);
  }
  const paths = new Set(pathsFrom([{ path: "workflows/CodeQL-Analysis.YML", type: "blob" }], ".github/"));
  assert.ok(!failing(evaluate({ repo: healthyRepo, paths, releases: 0 }, now)).includes("code-scanning"));
});

test("code scanning ignores unrelated workflows, directories and non-workflow files", () => {
  for (const path of [".github/workflows/ci.yml", "docs/codeql.yml", ".github/workflows/semgrep/", ".github/workflows/trivy.txt", ".github/workflows/nested/scorecard.yml"]) {
    const paths = new Set([path]);
    assert.ok(failing(evaluate({ repo: healthyRepo, paths, releases: 0 }, now)).includes("code-scanning"), path);
  }
  assert.ok(failing(evaluate({ repo: healthyRepo, paths: new Set(), releases: 0 }, now)).includes("code-scanning"));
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

test("community files from the owner's .github repository count, marked as inherited", () => {
  const paths = new Set(["readme.md", "license", "contributing.md"]);
  const ownerPaths = new Set(["code_of_conduct.md", ".github/security.md", "license", "readme.md", ".github/funding.yml"]);
  const repo = { ...healthyRepo, name: "widget" };
  assert.equal(needsOwnerDefaults({ repo, paths, releases: 0 }, now), true);

  const evaluation = evaluate({ repo, paths, ownerPaths, releases: 0 }, now);
  const byId = Object.fromEntries(evaluation.results.map((r) => [r.check.id, r]));
  assert.deepEqual([byId["code-of-conduct"].passed, byId["code-of-conduct"].inherited], [true, true]);
  assert.deepEqual([byId["security-policy"].passed, byId["security-policy"].inherited], [true, true]);
  assert.deepEqual([byId.funding.passed, byId.funding.inherited], [true, true]);
  assert.deepEqual([byId.contributing.passed, byId.contributing.inherited], [true, false]);
  assert.equal(byId["issue-templates"].passed, false);

  const report = renderReport("acme/widget", evaluation, entries, "https://example.org/");
  assert.match(report, /\| Code of conduct \| ✅ \(from the owner's `\.github` repository\) \|/);
});

test("the owner's defaults can sit at the root, in .github/ or in docs/", () => {
  const repo = { ...healthyRepo, name: "widget" };
  for (const ownerPaths of [
    new Set(["funding.yml", "issue_template/", "issue_template/bug.yml"]),
    new Set([".github/funding.yml", ".github/issue_template/"]),
    new Set(["docs/funding.yml", "docs/issue_template/"]),
  ]) {
    const ids = failing(evaluate({ repo, paths: new Set(), ownerPaths, releases: 0 }, now));
    assert.ok(!ids.includes("funding"), [...ownerPaths].join());
    assert.ok(!ids.includes("issue-templates"), [...ownerPaths].join());
  }
});

test("a license or README in the owner's .github repository does not count", () => {
  const ownerPaths = new Set(["license", "readme.md"]);
  const repo = { ...healthyRepo, license: null, name: "widget" };
  const ids = failing(evaluate({ repo, paths: new Set(), ownerPaths, releases: 0 }, now));
  assert.ok(ids.includes("license"));
  assert.ok(ids.includes("readme"));
});

test("the owner's .github repository is only fetched when it could help", () => {
  const repo = { ...healthyRepo, name: "widget" };
  assert.equal(needsOwnerDefaults({ repo, paths: healthyPaths, releases: 1 }, now), false);
  assert.equal(needsOwnerDefaults({ repo: { ...repo, name: ".github" }, paths: new Set(), releases: 0 }, now), false);
});

test("parseRepo accepts owner/name, links and git URLs", () => {
  assert.equal(parseRepo("eslint/eslint"), "eslint/eslint");
  assert.equal(parseRepo(" https://github.com/eslint/eslint/tree/main/docs?x=1 "), "eslint/eslint");
  assert.equal(parseRepo("github.com/rust-lang/mdBook.git"), "rust-lang/mdBook");
  assert.equal(parseRepo("git@github.com:owner/repo.git"), "owner/repo");
  assert.equal(parseRepo("not a repo"), null);
  assert.equal(parseRepo(""), null);
});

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

test("the README badge shows the result and links back to the check", () => {
  const evaluation = { score: 86, passed: 12, total: 14 };
  assert.equal(badgeUrl(evaluation), "https://img.shields.io/badge/open--source%20health-12%2F14-green");
  assert.equal(
    badgeMarkdown("acme/my_widget", evaluation, "https://example.org/"),
    "[![Open-source health: 12 of 14 checks pass](https://img.shields.io/badge/open--source%20health-12%2F14-green)](https://example.org/check.html?repo=acme%2Fmy_widget)",
  );
});

test("badge colours follow the score", () => {
  assert.deepEqual([100, 90, 89, 75, 74, 50, 49, 25, 24, 0].map(badgeColor), [
    "brightgreen", "brightgreen", "green", "green", "yellow", "yellow", "orange", "orange", "red", "red",
  ]);
});
