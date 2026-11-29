import { defineConfig } from "vitest/config";

// Tests run in plain Node. This package has no I/O and no framework, so the
// config stays plugin-free and the only environment a test sees is the fixed
// record a layer builds from.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // `vitest doctor` measured threads at -36% on this suite. Isolation stays
    // on: the files share no module state, but the pool keeps the guarantee.
    pool: "threads",
    // Vitest 5 types coverage as a test option, not a top-level Vite option.
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "json-summary"],
      include: ["src/**/*.ts"],
      exclude: [
        "src/**/*.test.ts",
        "src/**/__snapshots__/**",
        // The renderer's test edge: the Node platform and the WebCrypto crypto services.
        "src/render/test-layer.ts",
      ],
    },
  },
});
