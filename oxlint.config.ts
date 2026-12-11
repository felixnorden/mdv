import {
  antipattern,
  correctness,
  effectNative,
  recommended,
  style,
} from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "oxlint";

// One config for the whole monorepo. The root `lint` and `fmt` scripts run from
// this directory, so patterns are relative to the repo root.
//
// Team presets, in this order:
// - `style`, `correctness` and `antipattern` add the Effect rules that
//   `recommended` leaves out; `effectNative` adds the rules that keep Effect
//   code off the platform globals directly.
// - `recommended` must stay last: oxlint applies a later `extends` entry over an
//   earlier one, and only `recommended` marks its correctness rules as `error`.
//   Moving it earlier downgrades those rules to a warning.
// - `./oxlint-plugins/effect-conventions.ts` holds the rules the presets cannot
//   express, one per convention in `docs/effect-conventions.md`.
// - the presets keep their own severities: `error` for the correctness rules,
//   `warning` for style and antipattern. A warning does not fail `bun run
//   check`, so the gate stays green while a finding is worked down.
//
// This config is the only owner of the Effect diagnostics. The
// `@effect/language-service` plugin in `tsconfig.json` runs the same rules
// through `tsc` with its own severity table, so the editor and
// `bun run check:types` agree with the gate.
// The native set, one rule at a time, for a path that runs outside any Effect
// runtime. A path with no runtime has no Effect API to migrate to, and listing
// the 29 rules at each such path would drift from the preset.
const effectNativeOff = {
  "effecttsgo/abort-controller-in-effect": "off",
  "effecttsgo/async-function": "off",
  "effecttsgo/crypto-random-uuid": "off",
  "effecttsgo/crypto-random-uuid-in-effect": "off",
  "effecttsgo/extends-native-error": "off",
  "effecttsgo/global-console": "off",
  "effecttsgo/global-console-in-effect": "off",
  "effecttsgo/global-date": "off",
  "effecttsgo/global-date-in-effect": "off",
  "effecttsgo/global-fetch": "off",
  "effecttsgo/global-fetch-in-effect": "off",
  "effecttsgo/global-json": "off",
  "effecttsgo/global-json-in-effect": "off",
  "effecttsgo/global-random": "off",
  "effecttsgo/global-random-in-effect": "off",
  "effecttsgo/global-timers": "off",
  "effecttsgo/global-timers-in-effect": "off",
  "effecttsgo/instance-of-schema": "off",
  "effecttsgo/new-promise": "off",
  "effecttsgo/node-builtin-import": "off",
  "effecttsgo/prefer-effect-array": "off",
  "effecttsgo/prefer-effect-number": "off",
  "effecttsgo/prefer-effect-record": "off",
  "effecttsgo/prefer-effect-string": "off",
  "effecttsgo/process-env": "off",
  "effecttsgo/process-env-in-effect": "off",
  "effecttsgo/promise-all-in-effect": "off",
  "effecttsgo/promise-race-in-effect": "off",
  "effecttsgo/schema-sync": "off",
} as const;

export default defineConfig({
  extends: [style, correctness, antipattern, effectNative, recommended],
  jsPlugins: ["./oxlint-plugins/effect-conventions.ts"],
  plugins: ["effecttsgo", "typescript", "unicorn", "oxc", "import", "node", "promise"],
  categories: {
    correctness: "error",
    suspicious: "warn",
    perf: "warn",
  },
  rules: {
    // A method read off an object loses its `this`. Fail, because the call site
    // then throws at runtime instead of at the typecheck.
    "typescript/unbound-method": "error",
    // A `!` or a cast the compiler already knows to be true hides a narrower
    // type that a guard or a decode can keep. Both hold off only in tests, where
    // a fixture the test just built makes the assertion readable.
    "typescript/no-unnecessary-type-assertion": "error",
    "typescript/no-non-null-assertion": "error",
    // A reusable function that returns `Effect.gen` where `Effect.fn` is due is
    // a lost span. Fail: the repo has no legitimate case.
    "effecttsgo/effect-fn-opportunity": "error",
    // Effect's discriminator and this repo's public test hooks start with an
    // underscore by design.
    "eslint/no-underscore-dangle": [
      "warn",
      { allow: ["_tag", "__mdvAppearance", "__mdvDraw", "__mdvBlock"], allowAfterThis: true },
    ],
    // This repo exports plain helpers, called directly. Converting the exports
    // to annotated `Function.dual` wrappers was tried and reverted: `dual`
    // rejects arity 1, and any helper with an optional parameter resolves a
    // short data-first call as data-last, so call sites such as
    // `readDelegatesConfig(dir)` return a function at runtime. The rule has no
    // allow-list option.
    "effecttsgo/missing-pipeable-signature": "off",
    // The six local rules. `no-ok-union` fails because an `{ ok: true } |
    // { ok: false }` union is `Result`; the rest warn, because a wrong name or a
    // readable `switch` costs review time, not correctness.
    "effect-conventions/no-ok-union": "error",
    "effect-conventions/layer-naming": "warn",
    "effect-conventions/no-deep-effect-import": "warn",
    "effect-conventions/union-constructor": "warn",
    "effect-conventions/match-over-switch": "warn",
    "effect-conventions/by-index-read": "warn",
  },
  overrides: [
    {
      // The measurement harness writes the page's own hooks (`__arms`,
      // `__gesture`, `__frames`), which carry the double underscore on purpose.
      files: [
        "packages/app/e2e-a11y/**",
        "packages/app/e2e-arms/**",
        "packages/app/e2e-harness/**",
      ],
      rules: { "eslint/no-underscore-dangle": "off" },
    },
    {
      // One exemption, three local rules, every test file: a test may dispatch on
      // a fixture with a switch, and it may assert on a fixture it just built
      // with `!`. The rules protect the production branch and the production
      // guard.
      files: ["**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts"],
      rules: {
        "effect-conventions/match-over-switch": "off",
        "typescript/no-unnecessary-type-assertion": "off",
        "typescript/no-non-null-assertion": "off",
        // Tests drive one step at a time, provide layers directly, and name
        // unstable test helpers. The same three rules are off for test globs in
        // the root `tsconfig.json` plugin options.
        "effecttsgo/async-function": "off",
        "effecttsgo/unstable-api-usage": "off",
        "effecttsgo/strict-effect-provide": "off",
        // A test asserts what a sync codec returns, or that it throws. The
        // production code keeps the rule; the three encoders carry their reason
        // in the scope below.
        "effecttsgo/schema-sync": "off",
      },
    },
    {
      // Tests build malformed payloads on purpose and drive pages one step at a
      // time. A cast is the fixture; an await in a loop is the browser API.
      // `e2e-arms` and `e2e-harness` are the measurement harness beside the
      // suites: it casts the page's probes and steps through windows in order.
      files: [
        "**/*.test.ts",
        "**/*.test.tsx",
        "**/*.spec.ts",
        "packages/app/e2e/**",
        "packages/app/e2e-a11y/**",
        "packages/app/e2e-arms/**",
        "packages/app/e2e-harness/**",
      ],
      rules: {
        "typescript/no-unsafe-type-assertion": "off",
        "eslint/no-await-in-loop": "off",
        "unicorn/consistent-function-scoping": "off",
      },
    },
    {
      // The CLI prints its result: the destination, the address, the version and
      // the rendered body are the command's output, not diagnostics. The
      // session's own log goes through `log-sink.ts` and never through this.
      files: ["packages/app/src/main.ts", "packages/app/src/bench.ts"],
      rules: {
        "effecttsgo/global-console": "off",
        "effecttsgo/global-console-in-effect": "off",
      },
    },
    {
      // Tests read fixtures, hash them and find the tool they run. A test's
      // `node:fs`, `JSON.parse` and `process.env` are the fixture, not a
      // boundary the app owns.
      files: ["**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts"],
      rules: {
        "effecttsgo/global-date": "off",
        "effecttsgo/global-date-in-effect": "off",
        "effecttsgo/global-fetch-in-effect": "off",
        "effecttsgo/global-json": "off",
        "effecttsgo/new-promise": "off",
        "effecttsgo/node-builtin-import": "off",
        "effecttsgo/process-env": "off",
      },
    },
    {
      // JSON where it is the format on the line, not a value crossing a
      // boundary: a script literal the export embeds, a message's text, and the
      // Lua and JSON source the editor generator emits. A Schema codec here
      // would re-encode the same string and throw where this substitutes `nil`.
      files: [
        "packages/core/src/export/readiness.ts",
        "packages/core/src/export/shell-scripts.ts",
        "packages/core/src/config/validate.ts",
        "packages/core/src/config/declaration.ts",
        "packages/core/src/export/options.ts",
        "packages/app/src/appearance-seed.ts",
        "packages/app/src/client/boot-snippet.ts",
        "packages/editor/src/render-config.ts",
        "packages/editor/src/render-codecs.ts",
      ],
      rules: { "effecttsgo/global-json": "off" },
    },
    {
      // The measurement harness and the browser suites drive a page from
      // outside it: Playwright's `new Promise`, its timers, `node:fs` for a
      // fixture and `console` for progress. `bench.ts` and `bench/**` write a
      // record, and `mapper-golden.ts` reads one. No Effect runtime is on any of
      // these paths, so the native set has no API to point at.
      files: [
        "packages/app/e2e-arms/**",
        "packages/app/e2e-harness/**",
        "packages/app/e2e-a11y/**",
        "packages/app/src/bench.ts",
        "packages/app/src/bench/**",
        "packages/app/src/client/mapper-golden.ts",
      ],
      rules: { ...effectNativeOff },
    },
    {
      // The page's promise edge: a promise for a DOM event (an import, a
      // MutationObserver, a paint). The promise stops here by design, and a DOM
      // callback cannot yield from a service.
      files: [
        "packages/app/src/client/diagram/loader.ts",
        "packages/app/src/client/diagram-watch.ts",
        "packages/app/src/client/infrastructure.ts",
      ],
      rules: { "effecttsgo/new-promise": "off" },
    },
    {
      // A Playwright config reads `CI` before any test exists. It is a tool's
      // own file, not app code, and there is no layer to read it from.
      files: ["packages/app/playwright*.config.ts"],
      rules: { "effecttsgo/process-env": "off" },
    },
    {
      // The encode side of a typed message cannot fail: the value is already the
      // schema's type. `Schema.encodeEffect` would make `encodeFrame` and the
      // bench's byte measurement effectful — both are pure by design — for an
      // error no caller can reach, and 44 test sites name these functions. The
      // decode side returns a `Result`, which is where a failure can come from.
      files: ["packages/core/src/protocol.ts", "packages/core/src/editor-protocol.ts"],
      rules: { "effecttsgo/schema-sync": "off" },
    },
    {
      // A `page.evaluate` body is serialised and run inside the page, where the
      // page's globals are all there is: no `effect` module, no `Arr`, no `Str`.
      // The specs also hold Node-side steps, so the scope is the file rather
      // than the callback.
      files: ["packages/app/e2e/**"],
      rules: {
        "effecttsgo/prefer-effect-array": "off",
        "effecttsgo/prefer-effect-number": "off",
        "effecttsgo/prefer-effect-record": "off",
        "effecttsgo/prefer-effect-string": "off",
      },
    },
    {
      // Scripts read subprocess output, poll processes in order and print their
      // progress: they run outside any Effect runtime, so the native set has no
      // API to point them at. `packages/editor/tests/**` sits beside them.
      files: [
        "scripts/**",
        "packages/app/scripts/**",
        "packages/editor/tests/**",
        "packages/editor/src/check-*.ts",
      ],
      rules: {
        ...effectNativeOff,
        "typescript/no-unsafe-type-assertion": "off",
        "eslint/no-await-in-loop": "off",
        "effecttsgo/strict-boolean-expressions": "off",
      },
    },
  ],
});
