# Releasing web-game-harness

Releases are published to npm by the [`Release web-game-harness`](../../.github/workflows/release-harness.yml) workflow, with [provenance](https://docs.npmjs.com/generating-provenance-statements) so anyone can check the package was built from this repository.

## One-time setup

1. Create the package on npm, or let the first publish create it.
2. Give the workflow permission to publish, in one of two ways:
   - **Trusted publishing (preferred, no secret):** on npmjs.com, open the package's settings, add a trusted publisher for GitHub Actions with repository `jhando95/got-motion`, workflow `release-harness.yml` and environment `npm`.
   - **Token:** create a granular npm access token that can publish `web-game-harness`, and save it as the `NPM_TOKEN` secret of the `npm` environment (Settings → Environments → npm).
3. Optionally, add required reviewers to the `npm` environment so each release waits for approval.

## Each release

1. Update `version` in `packages/web-game-harness/package.json` (follow [Semantic Versioning](https://semver.org/)).
2. In `CHANGELOG.md`, rename `Unreleased` to the version and today's date.
3. Merge to `main`, then tag that commit and push the tag:

   ```bash
   git tag web-game-harness-v0.1.0
   git push origin web-game-harness-v0.1.0
   ```

The workflow checks that the tag matches the version, builds, runs the package and example tests, and publishes. To try everything except the publish step, run the workflow by hand from the Actions tab with **dry run** ticked.
