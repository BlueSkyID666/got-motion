// Checks every entry against the GitHub API: the repository still exists, is
// not archived, has not moved, has an open-source license, and has had commits
// recently. Also checks that each project website (`url`) still answers.
// Run by CI each week and for pull requests.
//
//   GITHUB_TOKEN=... node scripts/verify.mjs [--report report.md] [--stats site/stats.json]
//                                           [--only owner/name,...] [--skip-websites]
//
// Exit code 1 if any entry has an error (missing repository). Warnings
// (archived, moved, no license, inactive, website gone) are reported but do not fail.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listEntries, readDirectory } from "./lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const STALE_AFTER_DAYS = 730;

/**
 * Turn one GitHub API answer into findings for an entry. `repo` is null when
 * the repository was not found.
 */
export function classify(entry, repo, now = new Date()) {
  if (!repo) return [{ level: "error", message: "repository not found" }];
  const findings = [];
  if (repo.archived) findings.push({ level: "warning", message: "repository is archived" });
  if (repo.full_name.toLowerCase() !== entry.repo.toLowerCase()) {
    findings.push({ level: "warning", message: `repository moved to ${repo.full_name}` });
  }
  // Some projects have licenses GitHub can't classify (several license files,
  // or extra text). Entries can then state the license they checked by hand.
  if (!detectedLicense(repo) && !entry.license) {
    findings.push({ level: "warning", message: "GitHub detects no open-source license; add `license:` if you have checked it" });
  }
  const days = Math.floor((now.getTime() - new Date(repo.pushed_at).getTime()) / 86_400_000);
  if (days > STALE_AFTER_DAYS) findings.push({ level: "warning", message: `no commits for ${days} days` });
  return findings;
}

/**
 * Findings for a project website (an entry's `url`). Only answers that mean
 * the page is gone are reported: many sites turn automated requests away with
 * 401, 403 or 429, which says nothing about whether the page exists.
 * `outcome` is { status } or { error }.
 */
export function classifyWebsite(url, outcome) {
  if (outcome.error) return [{ level: "warning", message: `website ${url} could not be reached (${outcome.error})` }];
  const { status } = outcome;
  if (status === 404 || status === 410) return [{ level: "warning", message: `website ${url} answers ${status} (page gone)` }];
  if (status >= 500) return [{ level: "warning", message: `website ${url} answers ${status} (server error)` }];
  return [];
}

const WEBSITE_TIMEOUT_MS = 20_000;

/** Request a website, following redirects; HEAD first, GET if HEAD isn't supported. */
export async function fetchWebsite(url, fetchImpl = fetch) {
  const headers = { "user-agent": "open-source-toolkit-verify (+https://github.com/jhando95/got-motion)" };
  try {
    let response = await fetchImpl(url, { method: "HEAD", redirect: "follow", headers, signal: AbortSignal.timeout(WEBSITE_TIMEOUT_MS) });
    if ([403, 404, 405, 501].includes(response.status)) {
      // Some servers answer HEAD differently from GET; ask again the normal way.
      response = await fetchImpl(url, { method: "GET", redirect: "follow", headers, signal: AbortSignal.timeout(WEBSITE_TIMEOUT_MS) });
    }
    return { status: response.status };
  } catch (error) {
    return { error: error.cause?.code ?? (error.name === "TimeoutError" ? "timed out" : error.message) };
  }
}

/** Run `task` over `items`, at most `limit` at a time, keeping order. */
export async function mapLimit(items, limit, task) {
  const results = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

function detectedLicense(repo) {
  const id = repo.license?.spdx_id;
  return id && id !== "NOASSERTION" ? id : null;
}

export function statsFor(repo, entry = {}) {
  return {
    stars: repo.stargazers_count,
    pushedAt: repo.pushed_at,
    license: detectedLicense(repo) ?? entry.license ?? null,
    archived: repo.archived,
  };
}

export function renderReport(results, checkedAt = new Date()) {
  const flagged = results.filter((result) => result.findings.length > 0);
  const lines = [
    `Checked ${results.length} entries on ${checkedAt.toISOString().slice(0, 10)}.`,
    "",
  ];
  if (flagged.length === 0) {
    lines.push("Every entry is reachable, licensed and active. ✅");
    return lines.join("\n");
  }
  lines.push("| Entry | File | Finding |", "| --- | --- | --- |");
  for (const result of flagged) {
    for (const finding of result.findings) {
      const icon = finding.level === "error" ? "❌" : "⚠️";
      lines.push(`| [${result.entry.name}](https://github.com/${result.entry.repo}) | \`data/${result.entry.category}.yml\` | ${icon} ${finding.message} |`);
    }
  }
  lines.push("", "Fix entries by editing their file in `data/`, or remove ones that no longer meet the [inclusion criteria](https://github.com/jhando95/got-motion/blob/main/CONTRIBUTING.md#what-belongs-here).");
  return lines.join("\n");
}

async function fetchRepo(fullName, token) {
  const response = await fetch(`https://api.github.com/repos/${fullName}`, {
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "open-source-toolkit-verify",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const error = new Error(`GitHub API answered ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main() {
  const token = process.env.GITHUB_TOKEN;
  if (!token) console.warn("GITHUB_TOKEN is not set; unauthenticated requests are limited to 60 an hour.");
  const only = option("--only")?.split(",").map((repo) => repo.trim().toLowerCase());
  const entries = listEntries(await readDirectory(path.join(root, "data"))).filter(
    (entry) => !only || only.includes(entry.repo.toLowerCase()),
  );

  const results = [];
  const stats = {};
  for (const entry of entries) {
    try {
      const repo = await fetchRepo(entry.repo, token);
      results.push({ entry, findings: classify(entry, repo) });
      if (repo) stats[entry.repo] = statsFor(repo, entry);
    } catch (error) {
      // Rate limits and outages: report it, keep checking the rest.
      results.push({ entry, findings: [{ level: "error", message: `could not check: ${error.message}` }] });
    }
  }

  if (!process.argv.includes("--skip-websites")) {
    const withSites = results.filter((result) => result.entry.url);
    await mapLimit(withSites, 8, async (result) => {
      result.findings.push(...classifyWebsite(result.entry.url, await fetchWebsite(result.entry.url)));
    });
  }

  const report = renderReport(results);
  console.log(report);
  const reportPath = option("--report");
  if (reportPath) await writeFile(reportPath, `${report}\n`);
  const statsPath = option("--stats");
  if (statsPath) await writeFile(statsPath, `${JSON.stringify({ checkedAt: new Date().toISOString(), repos: stats }, null, 2)}\n`);

  const errors = results.flatMap((result) => result.findings).filter((finding) => finding.level === "error");
  if (errors.length > 0) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
