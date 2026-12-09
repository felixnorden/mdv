// @effect-diagnostics asyncFunction:off
/**
 * Slice 12's browser evidence: a reader's press of the export primary on an
 * editor-bound page produces one self-contained HTML file beside the source,
 * names it in the banner and the polite live region, and closes the sheet.
 *
 * PDF is not driven here. It needs a print engine, and the export bench and the
 * job's own tests already cover the print path.
 */
import { expect, test } from "@playwright/test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startEditorPage, startPreview } from "../e2e/preview-server.ts";
import { openPanel } from "./panel.ts";

const sourceText = "# Export\n\nOne paragraph with a [link](https://example.com/).\n";

/** A temp directory with the document the spec exports from. */
const sourceDir = (): { readonly dir: string; readonly stop: () => void } => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-export-sheet-"));
  writeFileSync(join(dir, "notes.md"), sourceText);
  return { dir, stop: () => rmSync(dir, { recursive: true, force: true }) };
};

const exportButton = (page: Parameters<typeof openPanel>[0]) =>
  page.getByRole("button", { name: "Export", exact: true });

test("a page bound to an editor session writes an HTML file beside the source and names it", async ({
  page,
}) => {
  const source = sourceDir();
  const server = await startEditorPage({
    document: { path: join(source.dir, "notes.md"), text: sourceText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    await exportButton(page).click();
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "open");
    await expect(page.locator(".mdv-export__destination")).toHaveText("notes.pdf");

    // The destination line follows the chosen format before the request goes out.
    await page.getByRole("button", { name: "HTML", exact: true }).click();
    await expect(page.locator(".mdv-export__destination")).toHaveText("notes.html");
    await page.getByRole("button", { name: "Done", exact: true }).click();

    await expect(page.locator(".mdv-banner--success")).toContainText("notes.html");
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "closed");
    await expect(page.locator(".preview-status")).toContainText("Exported to notes.html");

    const written = join(source.dir, "notes.html");
    expect(existsSync(written)).toBe(true);
    expect(readFileSync(written, "utf8").slice(0, 15).toLowerCase()).toBe("<!doctype html>");
  } finally {
    await server.stop();
    source.stop();
  }
});

test("the sheet is modal at every width and returns focus to Export", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const source = sourceDir();
  const server = await startEditorPage({
    document: { path: join(source.dir, "notes.md"), text: sourceText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    // The inspector floats at this width, so the sheet has a panel to close.
    await openPanel(page);
    await page.evaluate(() => window.scrollTo(0, 400));
    const before = await page.evaluate(() => window.scrollY);

    await exportButton(page).click();
    await expect(page.locator("header.mdv-toolbar")).toHaveAttribute("inert", "");
    await expect(page.locator("main#preview-main")).toHaveAttribute("inert", "");
    await expect(page.locator(".preview-shell")).toHaveAttribute("data-inspector", "closed");
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");

    await page.keyboard.press("Escape");
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "closed");
    await expect(page.locator("header.mdv-toolbar")).not.toHaveAttribute("inert", "");
    expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
    expect(await page.evaluate(() => document.activeElement?.textContent ?? "")).toBe("Export");
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  } finally {
    await server.stop();
    source.stop();
  }
});

test("Close and the scrim close an idle sheet and write no file", async ({ page }) => {
  const source = sourceDir();
  const server = await startEditorPage({
    document: { path: join(source.dir, "notes.md"), text: sourceText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    // The sheet's own Close yields to the idle transition, not to a cancel.
    await exportButton(page).click();
    await page.locator("#preview-export [data-sheet-close]").click();
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "closed");
    expect(await page.evaluate(() => document.activeElement?.textContent ?? "")).toBe("Export");

    // The scrim is the same dismissal, focus included.
    await exportButton(page).click();
    await page.locator("button.mdv-scrim").click();
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "closed");
    expect(await page.evaluate(() => document.activeElement?.textContent ?? "")).toBe("Export");

    // A dismissal from an idle sheet writes nothing and leaves the status quiet.
    expect(existsSync(join(source.dir, "notes.pdf"))).toBe(false);
    expect(existsSync(join(source.dir, "notes.html"))).toBe(false);
    expect(await page.locator(".preview-status").textContent()).toBe("");
  } finally {
    await server.stop();
    source.stop();
  }
});

test("a page with no editor session renders no export affordance", async ({ page }) => {
  const source = sourceDir();
  const server = await startPreview(join(source.dir, "notes.md"));

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    await expect(exportButton(page)).toHaveCount(0);
  } finally {
    await server.stop();
    source.stop();
  }
});

test("a page bound to an unnamed buffer renders no export affordance", async ({ page }) => {
  const source = sourceDir();
  const server = await startEditorPage({ document: { path: "", text: sourceText } });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    await expect(exportButton(page)).toHaveCount(0);
  } finally {
    await server.stop();
    source.stop();
  }
});

test("Escape cancels a running export and writes no file", async ({ page }) => {
  const source = sourceDir();
  // Long enough that the build outlives the Escape: the job races the build
  // against the cancel, so the file is never written.
  const large = Array.from(
    { length: 2_000 },
    (_, index) => `## Section ${String(index)}\n\nParagraph ${String(index)} with **bold** text.\n`,
  ).join("\n");
  const server = await startEditorPage({
    document: { path: join(source.dir, "notes.md"), text: `# Large\n\n${large}` },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    await exportButton(page).click();
    await page.getByRole("button", { name: "HTML", exact: true }).click();
    await page.getByRole("button", { name: "Done", exact: true }).click();

    // The running body and its determinate bar are the visible part of a
    // request: the idle body's own count is zero, so this is the frame that
    // says a job started, not a result that already landed.
    await expect(page.locator(".mdv-export__body--running")).toBeVisible();
    await expect(page.locator("#preview-export [role='progressbar']")).toBeVisible();
    await expect(page.locator(".mdv-export__stage")).not.toBeEmpty();

    await page.keyboard.press("Escape");

    // The sheet leaves its running body only when a result frame lands, and a
    // cancelled result is the one that keeps it open with no banner of either
    // tone. The page wire is not on the harness's stdout, so the frame is read
    // through what the reducer did with it.
    await expect(page.locator(".mdv-export__body--running")).toHaveCount(0);
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "open");
    await expect(page.locator(".mdv-export__body--idle")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Done", exact: true })).toBeEnabled();
    await expect(page.locator(".mdv-banner--success")).toHaveCount(0);
    await expect(page.locator(".mdv-banner--error")).toHaveCount(0);
    expect(await page.locator(".preview-status").textContent()).toBe("");
    expect(existsSync(join(source.dir, "notes.html"))).toBe(false);
  } finally {
    await server.stop();
    source.stop();
  }
});
