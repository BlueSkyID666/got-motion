// The Open Source Health Check GitHub Action (see action.yml). Runs the checks
// from site/health.js against a repository and writes a report to the job
// summary. Plain Node.js with no dependencies, so it runs without `npm ci`.
import { appendFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { badgeMarkdown, evaluate, parseRepo, renderReport } from "../site/health.js";
import { gatherSignals } from "../site/signals.js";

const API = "https://api.github.com";

/** A request function for signals.js, using fetch and an optional token. */
export function githubRequest(token, fetchImpl = fetch) {
  return async (path, { optional = false } = {}) => {
    const response = await fetchImpl(`${API}${path}`, {
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": "open-source-health-check",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
    });
    if (response.ok) return response.json();
    if (response.status === 404 && optional) return null;
    if (response.status === 404) throw new Error(`Repository not found: ${path.split("/").slice(2, 4).join("/")}. Is it private and the token can't read it?`);
    throw new Error(`GitHub API answered ${response.status} for ${path}`);
  };
}

/**
 * Run the check. Returns the evaluation, the Markdown report, the step
 * outputs and whether the score is below `minScore`.
 */
export async function runHealthCheck({ repository, request, entries = [], minScore = 0, siteUrl, now = new Date() }) {
  const fullName = parseRepo(repository);
  if (!fullName) throw new Error(`"${repository}" is not a repository; use owner/name.`);
  const signals = await gatherSignals(request, fullName);
  const evaluation = evaluate(signals, now);
  const report = renderReport(signals.repo.full_name, evaluation, entries, siteUrl);
  const missing = evaluation.results.filter((result) => !result.passed).map((result) => result.check.id);
  return {
    evaluation,
    report,
    outputs: {
      score: String(evaluation.score),
      passed: String(evaluation.passed),
      total: String(evaluation.total),
      missing: missing.join(","),
      badge: badgeMarkdown(signals.repo.full_name, evaluation, siteUrl),
    },
    belowMinimum: evaluation.score < minScore,
  };
}

/** Lines for $GITHUB_OUTPUT, using a delimiter for values with newlines. */
export function formatOutputs(outputs) {
  return Object.entries(outputs)
    .map(([name, value]) => {
      if (!value.includes("\n")) return `${name}=${value}\n`;
      const delimiter = `EOF_${Math.random().toString(36).slice(2)}`;
      return `${name}<<${delimiter}\n${value}\n${delimiter}\n`;
    })
    .join("");
}

/** Action inputs keep their hyphens in the environment: INPUT_MIN-SCORE. */
const input = (name) => (process.env[`INPUT_${name.toUpperCase()}`] ?? "").trim();

async function loadEntries(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()).entries ?? [];
  } catch (error) {
    console.log(`::warning title=Open-source health check::Could not load tool suggestions from ${url} (${error.message}); the report will have no tool links.`);
    return [];
  }
}

async function main() {
  const repository = input("repository") || process.env.GITHUB_REPOSITORY;
  const minScore = Number(input("min-score") || 0);
  if (!Number.isFinite(minScore) || minScore < 0 || minScore > 100) throw new Error("min-score must be a number from 0 to 100.");
  const directoryUrl = input("directory-url") || "https://jhando95.github.io/got-motion/data.json";

  const result = await runHealthCheck({
    repository,
    request: githubRequest(input("token")),
    entries: await loadEntries(directoryUrl),
    minScore,
    siteUrl: new URL("./", directoryUrl).href,
  });

  console.log(result.report);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const badge = result.outputs.badge;
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${result.report}\n\n### README badge\n\n${badge}\n\n\`\`\`md\n${badge}\n\`\`\`\n`);
  }
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, formatOutputs({ ...result.outputs, report: result.report }));

  const { score, passed, total } = result.evaluation;
  if (result.belowMinimum) {
    console.log(`::error title=Open-source health check::Score ${score}% is below the minimum of ${minScore}% (${passed} of ${total} checks pass). See the job summary for what is missing.`);
    process.exitCode = 1;
  } else {
    console.log(`::notice title=Open-source health check::${passed} of ${total} checks pass (${score}%).`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.log(`::error title=Open-source health check::${error.message}`);
    process.exitCode = 1;
  });
}
