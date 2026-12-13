# Contributing

Thank you for helping. This directory is only as good as the tools in it, and every suggestion, fix and review makes it more useful for the people who rely on it.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## What belongs here

A tool belongs in the directory when **all** of these are true:

1. **It helps people make or maintain open-source software.** Libraries used *inside* a product (a web framework, a database) don't belong; tools that help run a project do (docs, CI, licensing, releases, security, community, funding).
2. **It is open source.** It has an [OSI-approved license](https://opensource.org/licenses) (or a public-domain dedication such as CC0) and its source is on GitHub. Guides, specifications and curated lists, whose content is writing rather than code, may instead use a Creative Commons license that allows sharing and changes, such as CC BY or CC BY-SA, as long as any code in them is under an OSI-approved license. Free hosted services count when the service itself is open source (for example Read the Docs).
3. **It is maintained.** Commits in the last two years, not archived, and it works today.
4. **It is useful beyond one project.** Others can adopt it without special access.

Preference goes to tools that are free for open-source projects, well documented, and widely used. We don't list a tool twice or list near-identical forks.

## Add a tool

1. Pick the category file in [`data/`](data). If none fits, say so in your pull request; new categories are discussed first.
2. Add an entry where it fits best (related tools sit together):

   ```yaml
   - name: Release Drafter
     repo: release-drafter/release-drafter   # GitHub owner/name
     url: https://example.org                # optional: the project's own website, if it has one
     description: Drafts release notes from merged pull requests as they land.
   ```

   Add `license: <SPDX id>` only when GitHub shows no license for the repository (for example when it has several license files) and you have read the license yourself.

3. Write the description as **one sentence that says what the tool does**: 20–140 characters, starting with a capital letter and ending with a period. Leave out praise ("best", "awesome", "blazing").
4. Run `npm install` once, then `npm run build`. It checks your entry and regenerates the list in `README.md`. Commit both files.
5. Open a pull request. CI checks the data, runs the tests, confirms the README is up to date, and asks the GitHub API whether the repository exists, is licensed and is active.

No Node.js? Edit the YAML on GitHub and open the pull request anyway; a maintainer will regenerate the README. Or [suggest a tool in an issue](https://github.com/jhando95/got-motion/issues/new?template=suggest-tool.yml).

## Fix or remove a tool

If an entry is wrong, has moved or is no longer maintained, open a pull request that edits or removes it, or [report it in an issue](https://github.com/jhando95/got-motion/issues/new?template=report-entry.yml). The weekly check also opens an issue listing entries that need attention; fixing those is a great first contribution.

## Improve the tooling or website

The scripts in [`scripts/`](scripts) and the site in [`site/`](site) are plain Node.js and browser JavaScript with no framework. Run `npm test` before opening a pull request, and add a test in [`test/`](test) for any behaviour you change.

## Pull request checklist

- One tool or one change per pull request, so each can be reviewed on its own.
- `npm run build` has been run and `README.md` is committed.
- `npm test` passes.
