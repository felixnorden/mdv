// @effect-diagnostics asyncFunction:off
/**
 * Slice 10's frame evidence, carried forward: the ported page paints the shell,
 * the landmark and the reading surface, and slice 13's block list paints the
 * replayed document inside it. The ported arm is opened through its own config
 * (`playwright.effect.config.ts`), outside `bun run check`.
 */
import { expect, test } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";

test("the ported page paints the frame and the replayed document", async ({ page }) => {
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

    // The replayed document paints: each block is a wrapper inside the reading
    // surface, and the wrapper holds the tree, not an empty box.
    await page.waitForSelector("#preview-document [data-block-id]", { state: "attached" });
    const blocks = page.locator("#preview-document [data-block-id]");
    expect(await blocks.count()).toBeGreaterThan(0);
    expect(await blocks.first().locator("*").count()).toBeGreaterThan(0);
  } finally {
    await server.stop();
    copy.stop();
  }
});
