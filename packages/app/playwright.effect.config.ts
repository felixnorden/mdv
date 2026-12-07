import { defineConfig } from "@playwright/test";

// The ported arm's own runner, copied from the a11y config so the two suites
// read the same way: one worker, because the preview binds one port and two
// pages must not contend. It adds no behaviour; `check:effect` grows here.
export default defineConfig({
  testDir: "e2e-effect",
  workers: 1,
  fullyParallel: false,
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
