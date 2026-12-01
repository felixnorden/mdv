// @effect-diagnostics asyncFunction:off
import { expect, type Page } from "@playwright/test";

/** The toolbar's disclosure, which opens and closes the settings inspector. */
export const PANEL_TOGGLE = "Settings";

/**
 * The inspector starts closed. A test that reads or drives one of its controls
 * opens it first; the panel keeps one id in both shapes.
 */
export const openPanel = async (page: Page): Promise<void> => {
  const toggle = page.getByRole("button", { name: PANEL_TOGGLE, exact: true });
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "open");
};

/** Choose a code theme from the inspector's dropdown and wait for the state. */
export const chooseCodeTheme = async (
  page: Page,
  slot: "light" | "dark",
  id: string,
): Promise<void> => {
  // The card floats, so it closes when a toolbar control takes focus; a caller
  // that changed the mode first needs it back before it can reach the trigger.
  await openPanel(page);
  const trigger = page.locator(`[data-theme-select="${slot}"]`);
  await trigger.click();
  await page.locator(`[role="option"][data-option-value="${id}"]`).click();
  await expect(trigger).toHaveAttribute("data-value", id);
};
