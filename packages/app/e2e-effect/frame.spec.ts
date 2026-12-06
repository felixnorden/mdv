// @effect-diagnostics asyncFunction:off
/**
 * Slice 10's browser evidence: the ported page paints the frame and nothing
 * inside its reading surface. The ported arm is opened through its own config
 * (`playwright.effect.config.ts`), outside `bun run check`.
 */
import { expect, test } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";

test("the ported page paints the frame with its selected region empty", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(new URL("effect/index.html?arm=effect", server.url).href);
    await page.waitForSelector(".preview-shell");

    // The frame's identities, both of them: the shell the styles key on and the
    // reading surface the skip link lands in.
    await expect(page.locator(".preview-shell")).toBeVisible();
    await expect(page.locator("main#preview-main")).toHaveCount(1);
    await expect(page.locator(".preview-document")).toHaveCount(1);
    await expect(page.locator("#preview-document")).toHaveCount(1);

    // The gate was open, so the fail-closed notice stayed hidden.
    await expect(page.locator("#effect-notice")).toHaveCount(1);
    await expect(page.locator("#effect-notice")).toBeHidden();

    // The selected region is absent, not empty-looking: no block is painted at
    // all in this slice.
    expect(await page.locator("[data-block-id]").count()).toBe(0);
  } finally {
    await server.stop();
    copy.stop();
  }
});
