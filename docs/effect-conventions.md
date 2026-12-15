# Effect conventions

Every module that uses Effect follows these rules. Read
`node_modules/effect/AGENTS.md` first, then
`node_modules/@ftrdotdev/effect-conventions/docs/effect-conventions.md`. The
package owns the rules, their severities and their reasons. This file names one
exemplar per convention for this repo, and records the decisions the package
cannot make.

## Where the rules live

| Fact                             | Owner                                                             |
| -------------------------------- | ----------------------------------------------------------------- |
| The rule set                     | `oxlint.config.ts`, `extends: [recommended]`                      |
| What a rule reports, and its fix | `node_modules/@ftrdotdev/effect-conventions/docs/rules/`          |
| The deviations this repo allows  | the `overrides` block in `oxlint.config.ts`                       |
| Editor and `tsc` diagnostics     | none: `bun run lint` reports them, `tsconfig.json` turns them off |
| The gate                         | `bun run check`, which runs `bun run lint` first                  |

Two namespaces hold the rules: `@ftrdotdev/effect-conventions/*` for the ten
local rules and `effecttsgo/*` for the upstream ones. This repo extends
`recommended`, where the ten are warnings and `strict` is the level that makes
them errors.

## One exemplar per convention

- Import from the package root, never a deep path (`no-deep-effect-import`):
  `effect/FileSystem`, `effect/Path` and `effect/crypto` in
  `packages/app/src/platform.ts`.
- Declare the service shape inline in the `Context.Service` parameter
  (`inline-service-shape`): `DocumentSession`,
  `packages/core/src/session/document-session.ts`.
- Put a layer at module scope, named after its service (`layer-binding`):
  `DocumentSessionLayer` beside the tag, and `MentionResolverOfflineLayer` for a
  second source.
- Name the service key `@mdv/<package>/<path>/<Service>`, as in
  `@mdv/core/mention/resolver/MentionResolver`: traces and `Effect.catchTag`
  depend on it.
- Compose the graph in one module (`strict-effect-provide`): `PlatformLayer` in
  `packages/app/src/platform.ts`, provided by `packages/app/src/main.ts`.
- Give a varying binding to a test as a layer (`Environment-specific bindings
  are test layers`): `CodeHighlightingLayer(port)` and
  `MentionResolverLayer({ transport, budgetMillis })`.
- Model a refusal as a `Result`, never an `{ ok }` pair (`no-ok-union`):
  `Translation`, `packages/core/src/diagram/translate.ts`.
- Name every span (`named-span`): `Effect.fn("Renderer.render")`,
  `packages/core/src/render/renderer.ts`. A function that returns `Effect.gen`
  where `Effect.fn` is due fails `effect-fn-opportunity`, which the package
  raises to `error`.
- Branch on a closed union with `Match` (`match-over-switch`), and give one
  `Match.exhaustive` no fallback arm (`no-fallback-beside-exhaustive`):
  `packages/core/src/export/options.ts`.
- Decode text with a `Schema` (`global-json`, `schema-sync`): `Schema.decodeOption`
  over a `data-block-id` in `packages/app/src/client/scroll-anchor.ts`.
- Alias the data modules (`effect-data-module-alias`): `Array as Arr`,
  `String as Str`, `Record as Rec`, `Number as Num`.
- Test a law with an `Arbitrary`: `it.prop` in
  `packages/core/src/session/cursor.test.ts`.

## Decisions this repo makes

- No layer lives on a class: `effecttsgo/no-static-layer-on-service` reports the
  static member, `Command.Service`'s `static readonly layer = this.toLayer(...)`
  form included, and `@ftrdotdev/effect-conventions/layer-binding` reports a
  module-level name that hides the service. `StartExportLayer` and
  `FollowLinkLayer` sit beside their Commands in
  `packages/app/src/client/commands.ts` and merge at
  `packages/app/src/client/main.ts:122`. The exemplars above show the plain and
  the second-source shape, and the test-layer bullet below shows the variant.
- No parallel array and no `at` helper exist yet, so `no-by-index-read` has
  nothing to report. The first one adds `at(values, index)` in the module that
  owns the walk.
- No exported `kind` union exists yet, so `union-constructor` has nothing to
  report either.
- Where a rewrite reads the matched text, decoding an HTML entity or escaping a
  markup character, keep the native `replace` with a replacer function and state
  the reason on the line.
- `allowedUnstableApis` in `tsconfig.json` allows two names,
  `@effect/vitest#it` and `@effect/vitest#layer`. `unstable-api-usage` reports
  anything else.
- `RendererTestLayer` in `packages/core/src/render/test-layer.ts` and
  `PlatformTestLayer` in each package's `src/test-platform.ts` are the Node
  platform plus WebCrypto, so `@effect/platform-node` never reaches the compiled
  graph.
- A test body is Effect code. It runs as `it.effect`, reads a fixture through the
  `FileSystem` service the test layer provides, and builds its fixture path from
  `import.meta.dirname`. A fixture that must exist is read with
  `.pipe(Effect.orDie)`: a missing fixture is a defect, not an `Option`. A body
  that waits on the real clock uses `it.live`, because `it.effect` installs the
  test clock.
- No unit test outside the three `overrides` imports a module the rule maps. The
  map is four modules and no others: `node:fs`, `node:path`, `node:child_process`
  and `node:crypto` become `FileSystem`, `Path`, `ChildProcess` from
  `effect/process` and `crypto`. A spawn goes through the `ChildProcessSpawner`
  service. `node:os`, `node:buffer`, `node:url` and `node:vm` are unmapped and
  stay where a file needs them. The bench and the Playwright suites keep
  `node:fs` and `node:os`, which is why they sit in an override.
- A test file leads with `// @effect-diagnostics <rule>:off`, and every directive
  it needs sits on that one line, one, two or three of them. `strictEffectProvide`
  is off because the test is the entry point that supplies the layer, which the
  rule itself names as the exception. `unstableApiUsage` is off for
  `effect/FileSystem`, `effect/Path`, `effect/crypto` and `effect/http`, which are
  v4 unstable modules. `experimentalApiUsage` stays off where a test drives
  `effect/ui`. The finding behind each directive is fixed in the test, not
  silenced.
- `packages/app/src/test-http.ts` is the one HTTP edge in the suites. It runs the
  request through `HttpClient` and hands back the Web `Response`, so a test keeps
  asserting wire facts (status, content type, `no-store`) and no suite calls the
  global `fetch`.
- `packages/core` never reads `process.env`. A layer that needs config takes a
  fixed record in tests.

## The rule set belongs to the package

`oxlint.config.ts` extends `recommended` and nothing else. The package composes
the five upstream presets, turns on the opt-in rules and sets each severity. Read
its `docs/overrides.md`, not this file, before disputing one.

Our file adds the boundaries, because only this repo knows which code runs before
the app graph exists:

- Three `overrides`, each spreading `effectNativeOff`: the build scripts and the
  editor's check scripts, the four Playwright suite directories, and the bench.
  Those files use `console`, `process.env` and a plain `async` on purpose.
- `effecttsgo/strict-boolean-expressions` is off in the same three scopes, where
  a truthiness test over subprocess output is the point.
- Nothing else is off. Do not switch a rule off to silence a finding: fix the
  code, or write the reason beside the rule and record it here.

The preset relaxes three rules in `**/*.test.ts`, `**/*.test.tsx` and
`**/*.spec.ts`: `match-over-switch`, `typescript/no-non-null-assertion` and
`typescript/no-unnecessary-type-assertion`.

`bun run lint` is `effect-tsgo --tsrs-lint oxlint --type-aware --deny-warnings`,
with `tsrs` as the type-aware engine. Lint is the only carrier of these
diagnostics: `tsconfig.json` sets `diagnostics: false`, so neither `tsc` nor the
editor repeats them and a finding appears once. `effect-tsgo patch --typescript
--oxlint` in `postinstall` is still what installs the Oxlint binding that lint
runs on. `--deny-warnings` is what holds the line, because the preset keeps the
ten local rules at `warning`: without it a warning would exit 0.
`bunx @ftrdotdev/effect-conventions doctor` proves the wiring: the preset, the
pinned versions, `diagnostics: false`, the skill and the scripts.
