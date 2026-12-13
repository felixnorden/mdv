import { defineConfig } from "oxfmt";

// One config for the whole monorepo. The root scripts run `oxfmt` from this
// directory. Unset options keep the defaults: 2-space indent, double quotes,
// 80-column print width.
export default defineConfig({
  // Committed generator output and pinned snapshot HTML are not hand-formatted.
  ignorePatterns: [
    // Build output is never read by hand and never formatted.
    "**/dist/**",
    "fixtures/generated/**",
    "**/__snapshots__/*.html",
    "**/__snapshots__/*.json",
    "packages/app/src/client/public/theme-sheets/**",
  ],
});
