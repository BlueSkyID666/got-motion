import { test } from "node:test";
import assert from "node:assert/strict";
import { anchor, END, renderData, renderMarkdown, replaceSection, START, toLf } from "../scripts/build.mjs";

const directory = {
  categories: [{ id: "docs", title: "Documentation & guides", description: "Write docs." }],
  entriesByCategory: {
    docs: [
      { name: "MkDocs", repo: "mkdocs/mkdocs", url: "https://www.mkdocs.org", description: "Builds docs from Markdown." },
      { name: "mdBook", repo: "rust-lang/mdBook", description: "Turns Markdown into a book." },
    ],
  },
};

test("renders a contents list and one line per entry", () => {
  assert.equal(
    renderMarkdown(directory),
    [
      "## Contents",
      "",
      "- [Documentation & guides](#documentation--guides) (2)",
      "",
      "## Documentation & guides",
      "",
      "Write docs.",
      "",
      "- [MkDocs](https://www.mkdocs.org) ([source](https://github.com/mkdocs/mkdocs)): Builds docs from Markdown.",
      "- [mdBook](https://github.com/rust-lang/mdBook): Turns Markdown into a book.",
    ].join("\n"),
  );
});

test("anchors match GitHub's heading ids", () => {
  assert.equal(anchor("CI and automation"), "ci-and-automation");
  assert.equal(anchor("Documentation & guides"), "documentation--guides");
});

test("replaces only the generated section and is stable", () => {
  const readme = `# Title\n\nIntro\n\n${START}\nold\n${END}\n\nOutro\n`;
  const once = replaceSection(readme, "NEW");
  assert.equal(once, `# Title\n\nIntro\n\n${START}\n\nNEW\n\n${END}\n\nOutro\n`);
  assert.equal(replaceSection(once, "NEW"), once);
  assert.throws(() => replaceSection("# No markers", "NEW"), /markers/);
});

test("a README checked out with CRLF line endings still matches", () => {
  const lf = replaceSection(`# Title\n\n${START}\n${END}\n`, "NEW");
  const crlf = lf.replace(/\n/g, "\r\n");
  assert.equal(replaceSection(toLf(crlf), "NEW"), lf);
});

test("data.json lists entries with their category", () => {
  const data = renderData(directory);
  assert.equal(data.entries.length, 2);
  assert.deepEqual(data.entries[1], {
    name: "mdBook",
    repo: "rust-lang/mdBook",
    description: "Turns Markdown into a book.",
    category: "docs",
  });
});
