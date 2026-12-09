// @effect-diagnostics asyncFunction:off
/**
 * The design-system page on the ported arm: `?specimen` mounts it with no arm
 * flag, the type scale is the page's own, the three lists open, move, choose and
 * close where their triggers are, and a rail row lands its section.
 *
 * The a11y suite's row measures the column and the scale; this file is the
 * review surface's own evidence, because a page whose rail and lists are still
 * pictures is not the page it replaces.
 */
import { expect, test } from "@playwright/test";

import { startPreview } from "../e2e/preview-server.ts";

const specimenUrl = (base: string): string => new URL("effect/index.html?specimen", base).href;

test("the specimen mounts on its own address and names itself in the tab", async ({ page }) => {
  const server = await startPreview("fixtures/kitchen-sink.md");

  try {
    await page.goto(specimenUrl(server.url));
    await page.waitForSelector(".specimen");

    // The review surface is not the experiment: no `arm=effect`, no notice.
    await expect(page.locator("#effect-notice")).toBeHidden();
    await expect(page).toHaveTitle("mdv design system");
    await expect(page.locator(".specimen__type-row")).toHaveCount(11);
    await expect(page.getByRole("heading", { name: "Configuration · specification" })).toHaveCount(
      1,
    );
    // Four switches: two in Fields, two in Configuration.
    await expect(page.locator('[role="switch"]')).toHaveCount(4);
    // The toolbar and the buttons row each carry the mode toggle, as today's
    // page does: the icon is a button, not a picture.
    await expect(page.getByRole("button", { name: "Dark mode" })).toHaveCount(2);
    // The inspector card paints its own Appearance group and Page theme list.
    await expect(page.locator("#specimen-chrome-theme-trigger")).toBeVisible();
  } finally {
    await server.stop();
  }
});

test("a list opens at its trigger, moves, closes on Escape, and keeps its place", async ({
  page,
}) => {
  const server = await startPreview("fixtures/kitchen-sink.md");

  try {
    await page.goto(specimenUrl(server.url));
    await page.waitForSelector(".specimen");

    const trigger = page.locator("#specimen-code-theme-trigger");
    const list = page.locator("#specimen-code-theme");

    await expect(list).toBeHidden();
    await trigger.click();
    await expect(list).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    // Placed from the trigger's own rect, so it sits under the trigger.
    const boxes = await page.evaluate(() => {
      const read = (selector: string) => {
        const node = document.querySelector(selector);
        return node === null ? null : node.getBoundingClientRect().toJSON();
      };
      return { trigger: read("#specimen-code-theme-trigger"), list: read("#specimen-code-theme") };
    });
    expect(boxes.list?.top ?? 0).toBeGreaterThan(boxes.trigger?.top ?? 0);

    await page.keyboard.press("ArrowDown");
    await expect(page.locator("#specimen-code-theme [data-active='true']")).toHaveCount(1);

    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
  } finally {
    await server.stop();
  }
});

test("a choice lands in the list's own value and gives the trigger its focus", async ({ page }) => {
  const server = await startPreview("fixtures/kitchen-sink.md");

  try {
    await page.goto(specimenUrl(server.url));
    await page.waitForSelector(".specimen");

    // The card's list carries the same menu name as the specification's; the
    // choice must land in the card's own value and close back onto its trigger.
    const trigger = page.locator("#specimen-chrome-theme-trigger");
    const list = page.locator("#specimen-chrome-theme");

    // Keyboard first: the sheet frames float over the page, so a pointer press
    // on a mid-page trigger can land under one. Enter opens the same list.
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(list).toBeVisible();
    // The list opens on its selected row, so one ArrowDown names the second
    // theme, and Enter chooses it.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await expect(list).toBeHidden();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger.locator(".mdv-dropdown__value")).toHaveText("Catppuccin Latte");
    await expect(trigger).toBeFocused();
    // The specification's list kept its own value: the two slots are separate.
    await expect(page.locator("#specimen-config-theme-trigger .mdv-dropdown__value")).toHaveText(
      "System",
    );
  } finally {
    await server.stop();
  }
});

test("a rail row lands its section", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  const server = await startPreview("fixtures/kitchen-sink.md");

  try {
    await page.goto(specimenUrl(server.url));
    await page.waitForSelector(".mdv-toc .mdv-toc__link");

    const before = await page.evaluate(() => window.scrollY);
    await page.locator(".mdv-toc .mdv-toc__link", { hasText: "Document" }).click();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);

    // The scroll is the page's own, so it settles: the section the row names
    // ends up under the toolbar's clearance rather than anywhere below it.
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const node = document.querySelector("#specimen-document");
            return node === null ? 9999 : Math.round(node.getBoundingClientRect().top);
          }),
        { timeout: 5000 },
      )
      .toBeLessThan(120);
  } finally {
    await server.stop();
  }
});
