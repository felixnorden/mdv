// @effect-diagnostics asyncFunction:off
/**
 * EX-2's live half and VF-3's export clause: the preview and the file carry the
 * same text, the same block order, the print theme's colours, and the same break
 * declarations on the same block kinds.
 */
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

import { copyFixture, startEditorPage, startPreview } from "../e2e-harness/preview-server.ts";
import { exportFixture } from "./export-helpers.ts";

const clientBuild = fileURLToPath(new URL("../dist/client", import.meta.url));

const shapeOf = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main");
    if (main === null) return { text: "", tags: [] as string[] };
    // The preview nests its reading surface in the document column; the export
    // writes the blocks straight into main. Compare the article either way.
    const root = main.querySelector("article") ?? main;
    const tags = [...root.children].map((node) => {
      const inner = node.hasAttribute("data-block-id") ? node.firstElementChild : node;
      return (inner ?? node).tagName.toLowerCase();
    });
    return {
      text: (main.textContent ?? "").replace(/\s+/gu, ""),
      tags,
    };
  });

test("the exported file and the preview agree on text and block order", async ({ page }) => {
  expect(existsSync(clientBuild), "run bun run build before check:a11y").toBe(true);
  const fixture = copyFixture("fixtures/export/print-surface.md");
  const exported = await exportFixture({ fixture: "fixtures/export/print-surface.md" });
  const preview = await startPreview(fixture.file);

  try {
    await page.goto(preview.url);
    await page.waitForFunction(
      () => (document.querySelector("main")?.textContent ?? "").length > 0,
    );
    const previewShape = await shapeOf(page);

    await page.goto(`file://${exported.file}`);
    const fileShape = await shapeOf(page);

    expect(fileShape.text).toBe(previewShape.text);
    expect(fileShape.tags).toEqual(previewShape.tags);
  } finally {
    await preview.stop();
    exported.stop();
    fixture.stop();
  }
});

test("the exported file uses the dark print theme the request names", async ({ page }) => {
  const exported = await exportFixture({
    fixture: "fixtures/export/print-surface.md",
    printTheme: "dark",
  });

  try {
    await page.emulateMedia({ media: "print" });
    await page.goto(`file://${exported.file}`);
    const palette = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.display = "none";
      document.body.append(probe);
      const resolveColor = (value: string): string => {
        probe.style.color = value;
        return getComputedStyle(probe).color;
      };
      const token = document.querySelector(".shiki span[style*='color']");
      const paragraph = document.querySelector("main p");
      const tokenVar =
        token === null ? "var(--mdv-token-keyword)" : (token as HTMLElement).style.color;
      return {
        mode: document.documentElement.getAttribute("data-color-mode"),
        background: getComputedStyle(document.body).backgroundColor,
        foreground: paragraph === null ? "" : getComputedStyle(paragraph).color,
        token: token === null ? "" : getComputedStyle(token).color,
        expectedBackground: resolveColor("var(--mdv-background)"),
        expectedForeground: resolveColor("var(--mdv-foreground)"),
        expectedToken: resolveColor(tokenVar),
      };
    });

    expect(palette.mode).toBe("dark");
    expect(palette.background).toBe(palette.expectedBackground);
    expect(palette.foreground).toBe(palette.expectedForeground);
    expect(palette.token).toBe(palette.expectedToken);
  } finally {
    exported.stop();
  }
});

/** Every painted token colour in reading order, for one document. */
const tokenColours = (page: import("@playwright/test").Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll(".shiki span")]
      .map((token) => getComputedStyle(token).color)
      .filter((colour) => colour !== ""),
  );

test("an exported document uses the code theme the page shows", async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-export-theme-"));
  const sourcePath = join(dir, "notes.md");
  const text = "# Fences\n\n```js\nconst answer = 42;\n```\n";
  writeFileSync(sourcePath, text);
  const server = await startEditorPage({
    configuration: [
      { key: "theme.mode", value: "light", source: "setup:theme.mode" },
      {
        key: "theme.code_light",
        value: "light-plus",
        source: "setup:theme.code_light",
      },
    ],
    document: { path: sourcePath, text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".shiki");
    await expect
      .poll(() => page.locator('link[data-slot="light"]').getAttribute("href"))
      .toBe("/theme-sheets/light-plus.css");
    const previewTokens = await tokenColours(page);

    // The page's own sheet drives the export: it supplies both resolved slots.
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("button", { name: "HTML", exact: true }).click();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.locator(".mdv-banner--success")).toContainText("notes.html");

    await page.emulateMedia({ media: "print" });
    await page.goto(`file://${join(dir, "notes.html")}`);
    const exportedTokens = await tokenColours(page);

    expect(exportedTokens.length).toBeGreaterThan(0);
    expect(exportedTokens).toEqual(previewTokens);
  } finally {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the exported file keeps the reading surface's prose rules", async ({ page }) => {
  const exported = await exportFixture({ fixture: "fixtures/export/print-surface.md" });

  try {
    await page.emulateMedia({ media: "print" });
    await page.goto(`file://${exported.file}`);
    const surface = await page.evaluate(() => {
      const styleOf = (selector: string) => {
        const node = document.querySelector(selector);
        return node === null ? null : getComputedStyle(node);
      };
      const sizeOf = (selector: string): number =>
        Number.parseFloat(styleOf(selector)?.fontSize ?? "0");
      return {
        mainClass: document.querySelector("main")?.getAttribute("class") ?? "",
        blocks: document.querySelectorAll("main > [data-block-id]").length,
        bodySize: sizeOf("main p"),
        headingSize: sizeOf("main h2"),
        headingWeight: styleOf("main h2")?.fontWeight ?? "",
        cellBorder: styleOf("main td")?.borderTopWidth ?? "0px",
        fenceBorder: styleOf("main pre")?.borderTopWidth ?? "0px",
        fenceWhiteSpace: styleOf("main pre")?.whiteSpace ?? "",
        tableOverflow: styleOf("main > [data-block-id]:has(> table)")?.overflowX ?? "",
        firstHeaderPadding: styleOf("main th:first-child")?.paddingInlineEnd ?? "",
        lastHeaderPadding: styleOf("main th:last-child")?.paddingInlineEnd ?? "",
      };
    });

    // The stylesheet scopes every prose rule to the reading surface's class and
    // its block wrappers.
    expect(surface.mainClass).toContain("preview-body");
    expect(surface.blocks).toBeGreaterThan(1);
    // h2 is 1.75em of the 1rem body, semibold: 28px at weight 600.
    expect(surface.headingSize / surface.bodySize).toBeCloseTo(1.75, 2);
    expect(surface.headingWeight).toBe("600");
    expect(surface.cellBorder).not.toBe("0px");
    expect(surface.fenceBorder).not.toBe("0px");
    // On paper a fence wraps; it never clips a line or prints a scrollbar.
    expect(surface.fenceWhiteSpace).toBe("pre-wrap");
    // The screen's table scroll box is undone, so the columns print.
    expect(surface.tableOverflow).toBe("visible");
    // The header cell no longer reserves room for a copy chip that is absent:
    // it carries the same padding as the cell beside it.
    expect(Number.parseFloat(surface.lastHeaderPadding)).toBeCloseTo(
      Number.parseFloat(surface.firstHeaderPadding),
      1,
    );
  } finally {
    exported.stop();
  }
});

test("the exported file keeps a break-avoid on the same block kinds", async ({ page }) => {
  const exported = await exportFixture({ fixture: "fixtures/export/print-surface.md" });

  try {
    await page.emulateMedia({ media: "print" });
    await page.goto(`file://${exported.file}`);
    const breaks = await page.evaluate(() =>
      Object.fromEntries(
        ["pre", "table", "figure", "p"].map((selector) => {
          const node = document.querySelector(`main ${selector}`);
          return [selector, node === null ? null : getComputedStyle(node).breakInside];
        }),
      ),
    );

    expect(breaks.pre).toBe("avoid");
    expect(breaks.table).toBe("avoid");
    expect(breaks.figure).toBe("avoid");
    expect(breaks.p).toBe("auto");
  } finally {
    exported.stop();
  }
});
