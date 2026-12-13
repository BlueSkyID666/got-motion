// Gathers the signals health.js checks, from the GitHub REST API. Shared by
// the website (check.js, unauthenticated fetch in the browser) and the GitHub
// Action (action/main.mjs, with a token).
//
// `request(path, { optional })` must resolve to the parsed JSON of
// https://api.github.com{path}; with `optional`, to null on 404.
import { needsOwnerDefaults, pathsFrom } from "./health.js";

/**
 * Lowercase paths at the root of a repository, in .github/ (recursive) and in
 * docs/: up to three requests. Null if the repository or ref doesn't exist.
 */
export async function repoPaths(request, name, ref) {
  const root = await request(`/repos/${name}/git/trees/${encodeURIComponent(ref)}`, { optional: true });
  if (!root) return null;
  const subtree = (dir) => root.tree.find((entry) => entry.type === "tree" && entry.path.toLowerCase() === dir);
  const dotGithub = subtree(".github");
  const docs = subtree("docs");
  const [githubTree, docsTree] = await Promise.all([
    dotGithub ? request(`/repos/${name}/git/trees/${dotGithub.sha}?recursive=1`, { optional: true }) : null,
    docs ? request(`/repos/${name}/git/trees/${docs.sha}`, { optional: true }) : null,
  ]);
  return new Set([
    ...pathsFrom(root.tree),
    ...pathsFrom(githubTree?.tree ?? [], ".github/"),
    ...pathsFrom(docsTree?.tree ?? [], "docs/"),
  ]);
}

/** Everything health.js needs about `fullName` ("owner/name"): 3 to 8 requests. */
export async function gatherSignals(request, fullName) {
  const repo = await request(`/repos/${fullName}`);
  const [paths, releases] = await Promise.all([
    repoPaths(request, repo.full_name, repo.default_branch),
    request(`/repos/${repo.full_name}/releases?per_page=1`, { optional: true }),
  ]);
  const signals = { repo, paths: paths ?? new Set(), releases: releases?.length ?? 0 };
  // Community health files can come from the owner's .github repository.
  if (needsOwnerDefaults(signals)) {
    const ownerPaths = await repoPaths(request, `${repo.owner.login}/.github`, "HEAD");
    if (ownerPaths) signals.ownerPaths = ownerPaths;
  }
  return signals;
}
