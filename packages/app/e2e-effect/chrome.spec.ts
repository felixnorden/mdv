// @effect-diagnostics asyncFunction:off
/**
 * The toolbar's controls on the ported page: the four triggers' accessible
 * names, the two disclosures, and the two toggles that change the page.
 *
 * The Appearance group's two dropdowns are read on both arms in the same run:
 * the same labels, the same measured placement, the same page theme and code
 * sheet after the same keys, and the same focus destination on Escape.
 *
 * The issues trigger is absent here because this fixture expands every mention,
 * so the page has no reason to show it; `chrome.test.ts` compares that state
 * against React's own markup. The panels themselves land with their slices.
 *
 * Outside `bun run check`, like the frame spec: it needs a built artifact.
 */
import { expect, test, type Page } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";
import { PAGE_THEME_LIGHT_KEY } from "../src/client/page-theme.ts";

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

/** One page's trigger and its list, by the same selectors on both arms. */
type Dropdown = {
  readonly trigger: ReturnType<Page["locator"]>;
  readonly list: ReturnType<Page["locator"]>;
};

const dropdownOf = (page: Page, selector: string): Dropdown => ({
  trigger: page.locator(selector),
  list: page.locator(`${selector} ~ [role="listbox"]`),
});

test("the Appearance group's two lists match today's page", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  const today = await page.context().newPage();

  try {
    await page.goto(portedUrl(server.url));
    await page.waitForSelector(".preview-title", { state: "attached" });
    await today.goto(new URL("index.html", server.url).href);
    await today.waitForSelector(".preview-title", { state: "attached" });

    const openPanel = async (target: Page): Promise<void> => {
      await target.getByRole("button", { name: "Settings", exact: true }).click();
      await expect(target.locator("#preview-panel")).toBeVisible();
    };

    // Both lists exist, with today's names and today's hooks, on both arms.
    for (const target of [page, today]) {
      await openPanel(target);
      const panel = target.locator("#preview-panel");
      await expect(panel.getByRole("button", { name: "Page theme", exact: true })).toHaveCount(1);
      await expect(panel.getByRole("button", { name: "Code theme", exact: true })).toHaveCount(1);
      await expect(panel.locator(".mdv-dropdown")).toHaveCount(2);
      await expect(target.locator('[data-page-theme-select="light"]')).toHaveCount(1);
      await expect(target.locator('[data-theme-select="light"]')).toHaveCount(1);
    }

    // Open a list from its trigger on both arms: it is placed at the trigger's
    // own rect, and the two pages place it at the same numbers.
    const place = async (
      target: Page,
      selector: string,
    ): Promise<{ top: number; left: number; width: number }> => {
      const { trigger, list } = dropdownOf(target, selector);
      await trigger.focus();
      await target.keyboard.press("ArrowDown");
      await expect(list).toBeVisible();
      await expect(list).toBeFocused();
      const raw = (await target.evaluate((chosen) => {
        const node = document.querySelector(chosen);
        const popup = node?.parentElement?.querySelector('[role="listbox"]');
        const rect = node?.getBoundingClientRect();
        return {
          style: popup?.getAttribute("style") ?? "",
          bottom: rect?.bottom ?? 0,
          left: rect?.left ?? 0,
          width: rect?.width ?? 0,
        };
      }, selector)) as { style: string; bottom: number; left: number; width: number };
      const read = (name: string): number => {
        const match = new RegExp(`(?:^|;)\\s*${name}:\\s*(-?[\\d.]+)px`, "u").exec(raw.style);
        return Number(match?.[1]);
      };
      const placement = { top: read("top"), left: read("left"), width: read("width") };
      expect(placement.top).toBeCloseTo(raw.bottom + 4, 0);
      expect(placement.left).toBeCloseTo(raw.left, 0);
      expect(placement.width).toBeCloseTo(raw.width, 0);
      return placement;
    };

    const portedPlace = await place(page, '[data-page-theme-select="light"]');
    const todayPlace = await place(today, '[data-page-theme-select="light"]');
    expect(Math.round(portedPlace.top)).toBe(Math.round(todayPlace.top));
    expect(Math.round(portedPlace.left)).toBe(Math.round(todayPlace.left));
    expect(Math.round(portedPlace.width)).toBe(Math.round(todayPlace.width));

    // The next row is a page theme, and the press paints the root and stores
    // the pick; the same keys on the two arms leave the same two values.
    const chooseNext = async (target: Page, selector: string): Promise<void> => {
      await target.keyboard.press("ArrowDown");
      await target.keyboard.press("Enter");
      await expect(dropdownOf(target, selector).trigger).toBeFocused();
    };
    await chooseNext(page, '[data-page-theme-select="light"]');
    await chooseNext(today, '[data-page-theme-select="light"]');
    const portedTheme = await page.locator("html").getAttribute("data-theme");
    const todayTheme = await today.locator("html").getAttribute("data-theme");
    expect(portedTheme).toBe(todayTheme);
    expect(portedTheme).not.toBe("mdv-light");
    const portedPick = await page.evaluate(
      (key) => window.sessionStorage.getItem(key),
      PAGE_THEME_LIGHT_KEY,
    );
    const todayPick = await today.evaluate(
      (key) => window.sessionStorage.getItem(key),
      PAGE_THEME_LIGHT_KEY,
    );
    expect(portedPick).toBe(todayPick);
    expect(portedPick).toBe(portedTheme);

    // A code theme press moves the head's light sheet, on both arms alike.
    const lightHref = (target: Page): Promise<string | null> =>
      target.locator('link[data-slot="light"]').getAttribute("href");
    const portedBefore = await lightHref(page);
    const todayBefore = await lightHref(today);
    expect(portedBefore).toBe(todayBefore);
    for (const target of [page, today]) {
      const { trigger, list } = dropdownOf(target, '[data-theme-select="light"]');
      await trigger.focus();
      await target.keyboard.press("ArrowDown");
      await expect(list).toBeVisible();
      await target.keyboard.press("ArrowDown");
      await target.keyboard.press("Enter");
      await expect(trigger).toBeFocused();
    }
    const portedAfter = await lightHref(page);
    const todayAfter = await lightHref(today);
    expect(portedAfter).toBe(todayAfter);
    expect(portedAfter).not.toBe(portedBefore);

    // Escape closes the list and returns focus to its trigger, both arms.
    for (const target of [page, today]) {
      const { trigger, list } = dropdownOf(target, '[data-page-theme-select="light"]');
      await trigger.click();
      await expect(list).toBeVisible();
      await target.keyboard.press("Escape");
      await expect(list).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  } finally {
    await today.close();
    await server.stop();
    copy.stop();
  }
});
