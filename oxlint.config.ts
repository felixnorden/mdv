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
      files: ["packages/app/e2e-a11y/**"],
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
        // A test asserts what a sync codec returns, or that it throws; the
        // production code keeps the rule, and its four warnings stay visible.
        "effecttsgo/schema-sync": "off",
      },
    },
    {
      // Tests build malformed payloads on purpose and drive pages one step at a
      // time. A cast is the fixture; an await in a loop is the browser API.
      files: [
        "**/*.test.ts",
        "**/*.test.tsx",
        "**/*.spec.ts",
        "packages/app/e2e/**",
        "packages/app/e2e-a11y/**",
      ],
      rules: {
        "typescript/no-unsafe-type-assertion": "off",
        "eslint/no-await-in-loop": "off",
        "unicorn/consistent-function-scoping": "off",
      },
    },
    {
      // Scripts read subprocess output and poll processes in order.
      files: ["scripts/**", "packages/app/scripts/**", "packages/editor/tests/**"],
      rules: {
        "typescript/no-unsafe-type-assertion": "off",
        "eslint/no-await-in-loop": "off",
        "effecttsgo/strict-boolean-expressions": "off",
      },
    },
  ],
});
