import { defineConfig } from "@playwright/test";

// The ported arm's own runner. Each spec spawns its own server on an OS-assigned
// port, so files run wide; no spec here asserts a latency budget.
export default defineConfig({
  testDir: "e2e-effect",
  workers: process.env.PW_WORKERS ?? 4,
  fullyParallel: true,
  timeout: 180_000,
  // The copy chips are a browser assertion, so the clipboard is granted the way
  // the a11y config grants it: read and write, per context.
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        permissions: ["clipboard-read", "clipboard-write"],
      },
    },
  ],
  reporter: [["list"]],
});
