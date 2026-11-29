import { defineConfig } from "vitest/config";

// The app's CLI and render-command tests run in plain Node, like core's.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    // `vitest doctor` measured threads at -63% on this suite. Isolation stays
    // on: the server and watch files hold real resources per file.
    pool: "threads",
    // Vitest 5 types coverage as a test option, not a top-level Vite option.
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "json-summary"],
      include: ["src/**/*.ts", "src/**/*.tsx"],
      exclude: [
        "src/**/*.test.ts",
        "src/**/*.test.tsx",
        "src/**/__snapshots__/**",
        // The test provider: the Node platform and the WebCrypto crypto services.
        "src/test-platform.ts",
        // Edges exercised by the Playwright, bench, and editor evidence suites.
        "src/main.ts",
        "src/bench.ts",
        "src/browser.ts",
        "src/dev-config.ts",
        "src/editor-stdio.ts",
        "src/client/main.tsx",
      ],
    },
  },
});
