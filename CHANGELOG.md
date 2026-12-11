# Changelog

All notable changes to mdv are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.5.0] - 2026-12-11

### Changed

- The page is the effect-ui port. Its client subtree is `packages/app/src/client/`, its entry is
  `src/client/index.html`, one Vite build emits it, and its browser suite is `check:page`.
- The Effect conventions are enforced: `oxlint.config.ts` extends the `style`, `correctness`,
  `antipattern`, `effectNative` and `recommended` presets with six local rules, and
  `docs/effect-conventions.md` records the idiom `AGENTS.md` points at.
- A refusal is a `Result` value, not a `{ ok }` union: the translator, the configuration check, the
  export document, the export job, the bench and the diagram engine carry their failure in the type.
- Collections, strings, numbers and records go through Effect's `Arr`, `Str`, `Num` and `Rec`, and the
  session paths read the clock from the runtime (`Clock.currentTimeMillis`, `DateTime`, and
  `performance.now` for the quiet window).
- `MDV_DEBUG_MENTIONS` reads the spellings `Config.Boolean` accepts (`1`, `true`, `yes`, `on`, `y`), not
  `1` alone. The match is case-sensitive, so `TRUE` is a value it cannot read, and such a value reads
  as off rather than failing the lookup.
- The configured export format is matched without regard to case, the way an argument's extension
  already was: `HTML` names html, and a value that is neither name still falls back to the default.
- `measure:arms` refuses an argument it cannot read — `--iterations=abc`, `--settle=x`,
  `--fixtures=designn` — instead of measuring nothing and writing a record. `--settle` takes a whole
  number of milliseconds, and `--iterations=0` still asks for the capture and warmup windows alone.

### Removed

- The React client: `src/client/*.tsx` and its tests, the `/ws` transport, `socket.ts`'s client,
  `e2e/`, `playwright.config.ts`, `bench/browser-baseline.json` and `bench:browser`, and the React
  packages from the catalog.
- The experiment's decision machinery: `bench/{mapping,hotspot,calibration,rule,promotion,engine,verdict,report,comparability,arm-address,runs}.ts`
  and their tests, `docs/effect-ui/{mapping,mapping-v2}.md`, and the `check:mapping`, `verdict:arms`
  and `calibration:report` commands.
- `check:a11y:port` and its swap script, `preview:effect`, `--arm`, and the ported page's dev gate.
- The experiment's dated records under `docs/effect-ui/`: `decisions.md`, `verdict.md`, `cleanup.md`,
  `calibration.md`, the bench note, the handoff and the `slice-*.md` verdicts. The figures they
  carried stay in `bench/arms-summary.json` under `rebased`.

### Added

- A regression bench for the page: a pinned fixture with a provenance digest, a replay driver, metric
  collectors and a one-condition schedule with one browser context per window. It is not part of
  `bun run check` and adds no CI job.
- `measure:arms`, documented in the README and `AGENTS.md`.
- The surviving records under `docs/effect-ui/`.

### Fixed

- `dev <file> --port` with no value said `editor --port needs a value`; the message names the command
  that was asked.
- An image size whose spec exceeds a safe integer rendered `width="Infinity"`. A pixel count is a
  positive whole number the number type holds exactly, and anything else renders no side.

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

[Unreleased]: https://github.com/felixnorden/mdv/compare/v0.5.0...HEAD
[0.5.0]: https://github.com/felixnorden/mdv/compare/v0.4.3...v0.5.0
[0.4.3]: https://github.com/felixnorden/mdv/compare/v0.4.2...v0.4.3
[0.4.2]: https://github.com/felixnorden/mdv/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/felixnorden/mdv/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/felixnorden/mdv/compare/v0.3.0...v0.4.0
