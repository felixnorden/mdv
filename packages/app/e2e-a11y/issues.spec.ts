/**
 * Slice 7's browser evidence: a profiled document with three identity tokens and
 * no credential grows the Issues action, whose accessible name carries the count.
 * The keyboard opens the card, Escape closes it, and focus returns to the action.
 * A patch that clears the last reason removes the action and the open card, and
 * focus falls to the reading surface.
 *
 * `DISCORD_TOKEN: ""` is pinned on the spawned child, so every token is
 * `credentials_missing` and the count is exact whatever the developer's
 * environment holds. No request leaves the machine.
 */
import { expect, test } from "@playwright/test";
import { writeFileSync } from "node:fs";

import { copyFixture, startPreview } from "../e2e-harness/preview-server.ts";

test("the issues action counts, opens from the keyboard, and clears with the last reason", async ({
  page,
}) => {
  const fixture = copyFixture("fixtures/mentions-issues.md");
  const server = await startPreview(fixture.file, { env: { DISCORD_TOKEN: "" } });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const action = page.getByRole("button", { name: "Issues, 3", exact: true });
    await expect(action).toHaveAttribute("aria-controls", "preview-issues");
    await expect(action).toHaveAttribute("aria-expanded", "false");

    await action.focus();
    await page.keyboard.press("Enter");
    await expect(action).toHaveAttribute("aria-expanded", "true");

    const card = page.locator("#preview-issues");
    await expect(card).toHaveAttribute("data-state", "open");
    await expect(card).toContainText("DISCORD_TOKEN is not set (3)");
    await expect(card).not.toContainText("role=");

    await page.keyboard.press("Escape");
    await expect(card).toHaveAttribute("data-state", "closed");
    await expect(action).toBeFocused();

    // The token itself is not a tab stop; its explanation is decorative.
    const token = page.locator("[data-mdv-mention-reason]").first();
    await expect(token).not.toHaveAttribute("tabindex");
    const tooltip = page.locator(".mdv-tooltip").first();
    await expect(tooltip).toHaveAttribute("aria-hidden", "true");

    await token.hover();
    await expect(tooltip).toHaveAttribute("data-shown", "true");
    await expect(tooltip).toContainText("Not expanded: DISCORD_TOKEN is not set.");

    // The pointer may travel onto the tooltip and it stays open.
    await tooltip.hover();
    await expect(tooltip).toHaveAttribute("data-shown", "true");

    // Escape dismisses; the same hover stays quiet until the pointer leaves.
    await page.keyboard.press("Escape");
    await expect(tooltip).not.toHaveAttribute("data-shown", "true");
    await token.hover();
    await expect(tooltip).not.toHaveAttribute("data-shown", "true");

    // A patch that clears the last reason removes the action and the open card,
    // and focus falls to the reading surface because the trigger is gone.
    await action.click();
    await expect(card).toHaveAttribute("data-state", "open");
    writeFileSync(fixture.file, "# Clean\n\nNothing to explain here.\n");

    await expect(page.locator("[data-issues-toggle]")).toHaveCount(0);
    await expect(card).toHaveAttribute("data-state", "closed");
    await expect(page.locator(".preview-body")).toBeFocused();
  } finally {
    await server.stop();
    fixture.stop();
  }
});
