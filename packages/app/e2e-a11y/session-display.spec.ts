// @effect-diagnostics asyncFunction:off
/**
 * Slice 7's browser evidence: the session member drives title, header, layout,
 * theme mode and the two configured sheets.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startEditorPage } from "../e2e-harness/preview-server.ts";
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
  // A 1600px viewport leaves room for the wide frame and the floating card.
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
          // The column is what a reader sees; the frame is only its ceiling.
          width: body === null ? 0 : body.getBoundingClientRect().width,
          frame: shell === null ? 0 : shell.getBoundingClientRect().width,
          fontSize: body === null ? "" : getComputedStyle(body).fontSize,
        };
      });

    const normal = await sample();
    expect(normal.width).toBeGreaterThan(0);

    const width = page.getByRole("group", { name: "Reading width" });
    const scale = page.getByRole("group", { name: "Font scale" });
    const axes = () =>
      page.evaluate(() => ({
        width: document.documentElement.getAttribute("data-width"),
        scale: document.documentElement.getAttribute("data-scale"),
        pressed: [...document.querySelectorAll("[data-preset-axis='width'] button")].map((button) =>
          button.getAttribute("aria-pressed"),
        ),
      }));

    await width.getByRole("button", { name: "Wide", exact: true }).click();
    await expect.poll(async () => (await sample()).width).toBeGreaterThan(normal.width);
    const wide = await sample();
    console.log(
      `reading width: column ${Math.round(normal.width)} -> ${Math.round(wide.width)} px in a ${Math.round(wide.frame)} px frame`,
    );
    expect(await axes()).toEqual({
      width: "wide",
      scale: "normal",
      pressed: ["false", "false", "true"],
    });

    // The second axis must not undo the first: each control reads the committed
    // view, so a width pick survives the font pick and the next width pick lands.
    await scale.getByRole("button", { name: "Large", exact: true }).click();
    await expect.poll(async () => (await sample()).fontSize).not.toBe(wide.fontSize);
    expect((await axes()).width).toBe("wide");

    const large = await sample();
    await width.getByRole("button", { name: "Narrow", exact: true }).click();
    await expect.poll(async () => (await sample()).width).toBeLessThan(large.width);
    const narrow = await sample();
    // Three steps must be three columns, not one column inside three frames.
    expect(narrow.width).toBeLessThan(normal.width);
    expect(new Set([narrow.width, normal.width, wide.width]).size).toBe(3);
    expect(await axes()).toEqual({
      width: "narrow",
      scale: "large",
      pressed: ["true", "false", "false"],
    });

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

/** Open the inspector and choose one page theme from the active slot's list. */
const choosePageTheme = async (page: Page, mode: "light" | "dark", name: string): Promise<void> => {
  await openPanel(page);
  const trigger = page.locator(`[data-page-theme-select="${mode}"]`);
  await trigger.click();
  await page.locator(`[role="option"][data-option-value="${name}"]`).click();
  await expect(trigger).toHaveAttribute("data-value", name);
};

test("a configured page theme applies, and a pick sticks under it", async ({ page }) => {
  const server = await startEditorPage({
    configuration: [
      value("theme.mode", "dark"),
      value("theme.page_dark", "catppuccin-mocha"),
      value("theme.page_light", "mdv-light"),
    ],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-inspector-toggle]");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "catppuccin-mocha");

    // A pick made under the configured default is stamped with it and sticks.
    await choosePageTheme(page, "dark", "dracula");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");
    await page.reload();
    await page.waitForSelector("[data-inspector-toggle]");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");

    // Changing the configured default retires the pick without erasing it.
    await page.evaluate(() => {
      document.documentElement.dataset.survived = "yes";
    });
    server.write({
      _tag: "configuration",
      editorProtocolVersion: 1,
      values: [
        value("theme.mode", "dark"),
        value("theme.page_dark", "mdv-dark"),
        value("theme.page_light", "mdv-light"),
      ],
    });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mdv-dark");
    expect(await page.evaluate(() => document.documentElement.dataset.survived)).toBe("yes");

    // Setting the configured default back makes the same pick live again.
    server.write({
      _tag: "configuration",
      editorProtocolVersion: 1,
      values: [
        value("theme.mode", "dark"),
        value("theme.page_dark", "catppuccin-mocha"),
        value("theme.page_light", "mdv-light"),
      ],
    });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");
  } finally {
    await server.stop();
  }
});

test("a changed page theme repaints the open page in place", async ({ page }) => {
  const server = await startEditorPage({
    configuration: [
      value("theme.mode", "dark"),
      value("theme.page_dark", "mdv-dark"),
      value("theme.page_light", "mdv-light"),
    ],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-inspector-toggle]");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "mdv-dark");

    await page.evaluate(() => {
      document.documentElement.dataset.survived = "yes";
    });
    server.write({
      _tag: "configuration",
      editorProtocolVersion: 1,
      values: [
        value("theme.mode", "dark"),
        value("theme.page_dark", "catppuccin-mocha"),
        value("theme.page_light", "mdv-light"),
      ],
    });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "catppuccin-mocha");
    expect(await page.evaluate(() => document.documentElement.dataset.survived)).toBe("yes");
  } finally {
    await server.stop();
  }
});

type ThemeWrite = { readonly name: string; readonly value: string | null; readonly time: number };

/**
 * Record every root theme write and the first contentful paint. The boot read
 * knows no configured default, so a stored pick must paint unchanged; the first
 * session update is the only write allowed to differ from it.
 */
const recordFirstPaint = async (
  page: Page,
  values: Readonly<Record<string, string>>,
): Promise<void> => {
  await page.addInitScript((entries) => {
    for (const [key, storedValue] of entries) window.sessionStorage.setItem(key, storedValue);
    const writes: ThemeWrite[] = [];
    (window as unknown as { __themeWrites: ThemeWrite[] }).__themeWrites = writes;
    new MutationObserver((records) => {
      for (const record of records) {
        const name = record.attributeName ?? "";
        if (name !== "data-theme" && name !== "data-color-mode") continue;
        writes.push({
          name,
          value: document.documentElement.getAttribute(name),
          time: performance.now(),
        });
      }
    }).observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-theme", "data-color-mode"],
    });
  }, Object.entries(values));
};

const firstPaint = (
  page: Page,
): Promise<{ readonly writes: readonly ThemeWrite[]; readonly fcp: number | null }> =>
  page.evaluate(() => {
    const writes = (window as unknown as { __themeWrites: ThemeWrite[] }).__themeWrites;
    const paint = performance
      .getEntriesByType("paint")
      .find((entry) => entry.name === "first-contentful-paint");
    return { writes, fcp: paint?.startTime ?? null };
  });

/**
 * The server writes the configured appearance into the page it serves, so the
 * first frame is the reader's theme. Before the seed existed, this page painted
 * the shipped pair and repainted ~50 ms after the first contentful paint.
 */
test("a configured page theme paints the first frame", async ({ page }) => {
  await recordFirstPaint(page, {});

  const server = await startEditorPage({
    configuration: [value("theme.mode", "dark"), value("theme.page_dark", "catppuccin-mocha")],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-inspector-toggle]");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "catppuccin-mocha");

    const measurement = await firstPaint(page);
    const themeWrites = measurement.writes.filter((write) => write.name === "data-theme");

    expect(measurement.fcp).not.toBeNull();
    // Write count is not the point: no write may name a theme other than the
    // configured one, and the first lands no later than the first paint.
    expect([...new Set(themeWrites.map((write) => write.value))]).toEqual(["catppuccin-mocha"]);
    expect(themeWrites[0]?.time ?? Infinity).toBeLessThanOrEqual(measurement.fcp ?? 0);
    console.log(
      `first paint: fcp ${(measurement.fcp ?? 0).toFixed(1)} ms, writes ${themeWrites.length}`,
    );
  } finally {
    await server.stop();
  }
});

/**
 * A pick made under a configured default carries that default as its stamp. The
 * page has no default before the session arrives, so the boot read must not use
 * the stamp to reject the pick: the stored theme is the only theme ever painted.
 */
test("a stamped pick paints before the session and never flashes the shipped default", async ({
  page,
}) => {
  await recordFirstPaint(page, {
    "preview-page-theme-light": "mdv-light",
    "preview-page-theme-dark": "dracula",
    "preview-page-theme-dark-stamp": "catppuccin-mocha",
    "preview-color-mode": "dark",
  });

  const server = await startEditorPage({
    configuration: [value("theme.mode", "dark"), value("theme.page_dark", "catppuccin-mocha")],
    document: { path: join(tmpdir(), "notes.md"), text: documentText },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-inspector-toggle]");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dracula");

    const measurement = await firstPaint(page);
    const painted = new Set(
      measurement.writes.filter((write) => write.name === "data-theme").map((write) => write.value),
    );

    expect(measurement.fcp).not.toBeNull();
    expect([...painted]).toEqual(["dracula"]);
  } finally {
    await server.stop();
  }
});
