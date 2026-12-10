// @effect-diagnostics asyncFunction:off
/**
 * PT-6's end-to-end evidence: a killed server, the reconnecting banner, a
 * respawn on the same address, and the same content at the same cursor with a
 * value seeded on the page still present, which proves no reload happened.
 */
import { expect, test } from "@playwright/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startEditorPage } from "../e2e-harness/preview-server.ts";

const paragraphs = (marker = ""): string =>
  `${["# Reconnect", ...Array.from({ length: 60 }, (_, index) => `Reconnect paragraph ${index + 1}. ${marker}`.trim())].join("\n\n")}\n`;

test("PT-6: a server restarted on the same address recovers the page without a reload", async ({
  page,
}) => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-reconnect-"));
  const path = join(dir, "reconnect.md");
  const text = paragraphs();
  writeFileSync(path, text);

  const server = await startEditorPage({
    configuration: [{ key: "scroll.smooth", value: false, source: "setup:scroll.smooth" }],
    document: { path, text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    server.write({ _tag: "cursor", editorProtocolVersion: 1, line: 41, fraction: 0.5 });
    await expect
      .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 10_000 })
      .toBeGreaterThan(0);
    await page.evaluate(() => {
      document.documentElement.dataset.mdvProbe = "kept";
    });
    const before = await page.evaluate(() => ({
      text: document.querySelector(".preview-body")?.textContent ?? "",
      y: window.scrollY,
      url: location.href,
    }));
    expect(before.y).toBeGreaterThan(0);

    const restarting = server.restart();
    await expect(page.locator('[role="alert"]')).toContainText(/reconnecting/i);
    const newUrl = await restarting;

    expect(newUrl).toBe(server.url);
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              !/reconnecting/i.test(document.querySelector('[role="alert"]')?.textContent ?? ""),
          ),
        { timeout: 30_000 },
      )
      .toBe(true);
    await expect
      .poll(() => page.evaluate(() => document.querySelector(".preview-body")?.textContent ?? ""), {
        timeout: 30_000,
      })
      .toBe(before.text);

    const after = await page.evaluate(() => ({
      y: window.scrollY,
      url: location.href,
      probe: document.documentElement.dataset.mdvProbe,
    }));
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
    expect(after.probe).toBe("kept");
    expect(after.url).toBe(before.url);

    server.write({
      _tag: "document",
      editorProtocolVersion: 1,
      path,
      text: paragraphs("After the restart."),
    });
    await expect(page.locator(".preview-body")).toContainText("After the restart.");
  } finally {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
