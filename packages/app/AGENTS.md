# AGENTS.md

`packages/app` is the preview app: the thin edge and the page. It owns no render
logic, no block identity, and no protocol shapes — those live in `@mdv/core`.
Structure, commands, and page modules are in `README.md`.

## Rules

- Domain logic belongs in core. This package stays a thin edge.
- `Effect.provide` is correct at this entrypoint (`src/main.ts`); the file
  disables `strictEffectProvide` for that reason. Do not copy the comment into
  library code or tests except where a test builds its own layer.
- Import protocol code from `@mdv/core/protocol`, never the core barrel, so the
  page ships schema and types rather than the renderer.
- Read config through Effect `Config` in a core layer, never with `process.env`
  here.
- Every command has a test that does not open a socket, a browser, or the real
  file system. Bun-only code stays out of anything a test imports.
- Adding a build means three places together: the package script, a root `build`,
  and a CI step. Never add only one.
- `client-assets.ts` must keep working for a compiled server and for a checkout.
  A compiled binary without an adjacent client reports a reinstall message and
  never falls back to Vite.
- Colours live in `src/client/daisyui.css` as CSS variables. A component uses the
  variables and never contains a colour literal.
