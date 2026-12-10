import { defineConfig } from "@playwright/test";

// Each spec spawns its own server on an OS-assigned port, so files run wide.
// The one spec with a CPU budget keeps a worker to itself: a contended tick is
// a different measurement, not a faster one.
export default defineConfig({
  testDir: "e2e",
  workers: process.env.PW_WORKERS ?? 4,
  fullyParallel: true,
  timeout: 180_000,
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  reporter: [["list"]],
});
