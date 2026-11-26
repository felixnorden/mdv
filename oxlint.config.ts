import {
  recommended as effectRecommended,
  style as effectStyle,
} from "@effect/tsgo/oxlint-presets";
import { defineConfig } from "oxlint";

// One config for the whole monorepo. The root `lint` and `fmt` scripts run from
// this directory, so patterns are relative to the repo root.
export default defineConfig({
  // Effect's type-aware rules. `oxlint-tsgolint` supplies the type checker, and
  // `bun run patch:tsgo` puts the same diagnostics in `tsc`. The spread brings in
  // `options.typeAware: true`, which is what makes these rules run at all.
  ...effectRecommended,
  plugins: ["effecttsgo", "typescript", "unicorn", "oxc", "import", "node", "promise"],
  categories: {
    correctness: "error",
    suspicious: "warn",
    perf: "warn",
  },
  rules: {
    // The style preset's extra rules are warnings: idiomatic Effect shapes the
    // gate should surface without blocking on a mass rewrite. The recommended
    // preset is spread last, so a rule both presets name keeps its severity.
    ...effectStyle.rules,
    ...effectRecommended.rules,
    // Effect's discriminator and this repo's public test hooks start with an
    // underscore by design.
    "eslint/no-underscore-dangle": [
      "warn",
      { allow: ["_tag", "__mdvDraw", "__mdvBlock"], allowAfterThis: true },
    ],
    // This repo exports plain helpers. Making every exported function dual
    // would widen the API without a call site that pipes it.
    "effecttsgo/missing-pipeable-signature": "off",
  },
  overrides: [
    {
      files: ["packages/app/e2e-a11y/**"],
      rules: { "eslint/no-underscore-dangle": "off" },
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
