// @effect-diagnostics asyncFunction:off
/**
 * The connection's two edges on both arms in one run: a dropped socket closes
 * the sheet, gives the page its scroll back and tells the reader it is
 * reconnecting; the first frame after the reconnect takes the notice down.
 *
 * This is the edge slice 17's region depends on: the sheet's open flag lives in
 * the Model, while today's page keeps it in the store, and the store resets it
 * on both edges. A page that kept the sheet open over a dead socket would be a
 * sheet the reader cannot dismiss into anything.
 *
 * Outside `bun run check`, like the other browser specs: it needs a built
 * artifact and a running editor server.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startEditorPage } from "../e2e/preview-server.ts";

const SOURCE = "# Export\n\nOne paragraph.\n";

const portedUrl = (base: string): string => new URL("effect/index.html?arm=effect", base).href;

type Arm = {
  readonly sheet: string | null;
  readonly alerts: readonly string[];
  readonly overflow: string;
  readonly scrollY: number;
};

const factsOf = (target: Page): Promise<Arm> =>
  target.evaluate(() => ({
    sheet: document.querySelector("#preview-export")?.getAttribute("data-state") ?? null,
    alerts: [...document.querySelectorAll('[role="alert"]')].map((node) => node.textContent ?? ""),
    overflow: document.documentElement.style.overflow,
    scrollY: window.scrollY,
  }));

const exportButton = (target: Page) => target.getByRole("button", { name: "Export", exact: true });

test("a dropped socket closes the sheet and names the reconnect on both pages", async ({
  page,
}) => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-reconnect-"));
  writeFileSync(join(dir, "notes.md"), SOURCE);
  const server = await startEditorPage({ document: { path: join(dir, "notes.md"), text: SOURCE } });
  const today = await page.context().newPage();

  try {
    for (const [target, url] of [
      [page, portedUrl(server.url)],
      [today, new URL("index.html", server.url).href],
    ] as const) {
      await target.goto(url);
      await target.waitForSelector("[data-block-id]");
      await exportButton(target).click();
      await expect(target.locator("#preview-export")).toHaveAttribute("data-state", "open");
    }

    // The socket drops. Both pages notice, and both say the same sentence.
    await server.stop();
    for (const target of [page, today]) {
      await expect(target.locator('[role="alert"]')).toHaveText("Reconnecting to the preview…");
    }

    const ported = await factsOf(page);
    const react = await factsOf(today);
    expect(ported.alerts).toEqual(react.alerts);
    // The sheet closes on the close, and the page behind it scrolls again.
    expect(ported.sheet).toBe("closed");
    expect(ported.sheet).toBe(react.sheet);
    expect(ported.overflow).toBe("");
    expect(ported.overflow).toBe(react.overflow);
    // The document stayed behind, so the reading position did not jump.
    expect(ported.scrollY).toBe(react.scrollY);

    // The first frame after the reconnect takes the notice down on both pages.
    await server.restart();
    for (const target of [page, today]) {
      await expect(target.locator('[role="alert"]')).toHaveCount(0);
    }
    const reconnected = await factsOf(page);
    expect(reconnected.alerts).toEqual([]);
    expect(reconnected.alerts).toEqual((await factsOf(today)).alerts);
    // The sheet stays closed: a reconnect is not a reopen.
    expect(reconnected.sheet).toBe("closed");
    expect(reconnected.sheet).toBe((await factsOf(today)).sheet);
  } finally {
    await today.close();
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
