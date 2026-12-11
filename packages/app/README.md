# app

The preview app: a thin Bun edge plus the effect-ui page it serves.

## Commands

```sh
bunx playwright install chromium
bun run preview fixtures/kitchen-sink.md   # render, build once, serve, open
bun run render fixtures/kitchen-sink.md    # print the document model
bun run bench                              # render timings for the fixtures
bun run build                              # write dist/client and the export families
bun run dev                                # app on the fixed dev port 4317
bun run dev:client                         # Vite dev server (page only)
bun run check:page                         # Chromium: smoke and every example
bun run check:a11y                         # Chromium: axe, contrast, focus, scroll
```

Both browser suites stay outside `bun run check`, because they need Chromium.
The page's regression bench is the root `measure:arms`: it writes raw runs to
the gitignored `packages/app/bench/arms/` and keeps its records under
`docs/effect-ui/`.

`bun run preview` renders first (a render failure exits before binding), builds
the page once when the artifact is missing, prints the loopback URL, and opens
it. `bun run dev` binds the fixed dev-only port from `src/dev-config.ts` and
opens nothing; `bun run dev:client` proxies `/rpc`, `/local`, and `/image-root`
to it.

## Build

`vite.config.ts` uses absolute paths for `root` and `build.outDir`, so a build
started from the repo root resolves `src/client` and writes
`packages/app/dist/client`. `bun run build` then writes the self-contained
export families. `dist` stays gitignored. `client-assets.ts` serves `client/`
from beside `process.execPath` for a compiled server, and `../dist/client` for a
checkout.

## Page

`src/client/` holds the page. It is Effect-based and framework-free: `main.ts`
mounts it, `store.ts` reduces the wire into state, and `atoms.ts` derives the
facts the regions read. The HAST mapper is `hast-tree.ts`, `hast-props.ts`, and
`mapper.ts`; block rendering is `view/blocks.ts` and the rest of `view/`; the
chrome is `regions/`; the page wire is `transport.ts` and `supervisor.ts`;
scroll sync is `sync-scroll.ts` and `scroll-anchor.ts`.

The palette lives in `daisyui.css` as tokens. `styles.css` holds sizes and
aliases only.

## Tests

App tests run on Node with Vitest. They open no browser: the store, the mapper,
and the theme are pure or injected. The two browser suites are separate. Read
the root [`README.md`](../../README.md) for setup and the replace-the-app guide.
