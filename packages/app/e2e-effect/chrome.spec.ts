// @effect-diagnostics asyncFunction:off
/**
 * The toolbar's controls on the ported page: the four triggers' accessible
 * names, the two disclosures, and the two toggles that change the page.
 *
 * The issues trigger is absent here because this fixture expands every mention,
 * so the page has no reason to show it; `chrome.test.ts` compares that state
 * against React's own markup. The panels themselves land with their slices.
 *
 * Outside `bun run check`, like the frame spec: it needs a built artifact.
 */
import { expect, test } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";

const portedUrl = (base: string): string => new URL("effect/index.html?arm=effect", base).href;

test("the toolbar carries today's controls, and the toggles act on the page", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(portedUrl(server.url));
    await page.waitForSelector(".preview-title", { state: "attached" });

    const actions = page.locator(".mdv-toolbar__actions");
    await expect(actions.locator("[aria-pressed]")).toHaveCount(2);
    await expect(actions.getByRole("button", { name: "Dark mode" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(actions.getByRole("button", { name: "Line numbers" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    // The settings trigger is a disclosure: it names the panel it opens.
    const settings = actions.getByRole("button", { name: "Settings" });
    await expect(settings).toHaveAttribute("aria-controls", "preview-panel");
    await expect(settings).toHaveAttribute("aria-expanded", "false");
    // This fixture names every mention, so the issues trigger is absent.
    await expect(actions.getByRole("button", { name: /^Issues/u })).toHaveCount(0);

    // The scheme toggle states which appearance is on, and the title names the
    // one it switches to; both exchange in place.
    const mode = actions.getByRole("button", { name: "Dark mode" });
    await expect(mode).toHaveAttribute("title", "Use dark appearance");
    await mode.click();
    await expect(mode).toHaveAttribute("aria-pressed", "true");
    await expect(mode).toHaveAttribute("title", "Use light appearance");
    await expect(mode.locator("[data-mode-icon]")).toHaveAttribute("data-mode-icon", "moon");

    // Line numbers move the sheet's own attribute on the reading surface.
    const numbers = actions.getByRole("button", { name: "Line numbers" });
    await expect(page.locator("#preview-document")).not.toHaveAttribute("data-line-numbers");
    await numbers.click();
    await expect(numbers).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#preview-document")).toHaveAttribute("data-line-numbers", "on");
    await numbers.click();
    await expect(page.locator("#preview-document")).not.toHaveAttribute("data-line-numbers");

    // The settings trigger opens and closes the shell's one panel slot.
    await settings.click();
    await expect(settings).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".preview-shell")).toHaveAttribute("data-inspector", "open");
    await settings.click();
    await expect(settings).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".preview-shell")).toHaveAttribute("data-inspector", "closed");
  } finally {
    await server.stop();
    copy.stop();
  }
});
