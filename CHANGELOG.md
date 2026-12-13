# Changelog

Notable changes to the directory and its tooling. Individual entries added or removed are listed in the pull requests and git history.

## Unreleased

### Added
- The weekly check also confirms that every project website still answers, reporting pages that are gone (404 or 410), server errors and unreachable hosts.
- Every release attaches `open-source-toolkit-data.json`, a `SHA256SUMS` file and a signed build provenance attestation; the README explains how to verify them.
- SUPPORT.md, CODEOWNERS and a Discussions link for questions in the new-issue chooser.
- A README badge for the health check: the check page shows the badge with Markdown to copy, and the GitHub Action has a `badge` output and adds it to the job summary. The badge is static and says so. Closes #15.
- A Translation and localization category with 7 tools: Weblate (moved from Community), Pontoon, Accent, Translate Toolkit, i18next, Lingui and Fluent. Closes #16.

## 1.1.0 - 2026-12-13

### Added
- A code-scanning check: workflows named for CodeQL, OpenSSF Scorecard, Semgrep or Trivy. Contributed by rishav-raj-genx in #19, closing #12.
- CodeQL code scanning and an OpenSSF Scorecard workflow for this repository, with a Scorecard badge in the README.
- The health check as a GitHub Action (`uses: jhando95/got-motion@v1`), with a job summary report, outputs and an optional minimum score. This repository runs it on itself in CI.
- A health check page that looks at any public GitHub repository for 14 open-source essentials and suggests tools from the directory for each gap.
- Social preview tags, a sitemap and robots.txt for the website.
- 39 more tools, for 117 in all, mostly in the thinnest categories: getting started, funding, project health and AI coding assistants.

### Changed
- Every GitHub Action in the workflows is pinned to a commit SHA, and `main` is protected: changes go through pull requests that pass CI and CodeQL.

## 1.0.0 - 2026-12-13

### Added
- The Open Source Toolkit directory: 78 open-source tools in 12 categories, from licensing and documentation to security, releases and funding.
- Data in `data/*.yml`, validated in CI, generating the README list and `site/data.json`.
- A searchable website for GitHub Pages, with category filters, sorting and star counts.
- A weekly check of every entry against the GitHub API, reported in an issue.
- Contribution guide with inclusion criteria, issue forms for suggesting and reporting tools, and a pull request template.

### Changed
- GitHub Actions updated to their latest major versions.
- The repository previously held the Got Motion game and `web-game-harness`. They are preserved on the `archive/got-motion` branch.

### Fixed
- `npm test`, `npm run check` and `npm run build` now work on Windows, where Git checks files out with CRLF line endings.
- The website workflow turns GitHub Pages on if it is off, and the weekly check reports a clear error when it produces no report.
