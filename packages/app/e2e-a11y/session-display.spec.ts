// @effect-diagnostics asyncFunction:off
/**
 * Slice 7's browser evidence: the session member drives title, header, layout,
 * theme mode and the two configured sheets.
 */
import { expect, test } from "@playwright/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startEditorPage } from "../e2e/preview-server.ts";
import { openPanel } from "./panel.ts";

const value = (key: string, entry: unknown, source = `setup:${key}`) => ({
  key,
  value: entry,
  source,
});

const documentText = "# Session\n\n```js\nconst answer = 42;\n```\n";

const cssFile = (name: string, css: string): { dir: string; path: string } => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-session-"));
  const path = join(dir, name);
  writeFileSync(path, css);
  return { dir, path };
};

test("a template and hidden header render as configured", async ({ page }) => {
  const server = await startEditorPage({
    configuration: [
      value("preview.page_title", "「${name}」"),
      value("preview.show_filename", false),
    ],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".preview-title");

    await expect(page.locator(".preview-title")).toHaveText("「notes.md」");
    await expect(page.locator(".preview-file-name")).toHaveCount(0);
  } finally {
    await server.stop();
  }
});

test("width and font size change the computed layout", async ({ page }) => {
  const server = await startEditorPage({
    configuration: [value("preview.width", "640px"), value("preview.font_size", "22px")],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".preview-body");

    const metrics = await page.locator(".preview-body").evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        width: style.getPropertyValue("--preview-width").trim(),
        fontSize: style.getPropertyValue("--preview-font-size").trim(),
        computedFontSize: style.fontSize,
      };
    });

    expect(metrics.width).toBe("640px");
    expect(metrics.fontSize).toBe("22px");
    expect(metrics.computedFontSize).toBe("22px");
  } finally {
    await server.stop();
  }
});

test("the reading joins zoom a configured width and font size", async ({ page }) => {
  // A 1600px viewport leaves room for the docked inspector and the wide frame.
  await page.setViewportSize({ width: 1600, height: 900 });
  // A live session always sends a width and a font size, so the presets must
  // modulate those values instead of being shadowed by them.
  const server = await startEditorPage({
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".preview-body");
    await openPanel(page);

    const sample = () =>
      page.evaluate(() => {
        const body = document.querySelector(".preview-body");
        const shell = document.querySelector(".preview-document");
        return {
          width: shell === null ? 0 : shell.getBoundingClientRect().width,
          fontSize: body === null ? "" : getComputedStyle(body).fontSize,
        };
      });

    const normal = await sample();
    expect(normal.width).toBeGreaterThan(0);

    const width = page.getByRole("group", { name: "Reading width" });
    const scale = page.getByRole("group", { name: "Font scale" });

    await width.getByRole("button", { name: "Wide", exact: true }).click();
    await expect.poll(async () => (await sample()).width).toBeGreaterThan(normal.width);
    const wide = await sample();

    await scale.getByRole("button", { name: "Large", exact: true }).click();
    await expect.poll(async () => (await sample()).fontSize).not.toBe(wide.fontSize);

    console.log(
      `joins under a session: ${normal.width}px/${normal.fontSize} -> ${wide.width}px/${(await sample()).fontSize}`,
    );
  } finally {
    await server.stop();
  }
});

test("a configured theme applies and a manual toggle survives a reload", async ({ page }) => {
  const server = await startEditorPage({
    configuration: [value("theme.mode", "light")],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-inspector-toggle]");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mdv-light");

    await page.getByRole("button", { name: "Dark mode", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mdv-dark");

    await page.reload();
    await page.waitForSelector("[data-inspector-toggle]");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mdv-dark");
  } finally {
    await server.stop();
  }
});

test("a configured code sheet wins over the theme sheet in both modes", async ({ page }) => {
  const code = cssFile("code.css", ".preview-body pre code { outline-color: rgb(1, 2, 3); }\n");
  const server = await startEditorPage({
    configuration: [value("theme.code_css", code.path), value("theme.mode", "light")],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".preview-body pre code");

    const slots = await page
      .locator("link[rel=stylesheet]")
      .evaluateAll((links) => links.map((link) => link.getAttribute("data-slot")));
    expect(slots.indexOf("code")).toBeGreaterThan(slots.indexOf("light"));
    expect(slots.indexOf("code")).toBeGreaterThan(slots.indexOf("dark"));

    const color = await page
      .locator(".preview-body pre code")
      .evaluate((element) => getComputedStyle(element).outlineColor);
    expect(color).toBe("rgb(1, 2, 3)");

    await page.getByRole("button", { name: "Dark mode", exact: true }).click();
    const after = await page
      .locator(".preview-body pre code")
      .evaluate((element) => getComputedStyle(element).outlineColor);
    expect(after).toBe("rgb(1, 2, 3)");
  } finally {
    await server.stop();
    rmSync(code.dir, { recursive: true, force: true });
  }
});

test("editing the configured CSS and reloading applies the new rule", async ({ page }) => {
  const code = cssFile("code.css", ".preview-body pre code { outline-color: rgb(4, 5, 6); }\n");
  const server = await startEditorPage({
    configuration: [value("theme.code_css", code.path)],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".preview-body pre code");
    await expect(page.locator("link[data-slot=code]")).toHaveCount(1);
    const before = await page.locator("link[data-slot=code]").getAttribute("href");

    writeFileSync(code.path, ".preview-body pre code { outline-color: rgb(7, 8, 9); }\n");
    await page.reload();
    await page.waitForSelector(".preview-body pre code");
    await expect(page.locator("link[data-slot=code]")).not.toHaveAttribute("href", before ?? "");

    await expect
      .poll(() =>
        page
          .locator(".preview-body pre code")
          .evaluate((element) => getComputedStyle(element).outlineColor),
      )
      .toBe("rgb(7, 8, 9)");
  } finally {
    await server.stop();
    rmSync(code.dir, { recursive: true, force: true });
  }
});

test("the page keeps its built-in sheet when the configured address is null", async ({ page }) => {
  const server = await startEditorPage({
    configuration: [value("theme.markdown_css", "/definitely/missing.css")],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".preview-body");

    await expect(page.locator("link[data-slot=markdown]")).toHaveCount(0);
    await expect(page.locator("link[data-slot=light]")).toHaveCount(1);
  } finally {
    await server.stop();
  }
});
