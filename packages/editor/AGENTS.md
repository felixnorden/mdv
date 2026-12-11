# packages/editor

The Vim preview adapter, the shared test harness, and the generated codecs. The
Neovim adapter moved to the repository root, which is the installable plugin.

## Rules

- This package may depend on `@mdv/core` and catalogued entries only.
- The codec comparison (`src/check-codec.ts`) imports the package render
  (`src/render-codecs.ts`) and reads the committed bytes. The package writes no
  generator output; two root scripts write it. `scripts/generate-editor-frames.ts`
  writes the golden frames and the two codecs. `scripts/generate-config-tables.ts`
  writes the three configuration tables: the Neovim copy at the repository
  root, the Neovim mirror in this package, and the Vim table.
- No shell. No document text reaches a command line.

## Install and artifacts

- The binary lands in the adapter's `bin/`, which is `/bin/` at the repository
  root and `packages/editor/vim/bin/` for a standalone Vim install. Both are
  gitignored. Never commit a binary or a client build.
  `scripts/build-editor-server.ts` is the only writer. `install.sh` downloads the release tarball first and falls back to
  that script, installing dependencies on a fresh clone.
- The compiled server serves `client/` from the directory beside
  `process.execPath`. A checkout serves `packages/app/dist/client`.
- Discovery checks the adapter's `bin/mdv-<os>-<arch>`, then the shared
  `bin/mdv-<os>-<arch>` at each level, and on Windows the `.exe` form. The
  checkout fallback comes last; `g:markdown_viewer_server` still wins.
- `packages/editor/src/install-sh.test.ts` pins every install path: a good
  download, a mismatched checksum, no download with a warm checkout, a fresh
  clone, `MDV_BUILD_FROM_SOURCE=1`, no curl, and no way out at all. A machine
  with an existing binary sets `vim.g.markdown_viewer_server` and never runs the
  hook.
- `.github/workflows/release.yml` publishes the five artifacts on a `v*` tag.
  `MDV_TARGET=bun-<os>-<arch>` cross-compiles one, `MDV_ARCHIVE_DIR` writes its
  tarball and `.sha256`, and the tarball names are the ones the release job
  checks: `mdv-darwin-arm64`, `mdv-darwin-x64`, `mdv-linux-arm64`,
  `mdv-linux-x64`, `mdv-win32-x64`. Add a target in both places together.

## Refresh

- **Replay rule.** Due timers fire before an event at or past their due time, in
  due order. The case clock only ever reads a case's offsets. Neither runner owns
  window arithmetic.
- **Subject rule.** A buffer-scoped event reads `args.buf`; a cursor event reads
  the current buffer.
- **Identity rule.** The identity is the bound buffer number, never its name, so
  `:saveas` heals.
- **Flush rule.** The trailing send re-reads and re-applies the gate; `pending`
  is a wake, never a snapshot.
- **Window rule.** A window opens only after a send leaves; an immediate trigger
  never schedules; a nil or non-positive timer handle means no window.
- **Stub rule.** `tests/stub-server.ts` is a test double, never imported by
  product code. It records digests and never document text, and builds its
  frames with `encodeFrame` from core.
- **Manual rule.** The text comparison is skipped; the identity re-check is not,
  so a manual press on another buffer is inert and silent.
