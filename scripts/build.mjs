// Generates the directory section of README.md and site/data.json from data/.
//   node scripts/build.mjs          write both
//   node scripts/build.mjs --check  fail if README.md is out of date
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listEntries, readDirectory, repoUrl, validateDirectory } from "./lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const START = "<!-- directory:start (generated from data/ by scripts/build.mjs; edit data/ instead) -->";
export const END = "<!-- directory:end -->";

export function renderMarkdown(directory) {
  const lines = ["## Contents", ""];
  for (const category of directory.categories) {
    const count = directory.entriesByCategory[category.id]?.length ?? 0;
    lines.push(`- [${category.title}](#${anchor(category.title)}) (${count})`);
  }
  for (const category of directory.categories) {
    lines.push("", `## ${category.title}`, "", category.description, "");
    for (const entry of directory.entriesByCategory[category.id] ?? []) {
      const links = entry.url ? `[${entry.name}](${entry.url}) ([source](${repoUrl(entry.repo)}))` : `[${entry.name}](${repoUrl(entry.repo)})`;
      lines.push(`- ${links}: ${entry.description}`);
    }
  }
  return lines.join("\n");
}

/** GitHub's heading anchors: lowercase, punctuation dropped, spaces to hyphens. */
export function anchor(title) {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N} -]/gu, "")
    .replace(/ /g, "-");
}

/**
 * Git on Windows can check files out with CRLF line endings. Compare and write
 * with LF only, so the check gives the same answer on every platform.
 */
export const toLf = (text) => text.replace(/\r\n/g, "\n");

export async function readReadme(readmePath) {
  return toLf(await readFile(readmePath, "utf8"));
}

export function replaceSection(readme, generated) {
  const start = readme.indexOf(START);
  const end = readme.indexOf(END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`README.md must contain the markers:\n${START}\n${END}`);
  }
  return `${readme.slice(0, start + START.length)}\n\n${generated}\n\n${readme.slice(end)}`;
}

export function renderData(directory) {
  return {
    categories: directory.categories,
    entries: listEntries(directory).map(({ name, repo, url, license, description, category }) => ({
      name,
      repo,
      ...(url ? { url } : {}),
      ...(license ? { license } : {}),
      description,
      category,
    })),
  };
}

async function main() {
  const check = process.argv.includes("--check");
  const directory = await readDirectory(path.join(root, "data"));
  const problems = validateDirectory(directory);
  if (problems.length > 0) {
    console.error(`data/ has ${problems.length} problem(s):`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }

  const readmePath = path.join(root, "README.md");
  const readme = await readReadme(readmePath);
  const updated = replaceSection(readme, renderMarkdown(directory));
  const total = listEntries(directory).length;

  if (check) {
    if (updated !== readme) {
      console.error("README.md is out of date. Run `npm run build` and commit the result.");
      process.exit(1);
    }
    console.log(`README.md is up to date (${total} entries).`);
    return;
  }

  await writeFile(readmePath, updated);
  await mkdir(path.join(root, "site"), { recursive: true });
  await writeFile(path.join(root, "site", "data.json"), `${JSON.stringify(renderData(directory), null, 2)}\n`);
  console.log(`Built README.md and site/data.json (${total} entries in ${directory.categories.length} categories).`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
