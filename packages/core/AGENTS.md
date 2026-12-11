# AGENTS.md

`packages/core` is the shared Effect core. It has no framework and no UI. Its
only I/O is a dynamic import of a bundled Shiki grammar, theme, or engine WASM,
which keeps the renderer's output pinned without reading user files. A module
that needs a server, a user file, or a UI belongs in a consumer. `README.md`
describes what belongs here and shows the service pattern.

Read `node_modules/effect/AGENTS.md`, then `docs/effect-conventions.md` at the
repository root, before writing Effect code. The repository pins Effect 4.

## Rules

- `effect` and the render stack — the Markdown parser, the plugin set, the
  highlighter, and the math renderer — are the runtime dependencies; `README.md`
  lists them. Do not add a framework, a server, or a file-system module.
- Every exported service ships a testable layer. A layer that reads config takes
  a fixed record in tests; never read `process.env` in this package.
- Keep service keys and error tags stable. Traces and `Effect.catchTag` depend
  on them.
- This package is source-only. Consumers load `src/index.ts`; there is no build
  step.
- Tests use `@effect/vitest` in the plain Node pool. Keep `vitest.config.ts`
  plugin-free.
- `Effect.provide` belongs at entrypoints, not in this package.
- Hashes are taken after sanitization and highlighting, over the exact subtree
  the client receives, salted with the options hash.
- Block ids live only in the session. The renderer mints no identity.
- A new block kind is data on the wire. It never moves `PROTOCOL_VERSION`.
