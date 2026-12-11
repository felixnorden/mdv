# Effect conventions

These rules apply to every module that uses Effect. A machine holds the ones it
can see: the `@effect/tsgo` presets, `oxlint-plugins/effect-conventions.ts`, the
`@effect/language-service` diagnostics in `tsconfig.json`, and `bun run check`.
Read the library guide first: `node_modules/effect/AGENTS.md`. This file adds
the repository's own decisions. Each rule names one exemplar; copy its shape
instead of inventing a variant.

Where the rules live:

| Layer                     | Owner                                  | Severity              |
| ------------------------- | -------------------------------------- | --------------------- |
| Effect rules, four sets   | `oxlint.config.ts`, `extends`          | preset: warn or error |
| This file's own six rules | `oxlint-plugins/effect-conventions.ts` | error or warn         |
| Type-aware diagnostics    | `tsconfig.json` `diagnosticSeverity`   | per rule              |

## Build in this order

1. Read `node_modules/effect/AGENTS.md`, then this file.
2. Name the result shape of the step. Choose an Effect error channel, a
   `Result`, or an `Option`.
3. Declare the service tag with its shape inline. Put the layer next to the tag.
4. Compose the layers where the effect runs. The app entrypoint is the only
   place that turns a layer into a context.
5. Test through the service's own layer.
6. Run `bun run check:types` for the package, then `bun run check`.

## Import from the package root

Import a stable module from `effect` as a namespace: `import { Result } from
"effect"`. Name the qualified type: `Result.Result<A, E>`, `Option.Option<A>`,
`Effect.Effect<A, E, R>`. `effect-conventions/no-deep-effect-import` warns when
`Result`, `Option`, `Effect` or `Schema` comes from its own path.

Do not import the namespace and the type under the same name. TypeScript rejects
it, because `import type { Result } from "effect"` imports the namespace.

Do not rename a type to hide the qualifier (`ResultType`, `Outcome`). That is a
second name for one concept.

A module the root does not export comes by its path: `effect/FileSystem`,
`effect/Path`, `effect/crypto` (`Digest`, `SecureRandom`), `effect/http/*`. The
repo does this in `packages/app/src/platform.ts`. An unstable module also lists
its path in `allowedUnstableApis` in `tsconfig.json`.

## One name per kind of result

A service declares its layer as a static member next to the tag, in the
service's own module.

| You need                      | Name it                 | Exemplar                                                                 |
| ----------------------------- | ----------------------- | ------------------------------------------------------------------------ |
| A layer that never varies     | `static readonly layer` | `DocumentSession.layer`, `packages/core/src/session/document-session.ts` |
| A layer that takes arguments  | `static layerOf(args)`  | `CodeHighlighting.layerOf`, `packages/core/src/render/highlight.ts`      |
| A binding for another surface | a plain source name     | `MentionResolver.layerOffline`, `packages/core/src/mention/resolver.ts`  |
| The service's one test stack  | a const beside the test | `rendererTestLayer`, `packages/core/src/render/test-layer.ts`            |

Give a layer factory a default when its argument varies, and let a test pass the
binding it wants (`CodeHighlighting.layerOf(port)`). `effect-conventions/
layer-naming` warns on a variant word such as `testLayer` or `layerImpl`: the
three names above already say which kind a layer is.

## The shape lives in the type parameter

A service shape is `Tag["Service"]`, and the shape lives inline in the
`Context.Service` type parameter. Never declare a `…Service` or `…Shape`
interface for a tag's contract.

- `DocumentSession` (`packages/core/src/session/document-session.ts`) carries an
  inline shape.
- `MentionResolver` (`packages/core/src/mention/resolver.ts`) declares one
  method, so the shape stays inline and the parameter types are named.
- A named interface is for a value a service carries or returns, not for the
  service itself: `PageExportHandlers` (`packages/app/src/editor-session.ts`).

A service key is stable and path-shaped: `"@mdv/core/mention/resolver/
MentionResolver"`. Traces and `Effect.catchTag` depend on it.

## One composition root per entrypoint

`packages/app/src/platform.ts` owns the runtime stack: Bun's file system and
path, WebCrypto's `Digest` and `SecureRandom`. `packages/app/src/main.ts` is the
entrypoint that provides it, and the only place a layer becomes a context. A
test provides the layer it builds.

Do not provide a layer inside `packages/core`. Its services take their
environment as `R` and the consumer supplies it. The app's `AGENTS.md` states
the same invariant for the app: `Effect.provide` belongs at the entrypoint.

## Environment-specific bindings are test layers

A service whose binding varies (a file system, a clock, a transport, a
highlighter) takes that binding as a layer argument. A test replaces the binding
with a layer; it never builds the service by hand.

- `MentionResolver.layerOf({ transport, budgetMillis })`
  (`packages/core/src/mention/resolver.ts`), with `layerOffline` for the surface
  that cannot look anything up.
- `CodeHighlighting.layerOf(port)` (`packages/core/src/render/highlight.ts`).
- `rendererTestLayer` (`packages/core/src/render/test-layer.ts`) is the Node
  platform plus WebCrypto, imported by tests only, so `@effect/platform-node`
  never reaches the compiled graph.

`packages/core/AGENTS.md` adds the config rule: a layer that reads config takes
a fixed record in tests, and `packages/core` never reads `process.env`.

## Model an outcome, not a boolean pair

| You need                                      | Use                              | Exemplar                                                 |
| --------------------------------------------- | -------------------------------- | -------------------------------------------------------- |
| A step that succeeds with a value or refuses  | `Result.Result<Value, Failure>`  | `Translation`, `packages/core/src/diagram/translate.ts`  |
| The same, where the value is the whole result | `Result.Result<string, Failure>` | `ExportDocument`, `packages/core/src/export/document.ts` |
| A verdict with no payload                     | `Result.Result<true, Failure>`   | `Verdict`, `packages/app/src/bundle-report.ts`           |
| A lookup that may find nothing                | `Option.Option<Value>`           | `Option.isNone(read)` in `packages/app/src/main.ts`      |
| An optional field or one-branch cursor        | `undefined`                      | `DiagramPayload.lines`, `@mdv/core/protocol`             |

Never declare an `{ ok: true } | { ok: false }` union: that is `Result`, and
`effect-conventions/no-ok-union` fails it. Narrow with `Result.isSuccess` or
`Result.isFailure`, read `.success` or `.failure`, and build with
`Result.succeed` or `Result.fail`. A failure payload names the refusal, not the
step: `{ readonly reason: "document-script" }`, `{ readonly missing: readonly
string[] }`.

A `Result` that leaves the process through the protocol is a `Schema`. The wire
keeps its own shape; the boundary converts.

## Guard an index the compiler cannot see

`noUncheckedIndexedAccess` types every `values[index]` as possibly missing, even
where the same walk validated it. Do not assert it with `!`, and do not add a
guard for a branch the types already exclude: narrow first, then pass the value
in. Where a branch does exist, put the guard there and say why it cannot fire
(`packages/app/src/bench/summary.ts`: a group always holds the sample that
created it).

The repo has no parallel-array shape yet, and no `at` helper. If one appears,
name it `…ByIndex` and add one `at(values, index)` in the module that owns the
walk. `effect-conventions/by-index-read` warns on every direct read of that
name, because a `?? ` default hides a broken pairing.

## A span has a name, or it says it has none

| You need                                 | Use                           | Exemplar                                                           |
| ---------------------------------------- | ----------------------------- | ------------------------------------------------------------------ |
| A service method                         | `Effect.fn("Service.method")` | `Renderer.render`, `packages/core/src/render/renderer.ts`          |
| A helper inside a service method         | `Effect.fnUntraced`           | `packages/core/src/render/highlight.ts`                            |
| A value built once at layer construction | plain `Effect.gen`            | `MentionResolver.layerOf`, `packages/core/src/mention/resolver.ts` |

A layer initializer is not a method and gets no span of its own. A reusable
function that returns `Effect.gen` where `Effect.fn` is due fails the lint:
`effect-fn-opportunity` is an error.

## One constructor per variant

An exported union of `kind` arms puts its variants in one constructor object
next to the type, so each payload is built in one place, and
`effect-conventions/union-constructor` names a union that has none. This repo
has no such union yet; the rule is the convention, not a history.

A `Schema` is for a value that crosses a boundary: `@mdv/core/protocol`, the
editor frames, the configuration declaration. A union that never leaves the
process needs the constructor object, not a schema.

## Branch on a closed union with `Match`

A `switch` that returns a value from every case cannot prove the case list is
complete. `Match` can: `Match.exhaustive` fails the typecheck when a variant has
no arm.

| The union is                 | Write                                                                | Exemplar                                                 |
| ---------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------- |
| a string union on a field    | `Match.value(x.field).pipe(Match.when("a", …), …, Match.exhaustive)` | `packages/core/src/export/options.ts`                    |
| a union with `_tag`          | `Match.value(x).pipe(Match.tag("a", …), …, Match.exhaustive)`        | `observationFrame`, `packages/app/src/editor-session.ts` |
| one variant consumed at rest | `Match.value(x).pipe(Match.tag(…), Match.exhaustive)`                | `packages/app/src/preview-session.ts`                    |

End a closed union with `Match.exhaustive`. Never add `Match.orElse` or
`Match.otherwise` to it: the fallback arm swallows the next variant. Use those
arms only where the domain is open.

Keep `switch` for side-effect dispatch, where every arm returns `void`.
`effect-conventions/match-over-switch` warns on a value-returning `switch` over
`kind`, `_tag`, `type` or `status` in a file that imports Effect. A module with
no Effect dependency keeps its `switch`.

## Retry on the `Clock`, not on a timer port

A delay is an Effect `Clock` delay, so a test advances `TestClock` and proves it
without sleeping: `packages/app/src/coalesce.test.ts` advances 40 milliseconds
three times and asserts one render.

A Promise boundary reaches the same clock through the service that owns it. The
repo has no retry helper yet. When one is needed, write it once as a `Schedule`
in a module the callers share, and do not put the delay in both places.

## A promise stops at the periphery

Work that meets an async-only interface is periphery work: a dynamic
`import()`, a host callback, or a bundle the page loads later.

- `packages/app/src/client/diagram/engine.ts` and `diagram-watch.ts` await one
  family import and one render. Both carry an `async` header that disables
  `asyncFunction` for the promise they wrap.
- `packages/app/src/export/resolver.ts` reaches an async-only interface and
  carries the same header for the same reason.

A promise anywhere deeper is a defect: `async` inside the graph drops the typed
error channel, the interruption and the span the caller would get from
`Effect.fn`. When the graph needs such an interface, wrap it once in a service
the layer provides and call the service.

## Reach for the Effect module the rules name

`Array`, `String`, `Record`, `Number` and `Order` come from the package root,
aliased so they never shadow the language's own names:

```ts
import { Array as Arr, Number as Num, Order, Record as Rec, String as Str } from "effect";
```

`Array`, `Record`, `String` and `Number` are dual: the value-first call reads like
the native one, and the single-argument call is a pipe step.

```ts
Arr.map(items, render); // items.map(render)
Str.replace(route, /\/$/u, ""); // route.replace(/\/$/u, "")
```

A partial is worth a name when it carries meaning or is used twice, and `pipe`
reads better than a nest when three calls chain on one value:

```ts
const toPosix = Str.replaceAll("\\", "/");
const segments = pipe(decoded, toPosix, Str.split("/"));

const slug = pipe(heading, Str.trim, Str.toLowerCase, Str.replace(/\s+/gu, "-"));
```

`Str.replace` takes a string replacement. Where the rewrite reads the matched
text — decoding an HTML entity, escaping a markup character — the native
`replace` with a replacer function stays, with its reason on the line.

A conversion that changes the shape of the result says so:

- `Arr.findFirst` and `Str.indexOf` return an `Option`. Test it with
  `Option.isSome`. Where the number itself is the point, bind the default once —
  `const indexOrMinusOne = Option.getOrElse(() => -1)` — and reuse it, or pass the
  value first: `Option.getOrElse(found, () => -1)`. Both are data-first and
  data-last, as everywhere in Effect.
- `Arr.sort` takes an `Order` and returns a new array. Build the order once and
  name it: `const bySize = Order.mapInput(Order.Number, (file: File) => file.size)`.
  A comparator over a domain table is an `Order.make`, not a subtraction. The
  built-in orders are `Order.String` and `Order.Number`, capitalised.
- `Str.localeCompare` returns an `Ordering` of `-1`, `0` or `1`, so it is a
  comparison, not a distance.
- `Num.clamp({ minimum, maximum })` and `Num.between({ minimum, maximum })`
  replace nested `Math.min`/`Math.max` and range guards. `clamp` answers the
  minimum for `NaN`, so a non-finite value lands on the floor rather than on
  `NaN`; where that matters, guard the input instead of relying on the clamp.

## Parse text with a schema, not with a guard

A value read out of text — a file line, a DOM attribute — is decoded, not
asserted. `Schema.decodeOption` answers the value or nothing, and the schema
carries the shape and the range:

```ts
const PortFromString = Schema.FiniteFromString.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1, maximum: 65535 }),
);
const portOf = Schema.decodeOption(PortFromString);
```

`FiniteFromString` reads the line the way `Number` does, so a filter states what
the format has to hold rather than leaving a lenient parse behind an `if`.
`packages/app/src/client/scroll-anchor.ts` decodes a `data-block-id` the same way:
a page that wrote something else gets no offset, not a throw.

`decodeOption` takes the schema's encoded type: `string` for `FiniteFromString`,
the literal union for `Schema.Literals(["pdf", "html"])`. `decodeUnknownOption`
takes `unknown`: use it when the value is a setting or a field the code cannot
vouch for. `packages/app/src/export/target.ts` decodes a configured format that
way, because the literal union would refuse a `string` argument at the type
level, before any value is read.

## Test a law with an `Arbitrary`

Use a property test when the claim holds for every input of a pure function: a
round trip, an invariant, a refusal. Use an example test for one branch, one
message, one wiring.

- Write `it.prop("law", [schema, other], ([a, b]) => { … })`. Build the input
  from a `Schema`; Effect derives the generator. Exemplar:
  `packages/core/src/session/cursor.test.ts`.
- Compose a larger generator from `Schema.Struct` and `Schema.Array`:
  `packages/core/src/render/options.test.ts` derives a `RenderOptions` schema
  and asserts the law over it.
- Write the service test as `it.effect`, and provide the layer the service
  ships: `it.effect` plus `Effect.provide(layer)` appears in
  `packages/app/src/coalesce.test.ts` and `packages/core/src/render/highlight.test.ts`.

## The rule set is the ownership boundary

`oxlint.config.ts` is the only owner of the Effect rule set. It extends
`style`, `correctness`, `antipattern`, `effectNative` and `recommended`, in that
order, with `recommended` last because only it marks its correctness rules as
`error`. The first four add the rules `recommended` leaves out, among them the
platform globals that Effect replaces. They are warnings, so the gate stays
green while the findings are worked down.

Do not switch a rule off to silence a finding. Fix the code, or write the reason
beside the rule in `oxlint.config.ts`. The `overrides` block is the index of what
is off and why: the five scopes (scripts, the measurement harness, the
`page.evaluate` bodies in `packages/app/e2e`, the two protocol encoders, the
CLI's stdout), `missing-pipeable-signature` (plain exported helpers with no pipe
call site), and the test-only shapes.

`effect-tsgo patch --typescript --oxlint` in the root `postinstall` puts the
same diagnostics in `tsc`, so `bun run check:types` and the editor agree with
`bun run lint`.
