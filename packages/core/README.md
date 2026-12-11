# core

The shared Effect core of this monorepo. It holds domain logic, typed errors,
and tests, and it has no framework or runtime dependency.

```txt
src/
├─ model.ts              # BlockId, BlockKind, LineRange schemas
├─ protocol.ts           # protocol v1, codecs, and the golden-frame surface
├─ editor-protocol.ts    # the editor wire: versions, members, and schemas
├─ editor-frame.ts       # frame encoding shared by both adapters
├─ page-rpc.ts           # the page wire's RPC route
├─ protocol-baseline.ts  # the baseline spellings the protocol still accepts
├─ log-directory.ts      # the log path rule
├─ config/               # one key declaration, validation, and render options
├─ render/               # Markdown to Block and DocumentModel
├─ session/              # block diff, cursor, and the document session
├─ mention/              # mention profiles, collection, and resolution
├─ diagram/              # diagram families, classification, and translation
├─ export/               # the export document, options, and print surface
├─ theme/                # the theme registry
└─ index.ts              # the package's public surface
```

`package.json` publishes more than the barrel, so a consumer loads only what it
needs: `@mdv/core/model`, `protocol`, `page-rpc`, `editor-protocol`,
`editor-frame`, `export`, `config`, `theme`, `log-directory`, and
`diagram/translate`. The page imports `@mdv/core/protocol` so it ships schema and
types rather than the renderer.

## What belongs here

- **Domain services.** `Renderer` and `DocumentSession` are the worked
  examples: a `Context.Service` with a static `Layer`, a typed error raised with
  `yield*`, and an `Effect.fn` method with a trace span.
- **Rules the app must not reimplement.** If two packages need the same check,
  it belongs here.
- **Schemas for boundaries.** Add a `Schema.Class` when a service takes or
  returns a shape that crosses JSON, HTTP, or storage.

Keep it dependency-light: `effect`, `markdown-it`, the Markdown plugin set
(`@mdit/plugin-katex`, `@mdit/plugin-footnote`, `markdown-it-deflist`,
`markdown-it-emoji`), the HAST utilities, `yaml`, `katex`, and `shiki` are the
runtime dependencies. No `node:fs`, no server, no UI. The
only I/O is a dynamic import of a bundled Shiki grammar, theme, or the
Oniguruma engine WASM. A module here must run under Bun and under vitest
unchanged.

Highlighting uses Shiki's Oniguruma WASM engine. The JavaScript regex engine
compiled the TypeScript grammar for about 1.15 s on the first render; Oniguruma
brings that first render to about 100 ms with identical output.

`render/renderer.ts` demonstrates the pattern: a `Context.Service` with a static
`Layer`, a typed error raised with `yield*`, and an `Effect.fn` method with a
trace span. `session/document-session.ts` shows the `Layer.succeed` variant. The
tests build the same layer from a record, so they never read the real
environment.

The root [`README.md`](../../README.md) has the pattern table.

## Consumption

This package is private and source-only: `exports` points at `src/index.ts`, and
there is no build step. Bun strips the types when it loads the package, and a
bundler would do the same.

```ts
import { Renderer, DocumentSession } from "@mdv/core";
```

Each consumer adds the package with `workspace:*`.

## Learn more

- `AGENTS.md` in this directory: what to read before changing this package.
- Root [`README.md`](../../README.md): setup, Bun and Node split, and replacing
  the app.
- Effect docs: <https://effect.website>
