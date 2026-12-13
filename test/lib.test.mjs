import { test } from "node:test";
import assert from "node:assert/strict";
import { listEntries, validateDirectory, validateEntry } from "../scripts/lib.mjs";

const good = {
  name: "Release Drafter",
  repo: "release-drafter/release-drafter",
  description: "Drafts release notes from merged pull requests as they land.",
};

function directory(overrides = {}) {
  return {
    categories: [{ id: "releases", title: "Releases", description: "Ship versions." }],
    entriesByCategory: { releases: [good] },
    ...overrides,
  };
}

test("a well-formed entry and directory have no problems", () => {
  assert.deepEqual(validateEntry(good), []);
  assert.deepEqual(validateEntry({ ...good, url: "https://example.org" }), []);
  assert.deepEqual(validateEntry({ ...good, license: "Apache-2.0 AND CC-BY-4.0" }), []);
  assert.deepEqual(validateDirectory(directory()), []);
});

test("entry fields are checked with messages a contributor can act on", () => {
  const cases = [
    [{ ...good, name: "" }, /name is required/],
    [{ ...good, repo: "https://github.com/a/b" }, /owner\/name/],
    [{ ...good, url: "http://example.org" }, /https/],
    [{ ...good, url: "https://github.com/a/b" }, /leave it out/],
    [{ ...good, license: "MIT license" }, /SPDX/],
    [{ ...good, description: "Too short." }, /20–140 characters/],
    [{ ...good, description: "drafts release notes from merged pull requests." }, /capital/],
    [{ ...good, description: "Drafts release notes from merged pull requests" }, /period/],
    [{ ...good, description: "The best way to draft release notes from PRs." }, /praise/],
    [{ ...good, description: "Drafts release notes  from merged pull requests." }, /extra spaces/],
  ];
  for (const [entry, pattern] of cases) {
    const problems = validateEntry(entry);
    assert.ok(problems.some((problem) => pattern.test(problem)), `${JSON.stringify(entry)} → ${problems}`);
  }
});

test("duplicates are caught across categories, ignoring case", () => {
  const problems = validateDirectory(
    directory({
      categories: [
        { id: "releases", title: "Releases", description: "Ship versions." },
        { id: "automation", title: "Automation", description: "Automate chores." },
      ],
      entriesByCategory: {
        releases: [good],
        automation: [{ ...good, repo: "Release-Drafter/Release-Drafter", name: "Other" }],
      },
    }),
  );
  assert.deepEqual(problems, [
    'automation.yml, "Other": Release-Drafter/Release-Drafter is already listed in releases.yml',
  ]);
});

test("categories and files must match, and unknown fields are rejected", () => {
  const problems = validateDirectory({
    categories: [
      { id: "releases", title: "Releases", description: "Ship versions." },
      { id: "Bad Id", title: "Bad", description: "Bad." },
      { id: "missing", title: "Missing", description: "No file.", icon: "x" },
    ],
    entriesByCategory: { releases: [{ ...good, stars: 5 }], orphan: [] },
  });
  assert.ok(problems.includes("categories.yml, item 2: id must be lowercase words joined by hyphens, like \"code-quality\""));
  assert.ok(problems.includes("categories.yml, item 3: data/missing.yml is missing"));
  assert.ok(problems.includes('categories.yml, item 3: unknown field "icon"'));
  assert.ok(problems.includes("orphan.yml: not listed in categories.yml"));
  assert.ok(problems.includes('releases.yml, "Release Drafter": unknown field "stars"'));
});

test("listEntries follows category order and tags each entry", () => {
  const entries = listEntries({
    categories: [
      { id: "b", title: "B", description: "B." },
      { id: "a", title: "A", description: "A." },
    ],
    entriesByCategory: { a: [{ name: "One" }], b: [{ name: "Two" }] },
  });
  assert.deepEqual(entries, [
    { name: "Two", category: "b" },
    { name: "One", category: "a" },
  ]);
});
