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

    // The toggle paints the page, not just itself: the root carries the scheme
    // and the other slot's name, and the choice is remembered for the reload.
    // The toggle is already dark here. Flipping back paints the light slot and
    // remembers the choice; flipping again returns every attribute to where the
    // dark pass left it.
    const root = page.locator("html");
    const darkTheme = await root.getAttribute("data-theme");
    await expect(root).toHaveAttribute("data-color-mode", "dark");
    await mode.click();
    await expect(root).toHaveAttribute("data-color-mode", "light");
    const lightTheme = await root.getAttribute("data-theme");
    expect(lightTheme).not.toBe(darkTheme);
    expect(await page.evaluate(() => window.sessionStorage.getItem("preview-color-mode"))).toBe(
      "light",
    );
    await mode.click();
    await expect(root).toHaveAttribute("data-color-mode", "dark");
    expect(await root.getAttribute("data-theme")).toBe(darkTheme);

    // Line numbers move the sheet's own attribute on the reading surface.
    const numbers = actions.getByRole("button", { name: "Line numbers" });
    await expect(page.locator("#preview-document")).not.toHaveAttribute("data-line-numbers");
    await numbers.click();
    await expect(numbers).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#preview-document")).toHaveAttribute("data-line-numbers", "on");
    await numbers.click();
    await expect(page.locator("#preview-document")).not.toHaveAttribute("data-line-numbers");
    // The second press turned it back off, and the stored flag says so.
    expect(await page.evaluate(() => window.sessionStorage.getItem("preview-line-numbers"))).toBe(
      "off",
    );

    // Today's page writes the same attribute from the same preference, so the
    // spelling is compared, not described. The debt this closes was priced on
    // the attribute being absent; a positive parity reading replaces it.
    const today = await page.context().newPage();
    await today.goto(new URL("index.html", server.url).href);
    await today.waitForSelector(".preview-title", { state: "attached" });
    await today.getByRole("button", { name: "Line numbers" }).click();
    await today.waitForSelector("#preview-document[data-line-numbers]", { state: "attached" });
    const todayValue = await today.locator("#preview-document").getAttribute("data-line-numbers");
    await today.close();
    expect(todayValue).toBe("on");
    await numbers.click();
    await expect(page.locator("#preview-document")).toHaveAttribute(
      "data-line-numbers",
      todayValue ?? "",
    );

    // The settings trigger opens the panel: a dialog, named by its own heading,
    // with the close control a keyboard reader lands on first.
    const panel = page.locator("#preview-panel");
    await expect(panel).toBeHidden();
    await settings.click();
    await expect(settings).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".preview-shell")).toHaveAttribute("data-inspector", "open");
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute("data-state", "open");
    await expect(panel).toHaveAttribute("role", "dialog");
    const namedBy = await panel.getAttribute("aria-labelledby");
    expect(namedBy).toBeTruthy();
    await expect(page.locator(`#${namedBy ?? ""}`)).toHaveText("Settings");

    // The Reading group is two pressed axes of three segments each, and a press
    // moves the root's width and remembers it.
    const axes = panel.locator("[data-preset-axis]");
    await expect(axes).toHaveCount(2);
    await expect(panel.locator(".mdv-segment")).toHaveCount(6);
    await expect(panel.locator('.mdv-segment[aria-pressed="true"]')).toHaveCount(2);
    const width = panel.locator('[data-preset-axis="width"] [aria-label="Wide"]');
    await width.click();
    await expect(width).toHaveAttribute("aria-pressed", "true");
    await expect(root).toHaveAttribute("data-width", "wide");
    expect(await page.evaluate(() => window.sessionStorage.getItem("preview-width"))).toBe("wide");

    // The close control closes it, and the panel stays in the DOM, hidden.
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toBeHidden();
    await expect(settings).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".preview-shell")).toHaveAttribute("data-inspector", "closed");
  } finally {
    await server.stop();
    copy.stop();
  }
});
