# Open Source Toolkit

[![CI](https://github.com/jhando95/got-motion/actions/workflows/ci.yml/badge.svg)](https://github.com/jhando95/got-motion/actions/workflows/ci.yml)
[![Weekly check](https://github.com/jhando95/got-motion/actions/workflows/verify.yml/badge.svg)](https://github.com/jhando95/got-motion/actions/workflows/verify.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

**A curated directory of free, open-source tools for starting, building, securing and maintaining open-source software.**

Starting an open-source project means choosing a license, writing docs, setting up CI, welcoming contributors, shipping releases and keeping the supply chain safe. The tools for all of that exist and are free, but they are scattered. This directory collects them in one place, sorted by the job they do, so that anyone can make their project easier to use, contribute to and trust.

**Browse and search it at [jhando95.github.io/got-motion](https://jhando95.github.io/got-motion/)**, or read the list below.

## What makes this list different

- **Every entry is open source.** Each tool links to its source code on GitHub and must have an open-source license.
- **Every entry is checked every week.** A scheduled [workflow](.github/workflows/verify.yml) asks the GitHub API whether each repository still exists, has moved, has been archived, has a license, and has had commits in the last two years. Problems are reported in an issue, so dead links get fixed instead of piling up.
- **Descriptions say what a tool does,** in one plain sentence, not how great it is.
- **The data is structured.** Entries live in YAML files in [`data/`](data), checked by CI, and generate both this README and the website. Anyone can reuse `site/data.json` in their own tools.

## Who it is for

- **New maintainers** setting up a project for the first time: start with [Getting started](#getting-started) and [Licensing and compliance](#licensing-and-compliance).
- **Existing maintainers** looking to automate chores, tighten security or grow a community.
- **Contributors** who want to know which tools a project uses and why.

<!-- directory:start (generated from data/ by scripts/build.mjs; edit data/ instead) -->

## Contents

- [Getting started](#getting-started) (4)
- [Licensing and compliance](#licensing-and-compliance) (7)
- [Documentation](#documentation) (12)
- [Community and contributors](#community-and-contributors) (8)
- [CI and automation](#ci-and-automation) (7)
- [Code quality](#code-quality) (8)
- [Testing](#testing) (6)
- [Releases and versioning](#releases-and-versioning) (8)
- [Security and supply chain](#security-and-supply-chain) (14)
- [Project health and metrics](#project-health-and-metrics) (5)
- [Funding and sustainability](#funding-and-sustainability) (2)
- [AI coding assistants](#ai-coding-assistants) (4)

## Getting started

Guides and starting points for people new to open source, as maintainers or contributors.

- [Open Source Guides](https://opensource.guide) ([source](https://github.com/github/opensource.guide)): Community-written guides on starting, growing, funding and leading an open-source project.
- [First Contributions](https://github.com/firstcontributions/first-contributions): A hands-on walkthrough for making a first pull request, with a repository to practice on.
- [Awesome for Beginners](https://github.com/MunGell/awesome-for-beginners): Projects that welcome new contributors, grouped by language, with links to beginner-friendly issues.
- [Repolinter](https://github.com/todogroup/repolinter): Checks a repository for the files and settings a healthy open-source project should have.

## Licensing and compliance

Choose a license, label files with it, and check what your dependencies allow.

- [choosealicense.com](https://choosealicense.com) ([source](https://github.com/github/choosealicense.com)): Plain-language help for picking an open-source license, with the full text of each one.
- [SPDX License List Data](https://github.com/spdx/license-list-data): The official SPDX license list in machine-readable formats, for tools that need license identifiers.
- [REUSE](https://github.com/fsfe/reuse-tool): Adds and checks copyright and license information in every file, following the REUSE specification.
- [Licensee](https://github.com/licensee/licensee): Detects which license a project uses from its files; the engine behind GitHub's license detection.
- [ScanCode Toolkit](https://github.com/aboutcode-org/scancode-toolkit): Scans code for licenses, copyrights and package information, and reports what it finds.
- [OSS Review Toolkit](https://github.com/oss-review-toolkit/ort): Analyzes a project's dependencies and checks their licenses against your policy.
- [FOSSology](https://github.com/fossology/fossology): A license compliance system for scanning, reviewing and reporting on large codebases.

## Documentation

Build docs sites, API references and books, and keep the writing consistent.

- [Docusaurus](https://docusaurus.io) ([source](https://github.com/facebook/docusaurus)): Builds documentation websites from Markdown and React, with versioning, search and translations.
- [MkDocs](https://www.mkdocs.org) ([source](https://github.com/mkdocs/mkdocs)): A static site generator for project documentation written in Markdown.
- [Material for MkDocs](https://github.com/squidfunk/mkdocs-material): A full-featured documentation theme for MkDocs, with search, navigation and many extensions.
- [Sphinx](https://www.sphinx-doc.org) ([source](https://github.com/sphinx-doc/sphinx)): The documentation generator used by Python and many other projects, with cross-references and API docs.
- [mdBook](https://github.com/rust-lang/mdBook): Turns Markdown files into an online book; used for many Rust project guides.
- [VitePress](https://vitepress.dev) ([source](https://github.com/vuejs/vitepress)): A fast static site generator for documentation, built on Vite and Vue.
- [Starlight](https://starlight.astro.build) ([source](https://github.com/withastro/starlight)): A documentation theme for Astro with built-in search, navigation and translations.
- [Hugo](https://gohugo.io) ([source](https://github.com/gohugoio/hugo)): A very fast static site generator, often used for project websites and docs.
- [Jekyll](https://jekyllrb.com) ([source](https://github.com/jekyll/jekyll)): The static site generator behind GitHub Pages.
- [Read the Docs](https://about.readthedocs.com) ([source](https://github.com/readthedocs/readthedocs.org)): Builds, versions and hosts documentation for every commit; free for open-source projects.
- [TypeDoc](https://typedoc.org) ([source](https://github.com/TypeStrong/typedoc)): Generates API reference documentation from TypeScript source and comments.
- [Vale](https://vale.sh) ([source](https://github.com/errata-ai/vale)): A prose linter that checks documentation against a style guide you choose or write.

## Community and contributors

Welcome contributors, credit them, and keep issues and discussions healthy.

- [All Contributors](https://allcontributors.org) ([source](https://github.com/all-contributors/all-contributors)): A specification and bot for crediting every kind of contribution, not only code.
- [Contributor Covenant](https://www.contributor-covenant.org) ([source](https://github.com/EthicalSource/contributor_covenant)): The most widely used code of conduct for open-source communities.
- [Probot](https://probot.github.io) ([source](https://github.com/probot/probot)): A framework for building GitHub Apps that automate and improve your workflow.
- [Stale](https://github.com/actions/stale): A GitHub Action that labels and closes inactive issues and pull requests.
- [Labeler](https://github.com/actions/labeler): A GitHub Action that labels pull requests based on the files they change.
- [First Interaction](https://github.com/actions/first-interaction): A GitHub Action that greets people opening their first issue or pull request.
- [Discourse](https://www.discourse.org) ([source](https://github.com/discourse/discourse)): An open-source discussion forum, used by many projects for community support.
- [Zulip](https://zulip.com) ([source](https://github.com/zulip/zulip)): An open-source team chat organized into topics; free hosting is available for open-source projects.

## CI and automation

Run checks on every change, keep dependencies current, and automate repository chores.

- [Renovate](https://docs.renovatebot.com) ([source](https://github.com/renovatebot/renovate)): Opens pull requests to keep dependencies up to date across many languages and platforms.
- [Dependabot](https://github.com/dependabot/dependabot-core): The engine behind GitHub's dependency update pull requests.
- [pre-commit](https://pre-commit.com) ([source](https://github.com/pre-commit/pre-commit)): Runs checks before each commit, with a large catalog of ready-made hooks.
- [act](https://github.com/nektos/act): Runs GitHub Actions workflows on your own machine for faster testing.
- [actionlint](https://github.com/rhysd/actionlint): A static checker for GitHub Actions workflow files.
- [Woodpecker CI](https://woodpecker-ci.org) ([source](https://github.com/woodpecker-ci/woodpecker)): A simple, self-hosted CI/CD engine with pipelines defined in YAML.
- [lychee](https://github.com/lycheeverse/lychee): A fast link checker for Markdown, HTML and websites, with a GitHub Action.

## Code quality

Linters, formatters and spell checkers that catch problems before review.

- [Super-Linter](https://github.com/super-linter/super-linter): Runs many linters for many languages in one GitHub Action.
- [ESLint](https://eslint.org) ([source](https://github.com/eslint/eslint)): The pluggable linter for JavaScript and TypeScript.
- [Prettier](https://prettier.io) ([source](https://github.com/prettier/prettier)): An opinionated code formatter for JavaScript, CSS, Markdown, YAML and more.
- [Biome](https://biomejs.dev) ([source](https://github.com/biomejs/biome)): A fast formatter and linter for JavaScript, TypeScript, JSON and CSS.
- [Ruff](https://docs.astral.sh/ruff) ([source](https://github.com/astral-sh/ruff)): A very fast Python linter and formatter.
- [codespell](https://github.com/codespell-project/codespell): Finds common misspellings in source code and documentation.
- [markdownlint](https://github.com/DavidAnson/markdownlint): A linter for Markdown files, with rules for consistent style.
- [EditorConfig](https://editorconfig.org) ([source](https://github.com/editorconfig/editorconfig)): A file format that keeps indentation and line endings consistent across editors.

## Testing

Test frameworks and coverage tools for checking that the code does what it should.

- [Playwright](https://playwright.dev) ([source](https://github.com/microsoft/playwright)): End-to-end testing and automation for Chromium, Firefox and WebKit.
- [Vitest](https://vitest.dev) ([source](https://github.com/vitest-dev/vitest)): A fast test framework for JavaScript and TypeScript, built on Vite.
- [Jest](https://jestjs.io) ([source](https://github.com/jestjs/jest)): A JavaScript test framework with mocking, snapshots and coverage built in.
- [pytest](https://pytest.org) ([source](https://github.com/pytest-dev/pytest)): The most widely used Python test framework, with a large plugin ecosystem.
- [Stryker](https://stryker-mutator.io) ([source](https://github.com/stryker-mutator/stryker-js)): Mutation testing for JavaScript and TypeScript, to measure how well tests catch bugs.
- [Codecov Action](https://github.com/codecov/codecov-action): Uploads coverage reports from GitHub Actions to Codecov, which is free for open-source projects.

## Releases and versioning

Version numbers, changelogs and published releases, without the manual steps.

- [semantic-release](https://github.com/semantic-release/semantic-release): Works out the next version from commit messages, then publishes the release and its notes.
- [Changesets](https://github.com/changesets/changesets): Manages versions and changelogs from small change files, especially in monorepos.
- [Release Please](https://github.com/googleapis/release-please): Keeps a release pull request up to date from conventional commits; merging it cuts the release.
- [Release Drafter](https://github.com/release-drafter/release-drafter): Drafts release notes from merged pull requests as they land.
- [release-it](https://github.com/release-it/release-it): A command-line tool to bump versions, tag, publish and create releases.
- [git-cliff](https://git-cliff.org) ([source](https://github.com/orhun/git-cliff)): Generates changelogs from git history, with templates you can customize.
- [commitlint](https://commitlint.js.org) ([source](https://github.com/conventional-changelog/commitlint)): Checks that commit messages follow a convention such as Conventional Commits.
- [GoReleaser](https://goreleaser.com) ([source](https://github.com/goreleaser/goreleaser)): Builds, packages and publishes release binaries, packages and container images.

## Security and supply chain

Find vulnerabilities and leaked secrets, sign releases, and show users how the project is built.

- [OpenSSF Scorecard](https://scorecard.dev) ([source](https://github.com/ossf/scorecard)): Scores a project's security practices, such as branch protection, pinned dependencies and code review.
- [Scorecard Action](https://github.com/ossf/scorecard-action): Runs OpenSSF Scorecard in GitHub Actions and publishes a badge.
- [CodeQL](https://codeql.github.com) ([source](https://github.com/github/codeql)): Semantic code analysis that finds vulnerabilities; free to run on public repositories.
- [Semgrep](https://semgrep.dev) ([source](https://github.com/semgrep/semgrep)): A fast static analysis tool with rules that read like the code they match.
- [OSV-Scanner](https://google.github.io/osv-scanner) ([source](https://github.com/google/osv-scanner)): Finds known vulnerabilities in your dependencies using the open OSV database.
- [Trivy](https://trivy.dev) ([source](https://github.com/aquasecurity/trivy)): Scans containers, file systems and repositories for vulnerabilities, misconfigurations and secrets.
- [Gitleaks](https://gitleaks.io) ([source](https://github.com/gitleaks/gitleaks)): Detects passwords, keys and tokens committed to git repositories.
- [TruffleHog](https://github.com/trufflesecurity/trufflehog): Finds leaked credentials and checks whether they are still live.
- [Harden-Runner](https://github.com/step-security/harden-runner): Monitors and restricts network and file activity in GitHub Actions runners.
- [Sigstore Cosign](https://www.sigstore.dev) ([source](https://github.com/sigstore/cosign)): Signs and verifies release artifacts and container images, without managing your own keys.
- [SLSA GitHub Generator](https://slsa.dev) ([source](https://github.com/slsa-framework/slsa-github-generator)): Produces signed SLSA provenance for artifacts built in GitHub Actions.
- [in-toto](https://in-toto.io) ([source](https://github.com/in-toto/in-toto)): A framework for securing every step of the software supply chain, from source to release.
- [Syft](https://github.com/anchore/syft): Generates a software bill of materials (SBOM) from container images and file systems.
- [Grype](https://github.com/anchore/grype): A vulnerability scanner for container images, file systems and SBOMs.

## Project health and metrics

Measure how a project and its community are doing, and show it.

- [Shields.io](https://shields.io) ([source](https://github.com/badges/shields)): Badges for READMEs showing build status, versions, downloads and much more.
- [CHAOSS Augur](https://github.com/chaoss/augur): Collects and analyzes data about open-source communities to measure their health.
- [GrimoireLab](https://chaoss.github.io/grimoirelab) ([source](https://github.com/chaoss/grimoirelab)): A toolset for software development analytics across git, issues, mailing lists and chat.
- [Criticality Score](https://github.com/ossf/criticality_score): Estimates how critical an open-source project is to the ecosystem, to help focus support.
- [Libraries.io](https://libraries.io) ([source](https://github.com/librariesio/libraries.io)): Tracks open-source packages across many package managers, and who depends on them.

## Funding and sustainability

Collect and share money so the people doing the work can keep doing it.

- [Open Collective](https://opencollective.com) ([source](https://github.com/opencollective/opencollective)): Lets projects raise and spend money in the open, with a public ledger of every transaction.
- [Liberapay](https://liberapay.com) ([source](https://github.com/liberapay/liberapay.com)): A nonprofit platform for recurring donations to creators and open-source contributors.

## AI coding assistants

Open-source agents and assistants that help write, review and maintain code.

- [Codex CLI](https://github.com/openai/codex): OpenAI's open-source coding agent that runs in your terminal.
- [Aider](https://aider.chat) ([source](https://github.com/Aider-AI/aider)): AI pair programming in the terminal that edits files in your git repository and commits the changes.
- [OpenHands](https://github.com/All-Hands-AI/OpenHands): An open platform for AI software development agents that can modify code, run commands and browse.
- [Continue](https://continue.dev) ([source](https://github.com/continuedev/continue)): Open-source AI code assistance in VS Code and JetBrains, with the models you choose.

<!-- directory:end -->

## Contributing

Suggestions are very welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for what belongs here and how to add a tool. In short: add an entry to the right file in [`data/`](data), run `npm run build`, and open a pull request. You can also [suggest a tool in an issue](https://github.com/jhando95/got-motion/issues/new?template=suggest-tool.yml).

## Working on this repository

Needs Node.js 22 or newer.

```bash
npm install
npm run build      # check data/, regenerate this README and site/data.json
npm test           # unit tests for the scripts
npm run verify     # check every entry against the GitHub API (set GITHUB_TOKEN)
npx serve site     # preview the website (after npm run build)
```

| Path | What it is |
| --- | --- |
| `data/categories.yml` | The categories, in page order |
| `data/<category>.yml` | The entries in each category |
| `scripts/` | Validation, README and site generation, and the weekly check |
| `site/` | The searchable website, published to GitHub Pages |
| `test/` | Tests for the scripts |

## History

This repository used to hold Got Motion, a browser marble-racing game, and `web-game-harness`, a library for testing browser games. That work is preserved on the [`archive/got-motion`](https://github.com/jhando95/got-motion/tree/archive/got-motion) branch.

## License

[MIT](LICENSE). The list itself may be reused in any way the MIT license allows; a link back is appreciated.
