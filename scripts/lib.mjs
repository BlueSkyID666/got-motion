// Loading and validating the directory data in data/.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parse } from "yaml";

const ENTRY_KEYS = new Set(["name", "repo", "url", "license", "description"]);
const LICENSE_PATTERN = /^[A-Za-z0-9.+-]+( (AND|OR|WITH) [A-Za-z0-9.+-]+)*$/;
const CATEGORY_KEYS = new Set(["id", "title", "description"]);
const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const DESCRIPTION_LIMITS = { min: 20, max: 140 };

/** Read data/categories.yml and every data/<id>.yml. Throws on unreadable YAML. */
export async function readDirectory(dataDir) {
  const categories = parse(await readFile(path.join(dataDir, "categories.yml"), "utf8")) ?? [];
  const files = (await readdir(dataDir)).filter((file) => file.endsWith(".yml") && file !== "categories.yml");
  const entriesByCategory = {};
  for (const file of files) {
    const id = file.slice(0, -".yml".length);
    entriesByCategory[id] = parse(await readFile(path.join(dataDir, file), "utf8")) ?? [];
  }
  return { categories, entriesByCategory };
}

/**
 * Check the data. Returns a list of problems, each a string naming the file
 * and entry, so contributors can fix them without reading code.
 */
export function validateDirectory({ categories, entriesByCategory }) {
  const problems = [];
  if (!Array.isArray(categories)) return ["categories.yml: expected a list of categories"];

  const ids = new Set();
  categories.forEach((category, index) => {
    const where = `categories.yml, item ${index + 1}`;
    if (!category || typeof category !== "object") {
      problems.push(`${where}: expected id, title and description`);
      return;
    }
    for (const key of Object.keys(category)) {
      if (!CATEGORY_KEYS.has(key)) problems.push(`${where}: unknown field "${key}"`);
    }
    if (typeof category.id !== "string" || !ID_PATTERN.test(category.id)) {
      problems.push(`${where}: id must be lowercase words joined by hyphens, like "code-quality"`);
    } else if (ids.has(category.id)) {
      problems.push(`${where}: duplicate id "${category.id}"`);
    } else {
      ids.add(category.id);
      if (!(category.id in entriesByCategory)) problems.push(`${where}: data/${category.id}.yml is missing`);
    }
    for (const key of ["title", "description"]) {
      if (typeof category[key] !== "string" || category[key].trim() === "") {
        problems.push(`${where}: ${key} is required`);
      }
    }
  });

  for (const file of Object.keys(entriesByCategory)) {
    if (!ids.has(file)) problems.push(`${file}.yml: not listed in categories.yml`);
  }

  const seenRepos = new Map();
  const seenNames = new Map();
  for (const [categoryId, entries] of Object.entries(entriesByCategory)) {
    if (!Array.isArray(entries)) {
      problems.push(`${categoryId}.yml: expected a list of entries`);
      continue;
    }
    entries.forEach((entry, index) => {
      const label = entry && typeof entry.name === "string" ? `"${entry.name}"` : `item ${index + 1}`;
      const where = `${categoryId}.yml, ${label}`;
      if (!entry || typeof entry !== "object") {
        problems.push(`${where}: expected name, repo and description`);
        return;
      }
      for (const key of Object.keys(entry)) {
        if (!ENTRY_KEYS.has(key)) problems.push(`${where}: unknown field "${key}"`);
      }
      problems.push(...validateEntry(entry).map((problem) => `${where}: ${problem}`));

      if (typeof entry.repo === "string") {
        const key = entry.repo.toLowerCase();
        if (seenRepos.has(key)) problems.push(`${where}: ${entry.repo} is already listed in ${seenRepos.get(key)}`);
        else seenRepos.set(key, `${categoryId}.yml`);
      }
      if (typeof entry.name === "string") {
        const key = entry.name.toLowerCase();
        if (seenNames.has(key)) problems.push(`${where}: the name is already used in ${seenNames.get(key)}`);
        else seenNames.set(key, `${categoryId}.yml`);
      }
    });
  }
  return problems;
}

/** Problems with one entry's own fields. */
export function validateEntry(entry) {
  const problems = [];
  if (typeof entry.name !== "string" || entry.name.trim() === "") problems.push("name is required");
  else if (entry.name !== entry.name.trim()) problems.push("name has spaces at the start or end");

  if (typeof entry.repo !== "string" || !REPO_PATTERN.test(entry.repo)) {
    problems.push('repo must be a GitHub "owner/name", like "eslint/eslint"');
  }

  if (entry.url !== undefined) {
    let url;
    try {
      url = new URL(entry.url);
    } catch {
      problems.push("url is not a valid URL");
    }
    if (url && url.protocol !== "https:") problems.push("url must start with https://");
    if (url && url.hostname === "github.com") problems.push("url is for a project website; leave it out when it would be the GitHub repo");
  }

  if (entry.license !== undefined && (typeof entry.license !== "string" || !LICENSE_PATTERN.test(entry.license))) {
    problems.push('license must be an SPDX identifier, like "Apache-2.0" or "GPL-3.0-or-later"');
  }

  const description = entry.description;
  if (typeof description !== "string" || description.trim() === "") {
    problems.push("description is required");
  } else {
    const { min, max } = DESCRIPTION_LIMITS;
    if (description.length < min || description.length > max) {
      problems.push(`description must be ${min}–${max} characters (it is ${description.length})`);
    }
    if (!/^[A-Z0-9]/.test(description)) problems.push("description must start with a capital letter or digit");
    if (!description.endsWith(".")) problems.push("description must end with a period");
    if (description !== description.trim() || /\s{2,}/.test(description)) problems.push("description has extra spaces");
    if (/\b(best|awesome|amazing|blazing)\b/i.test(description)) {
      problems.push("description should say what the tool does, without praise words");
    }
  }
  return problems;
}

/** Entries in page order, each with its category id. */
export function listEntries({ categories, entriesByCategory }) {
  return categories.flatMap((category) =>
    (entriesByCategory[category.id] ?? []).map((entry) => ({ ...entry, category: category.id })),
  );
}

export const repoUrl = (repo) => `https://github.com/${repo}`;
