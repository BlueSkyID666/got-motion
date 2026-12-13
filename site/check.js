// The "Check your project" page: gathers signals from the GitHub API, runs the
// checks in health.js and shows which tools from the directory close each gap.
import { badgeMarkdown, badgeUrl, evaluate, parseRepo, recommend, renderReport } from "./health.js";
import { gatherSignals } from "./signals.js";

const API = "https://api.github.com";
const SITE = new URL("./", location.href).href;
const els = {
  form: document.querySelector("#form"),
  input: document.querySelector("#repo"),
  status: document.querySelector("#status"),
  report: document.querySelector("#report"),
};
const dataPromise = fetch("data.json").then((response) => response.json());

class CheckError extends Error {}

async function github(path, { optional = false } = {}) {
  const response = await fetch(`${API}${path}`, { headers: { accept: "application/vnd.github+json" } });
  if (response.ok) return response.json();
  if (response.status === 404 && optional) return null;
  if (response.status === 404) throw new CheckError("That repository doesn't exist or isn't public.");
  if ((response.status === 403 || response.status === 429) && response.headers.get("x-ratelimit-remaining") === "0") {
    const reset = new Date(Number(response.headers.get("x-ratelimit-reset")) * 1000);
    throw new CheckError(`GitHub's limit for checks from your network is used up. Try again after ${reset.toLocaleTimeString()}.`);
  }
  throw new CheckError(`GitHub answered ${response.status}. Try again in a moment.`);
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "className") node.className = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

/** A button that copies `text`, and shows it to select by hand if the clipboard is unavailable. */
function copyButton(label, text) {
  const button = el("button", { type: "button", className: "button button--quiet" }, label);
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Copy failed: select the text below";
      els.report.append(el("pre", { className: "markdown" }, text));
    }
  });
  return button;
}

function toolLink(entry) {
  return el("a", { href: entry.url ?? `https://github.com/${entry.repo}` }, entry.name);
}

function render(signals, evaluation, entries) {
  const { repo } = signals;
  const gaps = evaluation.results.filter((result) => !result.passed);
  const done = evaluation.results.filter((result) => result.passed);
  const markdown = renderReport(repo.full_name, evaluation, entries, SITE);

  const copy = copyButton("Copy report as Markdown", markdown);
  const badge = badgeMarkdown(repo.full_name, evaluation, SITE);
  const badgeSection = el(
    "section",
    { className: "badge-snippet" },
    el("h2", {}, "Add a badge to your README"),
    el("p", {}, el("img", { src: badgeUrl(evaluation), alt: `Open-source health: ${evaluation.passed} of ${evaluation.total}`, height: "20" })),
    el("pre", { className: "markdown" }, badge),
    el("p", { className: "actions" }, copyButton("Copy badge Markdown", badge)),
    el(
      "p",
      { className: "note" },
      "The badge shows today's result and does not update by itself. Check again and replace it after you close a gap, or run the ",
      el("a", { href: "https://github.com/jhando95/got-motion#run-the-health-check-in-your-ci" }, "GitHub Action"),
      ", which outputs the same badge on every run.",
    ),
  );

  const summary = el(
    "section",
    { className: "score" },
    el("div", { className: "score-ring", style: `--score: ${evaluation.score}`, "aria-hidden": "true" }, `${evaluation.score}%`),
    el(
      "div",
      {},
      el("h2", {}, el("a", { href: repo.html_url }, repo.full_name)),
      el("p", {}, `${evaluation.passed} of ${evaluation.total} checks pass.`, repo.archived ? " This repository is archived." : ""),
      el("p", { className: "actions" }, copy),
    ),
  );

  const gapList = el(
    "ul",
    { className: "checks" },
    ...gaps.map(({ check }) => {
      const tools = recommend(check, entries);
      return el(
        "li",
        { className: "check check--gap" },
        el("h3", {}, el("span", { "aria-hidden": "true" }, "✗ "), check.title, el("span", { className: "visually-hidden" }, " (missing)")),
        el("p", {}, check.why),
        tools.length
          ? el(
              "p",
              { className: "tools" },
              "Tools that help: ",
              ...tools.flatMap((entry, i) => (i ? [", ", toolLink(entry)] : [toolLink(entry)])),
            )
          : null,
      );
    }),
  );

  const doneList = el(
    "ul",
    { className: "checks checks--done" },
    ...done.map(({ check, inherited }) =>
      el(
        "li",
        { className: "check" },
        el("span", { "aria-hidden": "true" }, "✓ "),
        check.title,
        el("span", { className: "visually-hidden" }, " (present)"),
        inherited
          ? el(
              "small",
              { className: "inherited" },
              "from ",
              el("a", { href: `https://github.com/${repo.owner.login}/.github` }, `${repo.owner.login}/.github`),
            )
          : null,
      ),
    ),
  );

  els.report.replaceChildren(
    summary,
    gaps.length ? el("h2", {}, `To do (${gaps.length})`) : el("p", { className: "empty" }, "Every check passes. Nicely done."),
    gaps.length ? gapList : null,
    done.length ? el("h2", {}, `Already in place (${done.length})`) : null,
    done.length ? doneList : null,
    badgeSection,
  );
}

async function run(input) {
  const fullName = parseRepo(input);
  if (!fullName) {
    els.status.textContent = "Enter a repository as owner/name, for example jhando95/got-motion.";
    return;
  }
  history.replaceState(null, "", `?repo=${encodeURIComponent(fullName)}`);
  els.status.textContent = `Checking ${fullName}…`;
  els.report.replaceChildren();
  try {
    const [signals, data] = await Promise.all([gatherSignals(github, fullName), dataPromise]);
    const evaluation = evaluate(signals);
    render(signals, evaluation, data.entries);
    els.status.textContent = "";
    document.title = `${signals.repo.full_name}: ${evaluation.score}% · Open Source Toolkit`;
  } catch (error) {
    els.status.textContent = error instanceof CheckError ? error.message : "Something went wrong while checking. Try again.";
    if (!(error instanceof CheckError)) console.error(error);
  }
}

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  run(els.input.value);
});

const initial = new URLSearchParams(location.search).get("repo");
if (initial) {
  els.input.value = initial;
  run(initial);
}
