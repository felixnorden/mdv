# packages/editor

The Vim preview adapter, the shared test harness, and the generated codecs. The
Neovim adapter is the repository root, which is the installable plugin. Install,
discovery, build, and release steps are in `README.md`.

## Rules

- This package may depend on `@mdv/core` and catalogued entries only.
- Generated output is written, never edited. `scripts/generate-editor-frames.ts`
  writes the golden frames and the two codecs; `scripts/generate-config-tables.ts`
  writes the three configuration tables. This package runs no generator of its
  own: `src/check-codec.ts` compares the package render against the committed
  bytes.
- No shell. No document text reaches a command line.
- Never commit a binary or a client build.
- A release target is added in two places together: the workflow matrix and the
  names the release job checks.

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
