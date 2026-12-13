import { defineConfig } from "oxlint";
import { effectNativeOff, ignorePatterns, recommended } from "@ftrdotdev/effect-conventions/oxlint";

// The shared conventions own the rule set: the @effect/tsgo presets, the ten
// local rules and their severities. `ignorePatterns` belongs here because
// Oxlint does not merge it through `extends`, and a walk into `node_modules`
// would register this plugin twice.
//
// Repository-specific paths go in `overrides` below. A path with no Effect
// runtime has no `Effect.log`, no layer and no `Config` to migrate to, so the
// native set has nothing to point at. Every other deviation is a finding to
// fix, not an entry to add here.
const noRuntime = {
  ...effectNativeOff,
  // The style rule reads a truthiness test as an Effect bug. A script tests
  // subprocess output, which has no schema behind it.
  "effecttsgo/strict-boolean-expressions": "off",
} as const;

export default defineConfig({
  ignorePatterns,
  extends: [recommended],
  overrides: [
    {
      // Build, probe and check scripts run outside any Effect runtime: they
      // read subprocess output, walk the tree with `node:fs` and print their
      // progress to the terminal. `packages/editor/tests/**` sits beside them,
      // and the Playwright configs read `CI` before any test exists.
      files: [
        "scripts/**",
        "packages/app/scripts/**",
        "packages/app/playwright*.config.ts",
        "packages/editor/src/check-*.ts",
        "packages/editor/tests/**",
      ],
      rules: noRuntime,
    },
    {
      // The browser suites and the measurement harness drive a page from
      // outside it, through Playwright. A `page.evaluate` body is serialised
      // into the page, where the page's globals are all there is.
      files: [
        "packages/app/e2e/**",
        "packages/app/e2e-a11y/**",
        "packages/app/e2e-arms/**",
        "packages/app/e2e-harness/**",
      ],
      rules: noRuntime,
    },
    {
      // The bench writes and replays a committed record. `mapper-golden.ts`
      // reads one. Both are plain Bun programs, not an Effect app.
      files: [
        "packages/app/src/bench.ts",
        "packages/app/src/bench/**",
        "packages/app/src/client/mapper-golden.ts",
      ],
      rules: noRuntime,
    },
  ],
});
