// @effect-diagnostics asyncFunction:off
/**
 * EX-2's live half and VF-3's export clause: the preview and the file carry the
 * same text, the same block order, the print theme's colours, and the same break
 * declarations on the same block kinds.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";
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

test("the exported file's computed colours come from the print theme", async ({ page }) => {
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
      const resolve = (value: string): string => {
        probe.style.backgroundColor = value;
        return getComputedStyle(probe).backgroundColor;
      };
      const token = document.querySelector(".shiki span[style*='color']");
      const paragraph = document.querySelector("main p");
      const tokenVar =
        token === null ? "var(--mdv-token-keyword)" : (token as HTMLElement).style.color;
      const resolveColor = (value: string): string => {
        probe.style.color = value;
        return getComputedStyle(probe).color;
      };
      return {
        background: getComputedStyle(document.body).backgroundColor,
        foreground: paragraph === null ? "" : getComputedStyle(paragraph).color,
        token: token === null ? "" : getComputedStyle(token).color,
        expectedBackground: resolve("var(--mdv-background)"),
        expectedForeground: resolve("var(--mdv-foreground)"),
        expectedToken: resolveColor(tokenVar),
      };
    });

    expect(palette.background).toBe(palette.expectedBackground);
    expect(palette.foreground).toBe(palette.expectedForeground);
    expect(palette.token).toBe(palette.expectedToken);
    expect(palette.background).not.toBe("rgb(0, 0, 0)");
    expect(palette.background).not.toBe("rgb(255, 255, 255)");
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
