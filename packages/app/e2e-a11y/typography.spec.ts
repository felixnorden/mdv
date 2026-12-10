// @effect-diagnostics asyncFunction:off
/**
 * TH-10's browser evidence: the prose layer's computed result. Preflight
 * removes the browser's element typography, so this spec samples the scale,
 * the rhythm, the markers, the link decoration, and the inline surfaces the
 * app stylesheet authors.
 */
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e-harness/preview-server.ts";

const TYPOGRAPHY = "fixtures/render-fidelity/typography.md";
const AXE_FIXTURES = [
  { fixture: "fixtures/kitchen-sink.md", disabled: [] },
  { fixture: "fixtures/render-fidelity/toc.md", disabled: [] },
  // The source skips a heading level; `a11y.spec.ts` accepts the same finding.
  { fixture: "fixtures/render-fidelity/heading-structure.md", disabled: ["heading-order"] },
] as const;
const TAGS = ["wcag2a", "wcag2aa", "best-practice"];

const withDocument = async (
  page: Page,
  fixture: string,
  run: () => Promise<void>,
): Promise<void> => {
  const copy = copyFixture(fixture);
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    await run();
  } finally {
    await server.stop();
    copy.stop();
  }
};

/** A probe makes the browser resolve a role alias to its computed colour. */
const roleColour = (page: Page, role: string): Promise<string> =>
  page.evaluate((name) => {
    const probe = document.createElement("div");
    probe.style.color = `var(${name})`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour;
  }, role);

test("headings sit above body text under a compact toolbar title", async ({ page }) => {
  await withDocument(page, TYPOGRAPHY, async () => {
    const sizes = await page.evaluate(() => {
      const size = (selector: string): number => {
        const element = document.querySelector(selector);
        return element === null ? 0 : Number.parseFloat(getComputedStyle(element).fontSize);
      };
      return {
        title: size(".preview-title"),
        h2: size(".preview-body h2"),
        h3: size(".preview-body h3"),
        body: size(".preview-body p"),
      };
    });

    console.log(`sizes: title ${sizes.title} h2 ${sizes.h2} h3 ${sizes.h3} body ${sizes.body}`);
    // The toolbar title is the compact context style, not a display heading;
    // the document's own h2 is the largest text on the page.
    expect(sizes.h2).toBeGreaterThan(sizes.h3);
    expect(sizes.h3).toBeGreaterThan(sizes.body);
    expect(sizes.title).toBeGreaterThanOrEqual(sizes.body);
    expect(sizes.title).toBeLessThan(sizes.h2);

    const muted = await roleColour(page, "--color-muted");
    const h6 = await page.evaluate(() => {
      const element = document.querySelector(".preview-body h6");
      return element === null ? "" : getComputedStyle(element).color;
    });
    expect(h6).toBe(muted);
  });
});

test("lists keep markers and indentation", async ({ page }) => {
  await withDocument(page, TYPOGRAPHY, async () => {
    const lists = await page.evaluate(() => {
      const unordered = document.querySelector(".preview-body ul");
      const ordered = document.querySelector(".preview-body ol");
      const item = unordered?.querySelector("li") ?? null;
      return {
        unordered: unordered === null ? "" : getComputedStyle(unordered).listStyleType,
        ordered: ordered === null ? "" : getComputedStyle(ordered).listStyleType,
        padding:
          unordered === null
            ? 0
            : Number.parseFloat(getComputedStyle(unordered).paddingInlineStart),
        marker: item === null ? "" : getComputedStyle(item, "::marker").color,
      };
    });

    console.log(`list styles: ${lists.unordered} / ${lists.ordered}, marker ${lists.marker}`);
    expect(lists.unordered).toBe("disc");
    expect(lists.ordered).toBe("decimal");
    expect(lists.padding).toBeGreaterThanOrEqual(20);
    expect(lists.marker).not.toBe("");
    expect(lists.marker).not.toBe("rgba(0, 0, 0, 0)");
  });
});

test("paragraphs and blocks keep a rhythm", async ({ page }) => {
  await withDocument(page, TYPOGRAPHY, async () => {
    const rhythm = await page.evaluate(() => {
      const margin = (element: Element | null): number =>
        element === null ? 0 : Number.parseFloat(getComputedStyle(element).marginBlockStart);
      return {
        second: margin([...document.querySelectorAll(".preview-body p")][1] ?? null),
        fence: margin(document.querySelector(".preview-body pre")),
        first: margin(document.querySelector(".preview-body [data-block-id]:first-child > *")),
      };
    });

    console.log(
      `rhythm: second paragraph ${rhythm.second}, fence ${rhythm.fence}, first ${rhythm.first}`,
    );
    expect(rhythm.second).toBeGreaterThan(0);
    expect(rhythm.fence).toBeGreaterThan(0);
    expect(rhythm.first).toBe(0);
  });
});

test("text, fences, and tables share one column", async ({ page }) => {
  await withDocument(page, TYPOGRAPHY, async () => {
    const column = await page.evaluate(() => {
      const box = (element: Element | null): { left: number; width: number } => {
        const rect = element?.getBoundingClientRect();
        return { left: rect?.left ?? 0, width: rect?.width ?? 0 };
      };
      const body = document.querySelector(".preview-body");
      const tableBlock =
        [...document.querySelectorAll(".preview-body > [data-block-id]")].find(
          (block) => block.querySelector("table") !== null,
        ) ?? null;
      return {
        body: box(body),
        paragraph: box(document.querySelector(".preview-body p")),
        fence: box(document.querySelector(".preview-body pre")),
        table: box(tableBlock),
      };
    });

    console.log(
      `column: body ${column.body.left}/${column.body.width}, fence ${column.fence.left}/${column.fence.width}`,
    );
    // One column: a fence may not reach past the text it sits beside.
    expect(Math.abs(column.fence.left - column.paragraph.left)).toBeLessThan(1);
    expect(Math.abs(column.fence.width - column.paragraph.width)).toBeLessThan(1);
    expect(Math.abs(column.body.width - column.paragraph.width)).toBeLessThan(1);
    // A table is only as wide as its cells, but it starts on the same edge.
    expect(Math.abs(column.table.left - column.body.left)).toBeLessThan(1);
    expect(column.table.width).toBeLessThanOrEqual(column.body.width + 1);
  });
});

test("links are underlined and never colour-only", async ({ page }) => {
  await withDocument(page, TYPOGRAPHY, async () => {
    const link = await page.evaluate(() => {
      const anchor = document.querySelector(".preview-body a");
      const style = anchor === null ? null : getComputedStyle(anchor);
      return { decoration: style?.textDecorationLine ?? "", colour: style?.color ?? "" };
    });

    console.log(`link: ${link.decoration} ${link.colour}`);
    expect(link.decoration).toContain("underline");
    expect(link.colour).toBe(await roleColour(page, "--color-accent"));
  });
});

test("inline code and table headers carry a surface", async ({ page }) => {
  await withDocument(page, TYPOGRAPHY, async () => {
    const sample = await page.evaluate(() => {
      const code = document.querySelector(".preview-body p code");
      const header = document.querySelector(".preview-body th");
      return {
        codeBackground: code === null ? "" : getComputedStyle(code).backgroundColor,
        headerWeight:
          header === null ? 0 : Number.parseInt(getComputedStyle(header).fontWeight, 10),
        headerBackground: header === null ? "" : getComputedStyle(header).backgroundColor,
        pageBackground: getComputedStyle(document.body).backgroundColor,
      };
    });

    console.log(`surfaces: code ${sample.codeBackground}, th ${sample.headerBackground}`);
    expect(sample.codeBackground).not.toBe("rgba(0, 0, 0, 0)");
    expect(sample.headerWeight).toBeGreaterThanOrEqual(600);
    expect(sample.headerBackground).not.toBe("rgba(0, 0, 0, 0)");
    expect(sample.headerBackground).not.toBe(sample.pageBackground);
  });
});

for (const { fixture, disabled } of AXE_FIXTURES) {
  test(`axe reports no structural violation on the styled ${fixture}`, async ({ page }) => {
    await withDocument(page, fixture, async () => {
      const results = await new AxeBuilder({ page })
        .withTags(TAGS)
        .disableRules([...disabled])
        .analyze();
      console.log(`axe ${fixture}: ${results.violations.length} violations`);
      expect(results.violations).toEqual([]);
    });
  });
}
