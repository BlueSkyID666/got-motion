// The real data must always be valid, and the README must match it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { renderMarkdown, replaceSection } from "../scripts/build.mjs";
import { listEntries, readDirectory, validateDirectory } from "../scripts/lib.mjs";

const root = new URL("..", import.meta.url);
const directory = await readDirectory(fileURLToPath(new URL("data", root)));

test("data/ is valid", () => {
  assert.deepEqual(validateDirectory(directory), []);
  assert.ok(listEntries(directory).length > 0);
});

test("every category has at least two tools", () => {
  for (const category of directory.categories) {
    assert.ok((directory.entriesByCategory[category.id] ?? []).length >= 2, category.id);
  }
});

test("README.md is up to date with data/ (run npm run build)", async () => {
  const readme = await readFile(new URL("README.md", root), "utf8");
  assert.equal(replaceSection(readme, renderMarkdown(directory)), readme);
});
