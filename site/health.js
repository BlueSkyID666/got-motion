// Health checks for an open-source repository, and the tools from the
// directory that fill each gap. Pure functions with no DOM or network access,
// shared by the browser page (check.js) and the tests.
//
// A check reads "signals" gathered from the GitHub API:
//   repo:     the /repos/{owner}/{name} response
//   paths:    Set of lowercase file paths at the root, in .github/ (recursive)
//             and in docs/; directories end with "/"
//   releases: number of published releases found (0 or more)

const ACTIVE_DAYS = 180;

/** A file named `name` (any extension) at the root, in .github/ or in docs/. */
const doc = (name) => new RegExp(`^(\\.github/|docs/)?${name}(\\.[a-z0-9]+)?$`);
const has = (paths, pattern) => [...paths].some((path) => pattern.test(path));
const hasPath = (paths, ...candidates) => candidates.some((candidate) => paths.has(candidate));

const CI_FILES = [".gitlab-ci.yml", ".travis.yml", "azure-pipelines.yml", "jenkinsfile", ".woodpecker.yml", "bitbucket-pipelines.yml"];
const CI_DIRS = [".circleci/", ".woodpecker/", ".buildkite/"];
const UPDATE_FILES = [
  ".github/dependabot.yml",
  ".github/dependabot.yaml",
  "renovate.json",
  "renovate.json5",
  ".renovaterc",
  ".renovaterc.json",
  ".github/renovate.json",
  ".github/renovate.json5",
];

export const CHECKS = [
  {
    id: "readme",
    title: "README",
    why: "The README is the front door: what the project does, how to install it and how to get help.",
    category: "documentation",
    tools: ["mkdocs/mkdocs", "meta/docusaurus", "badges/shields"],
    test: ({ paths }) => has(paths, doc("readme")),
  },
  {
    id: "license",
    title: "Open-source license",
    why: "Without a license, nobody may legally use, change or share the code.",
    category: "licensing",
    tools: ["github/choosealicense.com", "fsfe/reuse-tool", "licensee/licensee"],
    test: ({ repo, paths }) => {
      const spdx = repo.license?.spdx_id;
      return Boolean(spdx && spdx !== "NOASSERTION") || has(paths, /^(licen[cs]e|copying)([.-][a-z0-9.-]+)?$/);
    },
  },
  {
    id: "contributing",
    inheritable: true,
    title: "Contributing guide",
    why: "Tells newcomers how to set up the project, what to work on and how changes get reviewed.",
    category: "community",
    tools: ["github/opensource.guide", "all-contributors/allcontributors.org", "firstcontributions/first-contributions"],
    test: ({ paths }) => has(paths, doc("contributing")),
  },
  {
    id: "code-of-conduct",
    inheritable: true,
    title: "Code of conduct",
    why: "Sets expectations for behaviour and says how problems are reported and handled.",
    category: "community",
    tools: ["github/opensource.guide"],
    test: ({ paths }) => has(paths, doc("code[_-]of[_-]conduct")),
  },
  {
    id: "security-policy",
    inheritable: true,
    title: "Security policy",
    why: "Tells people how to report a vulnerability privately instead of in a public issue.",
    category: "security",
    tools: ["ossf/scorecard", "google/osv-scanner", "github/codeql"],
    test: ({ paths }) => has(paths, doc("security")),
  },
  {
    id: "issue-templates",
    inheritable: true,
    title: "Issue templates",
    why: "Templates and forms collect the details you need, so reports can be acted on without back-and-forth.",
    category: "community",
    tools: ["actions/labeler", "actions/stale", "probot/probot"],
    test: ({ paths }) => hasPath(paths, ".github/issue_template/") || has(paths, doc("issue_template")),
  },
  {
    id: "pr-template",
    inheritable: true,
    title: "Pull request template",
    why: "A checklist in every pull request makes review faster and more consistent.",
    category: "community",
    tools: ["actions/first-interaction", "probot/probot"],
    test: ({ paths }) => hasPath(paths, ".github/pull_request_template/") || has(paths, doc("pull_request_template")),
  },
  {
    id: "ci",
    title: "Continuous integration",
    why: "Running the tests on every pull request catches breakage before it is merged.",
    category: "automation",
    tools: ["nektos/act", "rhysd/actionlint", "pre-commit/pre-commit"],
    test: ({ paths }) =>
      has(paths, /^\.github\/workflows\/[^/]+\.ya?ml$/) || hasPath(paths, ...CI_FILES) || hasPath(paths, ...CI_DIRS),
  },
  {
    id: "code-scanning",
    title: "Code scanning workflow",
    why: "Scanning the code on every change catches security problems before they ship. This looks for workflow files named for CodeQL, OpenSSF Scorecard, Semgrep or Trivy; CodeQL default setup has no workflow file, so it is not detected here.",
    category: "security",
    tools: ["github/codeql", "ossf/scorecard-action", "semgrep/semgrep"],
    test: ({ paths }) => has(paths, /^\.github\/workflows\/[^/]*(?:codeql|scorecard|semgrep|trivy)[^/]*\.ya?ml$/),
  },
  {
    id: "dependency-updates",
    title: "Automated dependency updates",
    why: "Keeps dependencies current and patched without anyone having to remember.",
    category: "automation",
    tools: ["renovatebot/renovate", "dependabot/dependabot-core"],
    test: ({ paths }) => hasPath(paths, ...UPDATE_FILES),
  },
  {
    id: "releases",
    title: "Releases with notes",
    why: "Versioned releases and a changelog tell users what changed and when it is safe to upgrade.",
    category: "releases",
    tools: ["googleapis/release-please", "release-drafter/release-drafter", "changesets/changesets"],
    test: ({ paths, releases }) => releases > 0 || has(paths, /^(docs\/)?(changelog|changes|history|news)(\.[a-z0-9]+)?$/),
  },
  {
    id: "discoverable",
    title: "Description and topics",
    why: "A one-line description and topics on GitHub help people find the project in search.",
    category: "getting-started",
    tools: ["github/opensource.guide", "badges/shields"],
    test: ({ repo }) => Boolean(repo.description?.trim()) && (repo.topics?.length ?? 0) > 0,
  },
  {
    id: "funding",
    inheritable: true,
    title: "Funding link",
    why: "A FUNDING.yml file adds a Sponsor button, so users who depend on the project can support it.",
    category: "funding",
    tools: ["opencollective/opencollective", "liberapay/liberapay.com"],
    test: ({ paths }) => hasPath(paths, ".github/funding.yml", ".github/funding.yaml"),
  },
  {
    id: "active",
    title: "Recently active",
    why: `Commits in the last ${ACTIVE_DAYS} days show users and contributors that the project is maintained.`,
    category: "project-health",
    tools: ["ossf/scorecard", "chaoss/grimoirelab", "actions/stale"],
    test: ({ repo }, now) => !repo.archived && daysSince(repo.pushed_at, now) <= ACTIVE_DAYS,
  },
];

export function daysSince(date, now = new Date()) {
  return Math.floor((now.getTime() - new Date(date).getTime()) / 86_400_000);
}

/**
 * Run every check. Returns { score, passed, total, results }.
 *
 * GitHub applies community health files from the owner's `.github`
 * repository to every repository that lacks its own. Pass that repository's
 * paths as `signals.ownerPaths`: an inheritable check that fails on the
 * repository's own files passes with `inherited: true` if they have it.
 */
export function evaluate(signals, now = new Date()) {
  const ownerPaths = signals.ownerPaths && ownerDefaults(signals.ownerPaths);
  const results = CHECKS.map((check) => {
    if (check.test(signals, now)) return { check, passed: true, inherited: false };
    const inherited = Boolean(check.inheritable && ownerPaths && check.test({ ...signals, paths: ownerPaths }, now));
    return { check, passed: inherited, inherited };
  });
  const passed = results.filter((result) => result.passed).length;
  return { score: Math.round((passed / results.length) * 100), passed, total: results.length, results };
}

/**
 * In the owner's `.github` repository, default files may sit at the root, in
 * .github/ or in docs/ (including FUNDING.yml and ISSUE_TEMPLATE/), so file
 * every path under .github/ as well.
 */
function ownerDefaults(paths) {
  const all = new Set(paths);
  for (const path of paths) {
    const relative = path.replace(/^(\.github|docs)\//, "");
    all.add(`.github/${relative}`);
  }
  return all;
}

/** Whether looking at the owner's `.github` repository could change the result. */
export function needsOwnerDefaults(signals, now = new Date()) {
  if (signals.repo.name?.toLowerCase() === ".github") return false;
  return CHECKS.some((check) => check.inheritable && !check.test(signals, now));
}

/**
 * Tools from the directory that help with a check: the check's own picks that
 * are still listed, at most `limit`. Only if none of them is listed any more,
 * the first tools in the check's category.
 */
export function recommend(check, entries, limit = 3) {
  const byRepo = new Map(entries.map((entry) => [entry.repo.toLowerCase(), entry]));
  const picks = check.tools.map((repo) => byRepo.get(repo.toLowerCase())).filter(Boolean);
  const fallback = entries.filter((entry) => entry.category === check.category);
  return (picks.length > 0 ? picks : fallback).slice(0, limit);
}

/** "owner/name" from "owner/name", a github.com URL or a git URL; null if it isn't one. */
export function parseRepo(input) {
  const text = String(input ?? "")
    .trim()
    .replace(/^git@github\.com:/i, "")
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/[?#].*$/, "");
  const match = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(\/.*)?$/.exec(text);
  return match ? `${match[1]}/${match[2]}` : null;
}

/** Lowercase path set from git tree entries ({ path, type }), under an optional prefix. */
export function pathsFrom(treeEntries, prefix = "") {
  return treeEntries.map((entry) => `${prefix}${entry.path}${entry.type === "tree" ? "/" : ""}`.toLowerCase());
}

/** A shields.io colour for a score: green when most checks pass, red when few do. */
export function badgeColor(score) {
  if (score >= 90) return "brightgreen";
  if (score >= 75) return "green";
  if (score >= 50) return "yellow";
  if (score >= 25) return "orange";
  return "red";
}

/** Text for a shields.io static badge path: dashes and underscores doubled, then URL-encoded. */
function shieldsText(text) {
  return encodeURIComponent(String(text).replace(/-/g, "--").replace(/_/g, "__"));
}

/** A static shields.io badge image URL, such as "open-source health | 12/14". */
export function badgeUrl(evaluation) {
  return `https://img.shields.io/badge/${shieldsText("open-source health")}-${shieldsText(`${evaluation.passed}/${evaluation.total}`)}-${badgeColor(evaluation.score)}`;
}

/**
 * Markdown for a README badge that links to this repository's check. The
 * badge is static: it shows the score at the time of the check.
 */
export function badgeMarkdown(fullName, evaluation, siteUrl) {
  const alt = `Open-source health: ${evaluation.passed} of ${evaluation.total} checks pass`;
  return `[![${alt}](${badgeUrl(evaluation)})](${siteUrl}check.html?repo=${encodeURIComponent(fullName)})`;
}

/** A Markdown report to paste into an issue or pull request. */
export function renderReport(fullName, evaluation, entries, siteUrl) {
  const lines = [
    `## Open-source health check: ${fullName}`,
    "",
    `**${evaluation.passed} of ${evaluation.total} checks pass (${evaluation.score}%).**`,
    "",
    "| Check | Status |",
    "| --- | --- |",
    ...evaluation.results.map(
      ({ check, passed, inherited }) => `| ${check.title} | ${passed ? "✅" : "❌"}${inherited ? " (from the owner's `.github` repository)" : ""} |`,
    ),
  ];
  const gaps = evaluation.results.filter((result) => !result.passed);
  if (gaps.length > 0) {
    lines.push("", "### How to close the gaps", "");
    for (const { check } of gaps) {
      const tools = recommend(check, entries)
        .map((entry) => `[${entry.name}](${entry.url ?? `https://github.com/${entry.repo}`})`)
        .join(", ");
      lines.push(`- **${check.title}:** ${check.why}${tools ? ` Try: ${tools}.` : ""}`);
    }
  }
  lines.push("", `_Checked with [Open Source Toolkit](${siteUrl}check.html?repo=${encodeURIComponent(fullName)})._`);
  return lines.join("\n");
}
