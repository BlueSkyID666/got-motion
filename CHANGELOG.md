# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

For the detailed day-by-day history, see [docs/DEVLOG.md](./docs/DEVLOG.md).

## [0.1.0] - Unreleased

This is the first versioned release. It includes a 12-route campaign with medals, ghosts, skins, and power-ups, the Forge in-game editor and the standalone level editor, optional Supabase-backed community levels, and a PWA deployment to GitHub Pages. It also includes the repository cleanup below.

### Added
- MIT license, contributing guide, code of conduct, security policy, and issue/PR templates.
- CI workflow that type-checks, builds, and runs the browser smoke tests on every push and pull request.
- Dependabot updates for npm packages and GitHub Actions.

### Changed
- Rewrote the README with features, controls, scripts, testing, and project structure.
- Moved the development log to `docs/DEVLOG.md` and the design docs to `docs/design/`.

### Fixed
- The Forge smoke test no longer fails when an earlier step leaves the canvas in pointer lock.
- Smoke tests now report browser-launch and server-startup errors instead of exiting silently.

### Removed
- Unused Vite template assets.

