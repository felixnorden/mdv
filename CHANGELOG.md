# Changelog

All notable changes to mdv are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.4.3] - 2026-12-05

### Fixed

- A buffer switch in one window no longer ends the hidden buffer's preview.
  Each buffer keeps its own tab, job, and page address, and switching back
  reuses them.
- `preview.auto_close` closes a page on buffer delete or wipe, not on
  `BufHidden`, so hidden buffers keep their pages. The Vim adapter now honors
  the key on deletion.
- Combined preview keeps its row when a former member is deleted and ends only
  when the last loaded member unloads with auto-close on.

## [0.4.2] - 2026-12-05

### Changed

- `mention.scope` is optional. User, channel, emoji, and timestamp tokens expand
  without it; a role token reports `scope_missing` until the profile names its
  guild.

## [0.4.1] - 2026-12-05

### Changed

- Development and release builds use Node 26, and the release workflow uses
  Node 24-based artifact actions. The lint baseline is warning-free.

### Fixed

- The installer stages the server binary and renames it into place. Overwriting
  it in place could leave macOS killing the updated binary on launch.

## [0.4.0] - 2026-12-05

### Added

- Optional Discord mention expansion. A document declares one `mention`
  profile in its front matter, and `preview` expands user, channel, role,
  custom emoji, and timestamp tokens. `render` and `export` stay offline.
- `preview.diagnostics` with `off`, `summary`, and `full`. The page prints an
  issues card and hover reasons, and the editor receives one diagnostics frame
  per reason set.
- `MDV_DEBUG_MENTIONS=1` traces each lookup URL, status, timing, and a redacted
  response excerpt to standard error.
- A Discord setup guide at [`docs/mentions/discord.md`](docs/mentions/discord.md)
  covering the bot token, the one-guild `scope`, permissions, and
  troubleshooting.

### Changed

- Preview refinement is required for pending documents, and stale refinement
  results are dropped in both preview and editor sessions.
- The editor invalidates a previous refinement before rendering a newer
  document, so an older result cannot paint after it.
- The mention transport reads `MDV_DEBUG_MENTIONS` through Effect `Config` and
  reports body-read failures.

### Fixed

- A stale mention refinement can no longer replace a newer document's results.
- Cold Discord lookups now finish within the batch budget instead of remaining
  pending.

### Security

- `MDV_DEBUG_MENTIONS` response excerpts redact the Discord authorization
  token.

[Unreleased]: https://github.com/felixnorden/mdv/compare/v0.4.3...HEAD
[0.4.3]: https://github.com/felixnorden/mdv/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/felixnorden/mdv/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/felixnorden/mdv/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/felixnorden/mdv/compare/v0.3.0...v0.4.0
