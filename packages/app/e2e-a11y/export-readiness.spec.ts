// @effect-diagnostics asyncFunction:off
/**
 * EX-5's browser evidence: the markup is `pending`, script moves it to `ready`
 * only after the deferred work settles, no request leaves the file's origin, and
 * with scripting off the text stays readable while the status stays `pending`.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const root = fileURLToPath(new URL("../../../", import.meta.url));

const exportFile = (): string => {
  const directory = mkdtempSync(join(tmpdir(), "mdv-readiness-"));
  const destination = join(directory, "print-surface.html");
  execFileSync(
    "bun",
    [
      join(root, "packages/app/src/main.ts"),
      "export",
      join(root, "fixtures/export/print-surface.md"),
      destination,
    ],
    { cwd: root, stdio: "pipe" },
  );
  return destination;
};

const statusOf = (page: import("@playwright/test").Page): Promise<string | null> =>
  page.getAttribute("html", "data-mdv-export-status");

test("the exported file reaches ready after its deferred image, with no foreign request", async ({
  page,
}) => {
  const url = `file://${exportFile()}`;
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url()));

  // The only deferral this fixture has is an image; hold its decode for 300 ms
  // so the pending window is deterministic rather than a race with the parser.
  await page.addInitScript(() => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
    const native = descriptor?.value as ((this: HTMLImageElement) => Promise<void>) | undefined;
    HTMLImageElement.prototype.decode = function (this: HTMLImageElement) {
      return new Promise<void>((resolve) => {
        setTimeout(() => {
          if (native === undefined) {
            resolve();
            return;
          }
          native.call(this).then(
            () => resolve(),
            () => resolve(),
          );
        }, 300);
      });
    };
  });

  await page.goto(url, { waitUntil: "commit" });
  await page.waitForSelector("[data-mdv-export-status]");
  expect(await statusOf(page)).toBe("pending");

  await page.waitForFunction(
    () => document.documentElement.getAttribute("data-mdv-export-status") === "ready",
    undefined,
    { timeout: 10_000 },
  );
  expect(await statusOf(page)).toBe("ready");
  expect(requested.length).toBeGreaterThan(0);
  expect(requested.every((address) => address.startsWith("file://"))).toBe(true);
});

test("with scripting off the status stays pending and the text stays readable", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`file://${exportFile()}`);

  expect(await statusOf(page)).toBe("pending");
  await expect(page.getByRole("heading", { name: "Print surface" })).toBeVisible();
  await expect(page.getByText("A closing paragraph.")).toBeVisible();
  await expect(page.locator("pre")).toContainText("const first = 1;");
  await context.close();
});
