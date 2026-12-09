// @effect-diagnostics asyncFunction:off
/**
 * The export sheet on both arms in one run: the trigger's relation, the open
 * dialog's markup, the format pair and the destination, and the three ways out
 * (Escape, the scrim, Cancel) landing on the trigger. The ported arm's Done is
 * its own case: it sends one request, the server writes the file, and the
 * result closes the sheet and names it — the same outcome today's page has.
 *
 * The page is editor-bound, so its session reports `canExport`: the trigger
 * exists only while a destination can be derived, on both arms.
 *
 * Outside `bun run check`, like the other browser specs: it needs a built
 * artifact and a running preview server.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startEditorPage } from "../e2e/preview-server.ts";

const SOURCE = "# Export\n\nOne paragraph.\n";

const portedUrl = (base: string): string => new URL("effect/index.html?arm=effect", base).href;

/** One page's answers about the trigger, the sheet and the page behind it. */
type SheetFacts = {
  readonly trigger: {
    readonly class: string | null;
    readonly hasPopup: string | null;
    readonly controls: string | null;
    readonly expanded: string | null;
    readonly text: string;
  };
  readonly shell: {
    readonly dataExport: string | null;
    readonly headerInert: boolean;
    readonly mainInert: boolean;
  };
  readonly sheet: {
    readonly state: string | null;
    readonly hidden: boolean;
    readonly role: string | null;
    readonly modal: string | null;
    /** True when `aria-labelledby` names the heading that reads "Export". */
    readonly namedByTitle: boolean;
    readonly title: string;
    readonly closeLabel: string | null;
    readonly closeClass: string | null;
    readonly legend: string;
    readonly segments: readonly {
      readonly label: string | null;
      readonly pressed: string | null;
    }[];
    readonly destination: string;
    readonly actions: readonly (string | null)[];
    readonly scrim: { readonly label: string | null; readonly tabindex: string | null } | null;
    /** The idle body's bar and live-region count: none, until a request runs. */
    readonly bars: number;
  };
  readonly focus: string | null;
};

const sheetOf = (target: Page): Promise<SheetFacts> =>
  target.evaluate(() => {
    const sheet = document.querySelector("#preview-export");
    const trigger = document.querySelector("[data-export-toggle]");
    const labelled = sheet?.getAttribute("aria-labelledby") ?? "";
    const heading = labelled === "" ? null : document.getElementById(labelled);
    const scrim = document.querySelector(".mdv-scrim");
    const segmentOf = (button: Element) => ({
      label: button.getAttribute("aria-label"),
      pressed: button.getAttribute("aria-pressed"),
    });
    return {
      trigger: {
        class: trigger?.getAttribute("class") ?? null,
        hasPopup: trigger?.getAttribute("aria-haspopup") ?? null,
        controls: trigger?.getAttribute("aria-controls") ?? null,
        expanded: trigger?.getAttribute("aria-expanded") ?? null,
        text: trigger?.textContent ?? "",
      },
      shell: {
        dataExport: document.querySelector(".preview-shell")?.getAttribute("data-export") ?? null,
        headerInert: document.querySelector(".mdv-toolbar")?.hasAttribute("inert") ?? false,
        mainInert: document.querySelector("#preview-main")?.hasAttribute("inert") ?? false,
      },
      sheet: {
        state: sheet?.getAttribute("data-state") ?? null,
        hidden: sheet?.hasAttribute("hidden") ?? false,
        role: sheet?.getAttribute("role") ?? null,
        modal: sheet?.getAttribute("aria-modal") ?? null,
        namedByTitle: heading?.textContent === "Export",
        title: heading?.textContent ?? "",
        closeLabel: sheet?.querySelector("[data-sheet-close]")?.getAttribute("aria-label") ?? null,
        closeClass: sheet?.querySelector("[data-sheet-close]")?.getAttribute("class") ?? null,
        legend: sheet?.querySelector("legend")?.textContent ?? "",
        segments: [...(sheet?.querySelectorAll(".mdv-segment") ?? [])].map(segmentOf),
        destination: sheet?.querySelector(".mdv-export__destination")?.textContent ?? "",
        actions: [...(sheet?.querySelectorAll(".mdv-export__actions button") ?? [])].map((button) =>
          button.textContent?.trim(),
        ),
        scrim:
          scrim === null
            ? null
            : {
                label: scrim.getAttribute("aria-label"),
                tabindex: scrim.getAttribute("tabindex"),
              },
        bars: sheet?.querySelectorAll('[role="progressbar"], [aria-live]').length ?? 0,
      },
      focus: document.activeElement?.getAttribute("aria-label") ?? null,
    };
  });

/** How a page names the element focus sits on, when it has no aria-label. */
const focusText = (target: Page): Promise<string> =>
  target.evaluate(() => {
    const active = document.activeElement;
    return active?.getAttribute("aria-label") ?? active?.textContent?.trim() ?? "body";
  });

/** The root's inline overflow: how a page that cannot scroll says so. */
const overflowOf = (target: Page): Promise<string> =>
  target.evaluate(() => document.documentElement.style.overflow);

const exportButton = (target: Page) => target.getByRole("button", { name: "Export", exact: true });

test("the sheet's trigger, open markup and three ways out match today's page", async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-export-parity-"));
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
      await expect(exportButton(target)).toBeVisible();
    }

    // The trigger before the press: today's one primary, and the relation it
    // declares to the sheet it opens. Focus is its own fact, read on each page:
    // at rest it sits on the body, where neither arm has moved it.
    const portedIdle = await sheetOf(page);
    const reactIdle = await sheetOf(today);
    expect(portedIdle.shell.dataExport).toBeNull();
    expect(portedIdle.trigger).toEqual(reactIdle.trigger);
    expect(portedIdle.shell).toEqual(reactIdle.shell);
    expect(portedIdle.sheet).toEqual(reactIdle.sheet);
    expect(portedIdle.focus).toBeNull();
    expect(reactIdle.focus).toBeNull();

    // The press opens the dialog and moves focus into it, on both arms.
    for (const target of [page, today]) await exportButton(target).click();
    for (const target of [page, today]) {
      await expect(target.locator("#preview-export")).toHaveAttribute("data-state", "open");
      await expect(target.locator("#preview-export")).not.toHaveAttribute("hidden");
    }

    const portedOpen = await sheetOf(page);
    const reactOpen = await sheetOf(today);
    // The trigger states that its sheet is open, the shell says a sheet owns
    // the page, and the page behind it leaves the tab order.
    expect(portedOpen.trigger.expanded).toBe("true");
    expect(portedOpen.trigger.expanded).toBe(reactOpen.trigger.expanded);
    expect(portedOpen.shell).toEqual(reactOpen.shell);
    expect(portedOpen.shell.dataExport).toBe("open");
    expect(portedOpen.shell.headerInert).toBe(true);
    expect(portedOpen.shell.mainInert).toBe(true);
    // The dialog itself, word for word: title, close control, format pair,
    // destination line and the two actions.
    expect(portedOpen.sheet).toEqual(reactOpen.sheet);
    expect(portedOpen.sheet.role).toBe("dialog");
    expect(portedOpen.sheet.modal).toBe("true");
    expect(portedOpen.sheet.namedByTitle).toBe(true);
    expect(portedOpen.sheet.legend).toBe("Format");
    expect(portedOpen.sheet.segments.map((segment) => segment.pressed)).toEqual(["true", "false"]);
    expect(portedOpen.sheet.destination).toBe("notes.pdf");
    expect(portedOpen.sheet.actions).toEqual(["Cancel", "Done"]);
    expect(portedOpen.sheet.scrim?.label).toBe("Close Export");
    expect(portedOpen.sheet.scrim?.tabindex).toBe("-1");
    // The page behind a modal sheet does not scroll, on either arm: today's
    // `main.tsx` effect, and the port's own installation of it.
    expect(await overflowOf(page)).toBe("hidden");
    expect(await overflowOf(page)).toBe(await overflowOf(today));
    // Focus moved to the head's close control on both pages.
    expect(await focusText(page)).toBe("Close");
    expect(await focusText(today)).toBe("Close");

    // The format pair moves the destination before any request: same two values
    // on both arms.
    for (const target of [page, today]) {
      await target.getByRole("button", { name: "HTML", exact: true }).click();
      await expect(target.locator(".mdv-export__destination")).toHaveText("notes.html");
    }
    const portedHtml = await sheetOf(page);
    expect(portedHtml.sheet.segments.map((segment) => segment.pressed)).toEqual(["false", "true"]);
    expect(portedHtml.sheet.segments).toEqual((await sheetOf(today)).sheet.segments);

    // Escape closes and gives the trigger its focus back.
    for (const target of [page, today]) await target.keyboard.press("Escape");
    for (const target of [page, today]) {
      await expect(target.locator("#preview-export")).toHaveAttribute("data-state", "closed");
      await expect(target.locator("#preview-export")).toHaveAttribute("hidden", "");
      await expect(exportButton(target)).toBeFocused();
    }
    const portedClosed = await sheetOf(page);
    expect(portedClosed.shell).toEqual((await sheetOf(today)).shell);
    expect(portedClosed.shell.dataExport).toBeNull();
    expect(portedClosed.sheet.scrim).toBeNull();
    // The close gives the page its scroll back, on both arms.
    expect(await overflowOf(page)).toBe("");
    expect(await overflowOf(page)).toBe(await overflowOf(today));
    // The pick survives the close and the next open takes the session's
    // preference back, as today's page does.
    expect(portedClosed.sheet.destination).toBe("notes.html");
  } finally {
    await today.close();
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the scrim, Cancel and the close control dismiss the sheet on both pages", async ({
  page,
}) => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-export-dismiss-"));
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
      await expect(exportButton(target)).toBeVisible();
    }

    // Three presses, three closes, and the same focus at the end of each on
    // both arms: focus returns to the trigger every time.
    const presses = [
      async (target: Page) => target.locator(".mdv-scrim").click({ position: { x: 5, y: 5 } }),
      async (target: Page) => target.getByRole("button", { name: "Cancel", exact: true }).click(),
      async (target: Page) => target.locator("[data-sheet-close]").click(),
    ];

    for (const press of presses) {
      for (const target of [page, today]) {
        await exportButton(target).click();
        await expect(target.locator("#preview-export")).toHaveAttribute("data-state", "open");
        await press(target);
        await expect(target.locator("#preview-export")).toHaveAttribute("data-state", "closed");
        await expect(exportButton(target)).toBeFocused();
      }
    }
  } finally {
    await today.close();
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the tab order wraps at both edges on both pages", async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-export-tab-"));
  writeFileSync(join(dir, "notes.md"), SOURCE);
  const server = await startEditorPage({ document: { path: join(dir, "notes.md"), text: SOURCE } });
  const today = await page.context().newPage();

  try {
    await page.goto(portedUrl(server.url));
    await page.waitForSelector("[data-block-id]");
    await expect(exportButton(page)).toBeVisible();
    await today.goto(new URL("index.html", server.url).href);
    await today.waitForSelector("[data-block-id]");
    await expect(exportButton(today)).toBeVisible();

    for (const target of [page, today]) {
      await exportButton(target).click();
      await expect(target.locator("#preview-export")).toHaveAttribute("data-state", "open");
      // Done is the last stop; Tab returns to the first, the close control.
      await target.getByRole("button", { name: "Done", exact: true }).focus();
      await target.keyboard.press("Tab");
      expect(await focusText(target), "Tab wraps to the first stop").toBe("Close");
      // Shift+Tab from the first stop returns to the last.
      await target.keyboard.press("Shift+Tab");
      expect(await focusText(target), "Shift+Tab wraps to the last stop").toBe("Done");
    }
  } finally {
    await today.close();
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the ported sheet writes the file beside the source and names it", async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-export-written-"));
  writeFileSync(join(dir, "notes.md"), SOURCE);
  const server = await startEditorPage({ document: { path: join(dir, "notes.md"), text: SOURCE } });
  // A download would land in the browser's own directory, not beside the
  // source, so the directory listing alone proves no download happened.
  const downloads: string[] = [];
  page.on("download", (download) => downloads.push(download.suggestedFilename()));

  try {
    await page.goto(portedUrl(server.url));
    await page.waitForSelector("[data-block-id]");
    await expect(exportButton(page)).toBeVisible();

    await exportButton(page).click();
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "open");
    // The idle body is the whole body until a request runs.
    expect((await sheetOf(page)).sheet.bars).toBe(0);
    await expect(page.locator(".mdv-export__body--running")).toHaveCount(0);

    await page.getByRole("button", { name: "HTML", exact: true }).click();
    await page.getByRole("button", { name: "Done", exact: true }).click();

    // The written result closes the sheet, names the file in the banner and
    // announces the same sentence in the polite region.
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "closed");
    await expect(page.locator(".mdv-banner--success")).toContainText("notes.html");
    await expect(page.locator(".preview-status")).toContainText("Exported to notes.html");
    await expect(exportButton(page)).toBeFocused();
    expect(readdirSync(dir)).toContain("notes.html");
    expect(downloads).toEqual([]);
  } finally {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
