// @effect-diagnostics asyncFunction:off
/**
 * Slice 14's browser evidence: an edit to the source file arrives as a patch,
 * the reading surface gains the changed block, and the `preview:patch` anchor
 * exists for the measurement. The ported arm is opened through its own config
 * (`playwright.effect.config.ts`), outside `bun run check`.
 */
import { appendFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";

const idsOf = (page: import("@playwright/test").Page): Promise<readonly string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll("#preview-document [data-block-id]")].map(
      (node) => node.getAttribute("data-block-id") ?? "",
    ),
  );

test("a one-paragraph edit repaints the document and marks the patch", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(new URL("effect/index.html?arm=effect", server.url).href);
    await page.waitForSelector("#preview-document [data-block-id]", { state: "attached" });

    const before = await idsOf(page);
    expect(before.length).toBeGreaterThan(0);

    // The one edit: a new paragraph at the end of the document.
    appendFileSync(copy.file, "\n\nA patched paragraph.\n");

    await expect
      .poll(async () => (await idsOf(page)).length, { timeout: 15_000 })
      .toBe(before.length + 1);

    const after = await idsOf(page);
    // The document grew by one block and kept every earlier block in place.
    expect(after.slice(0, before.length)).toEqual(before);

    // The anchor the rule reads exists, one mark per decoded frame.
    const marks = await page.evaluate(() => performance.getEntriesByName("preview:patch").length);
    expect(marks).toBeGreaterThan(0);

    // The patched block paints its text, so the frame is not stale.
    await expect(page.locator("#preview-document")).toContainText("A patched paragraph.");
  } finally {
    await server.stop();
    copy.stop();
  }
});
