import { defineConfig } from "@playwright/test";

/**
 * Two projects, one suite. Every spec spawns its own server on an OS-assigned
 * port, so the bulk runs wide. `editor-latency` asserts a CPU budget, and a
 * contended tick is a different measurement rather than a faster one, so that
 * file keeps a worker to itself; `scroll-sync` reads frame steps, which a
 * contended timer also moves.
 */
export default defineConfig({
  testDir: "e2e-a11y",
  workers: process.env.PW_WORKERS ?? 4,
  fullyParallel: true,
  timeout: 180_000,
  projects: [
    {
      name: "chromium",
      testIgnore: ["**/editor-latency.spec.ts", "**/scroll-sync.spec.ts"],
      use: { browserName: "chromium" },
    },
    {
      name: "timing",
      workers: 1,
      testMatch: ["**/editor-latency.spec.ts", "**/scroll-sync.spec.ts"],
      use: { browserName: "chromium" },
    },
  ],
  reporter: [["list"]],
});
