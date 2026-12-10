// @effect-diagnostics asyncFunction:off
/**
 * TH-2's browser evidence: every colour a drawing paints resolves through the
 * alias layer to a page role in all six themes, following the toggle without
 * replacing the drawing node. Series separation uses the renderer's own
 * page-background stroke, so it never depends on hue.
 */
import { expect, test, type Page } from "@playwright/test";

import { PAGE_THEMES } from "../src/client/page-theme.ts";
import { copyFixture, startPreview } from "../e2e-harness/preview-server.ts";

const FLOWCHART = '[data-mdv-diagram="flowchart"][data-mdv-diagram-syntax="mermaid"] svg';

const setTheme = (page: Page, name: string): Promise<void> =>
  page.evaluate((theme) => document.documentElement.setAttribute("data-theme", theme), name);

const afterPaint = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );

/** The three roles a flowchart can paint with, resolved in the current theme. */
const rolesAndShapes = (page: Page, selector: string) =>
  page.evaluate((svgSelector) => {
    const probe = document.createElement("div");
    probe.style.color = "var(--color-fg)";
    probe.style.backgroundColor = "var(--color-surface)";
    probe.style.borderTopColor = "var(--color-border)";
    document.body.append(probe);
    const roleStyle = getComputedStyle(probe);
    const roles = {
      fg: roleStyle.color,
      surface: roleStyle.backgroundColor,
      border: roleStyle.borderTopColor,
    };
    probe.remove();

    const svg = document.querySelector(svgSelector);
    if (svg === null) return { roles, values: [] as string[] };
    const values = [...svg.querySelectorAll("rect, path, text, tspan")].flatMap((node) => {
      const computed = getComputedStyle(node);
      return [computed.fill, computed.stroke];
    });

    return {
      roles,
      values: values.filter((value) => value !== "none" && value !== "rgba(0, 0, 0, 0)"),
    };
  }, selector);

test("diagram fills resolve to role tokens in every theme", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams-theming.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector(FLOWCHART);

    for (const theme of PAGE_THEMES) {
      await setTheme(page, theme.name);
      const sampled = await rolesAndShapes(page, FLOWCHART);
      const roles = Object.values(sampled.roles);

      expect(sampled.values.length, theme.name).toBeGreaterThan(0);
      for (const value of sampled.values) {
        expect(roles, `${theme.name} paints ${value}`).toContain(value);
      }
    }
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("diagram colours follow the toggle and keep the drawing node", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams-theming.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector(FLOWCHART);
    await setTheme(page, "mdv-light");
    const before = await rolesAndShapes(page, FLOWCHART);
    await page.evaluate((selector) => {
      const found = document.querySelector(selector);
      if (found !== null) (window as unknown as { __svg?: Element }).__svg = found;
    }, FLOWCHART);

    await setTheme(page, "mdv-dark");
    await afterPaint(page);
    const after = await rolesAndShapes(page, FLOWCHART);
    const sameNode = await page.evaluate((selector) => {
      const kept = (window as unknown as { __svg?: Element }).__svg;
      return kept !== undefined && kept === document.querySelector(selector);
    }, FLOWCHART);

    expect(after.values.join("|")).not.toBe(before.values.join("|"));
    expect(sameNode).toBe(true);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("adjacent series slices stay separated by the page-background stroke", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams-theming.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("svg.pele-pie");

    for (const theme of PAGE_THEMES) {
      await setTheme(page, theme.name);

      const sampled = await page.evaluate(() => {
        const probe = document.createElement("div");
        probe.style.backgroundColor = "var(--color-bg)";
        document.body.append(probe);
        const background = getComputedStyle(probe).backgroundColor;
        probe.remove();

        const slices = [...document.querySelectorAll("svg.pele-pie path.pele-slice")];
        return { background, strokes: slices.map((slice) => getComputedStyle(slice).stroke) };
      });

      expect(sampled.strokes, theme.name).toHaveLength(3);
      for (const stroke of sampled.strokes) {
        expect(stroke, theme.name).not.toBe("none");
        expect(stroke, theme.name).toBe(sampled.background);
      }
    }
  } finally {
    await server.stop();
    copy.stop();
  }
});

const boxOf = (box: { x: number; y: number; width: number; height: number }) => box;

test("a drawing keeps its text and strokes when forced colours are emulated", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams-theming.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector(FLOWCHART);
    const before = await page.evaluate((selector) => {
      const svg = document.querySelector(selector);
      const box = svg?.getBoundingClientRect();
      return {
        box:
          box === undefined ? null : { x: box.x, y: box.y, width: box.width, height: box.height },
        labels: [...(svg?.querySelectorAll("text") ?? [])].map((text) => text.textContent),
      };
    }, FLOWCHART);

    await page.emulateMedia({ forcedColors: "active" });
    await page.reload();
    await page.waitForSelector(FLOWCHART);

    const after = await page.evaluate((selector) => {
      const svg = document.querySelector(selector);
      if (svg === null) return null;
      const box = svg.getBoundingClientRect();
      return {
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        labels: [...svg.querySelectorAll("text")].map((text) => text.textContent),
        textFills: [...svg.querySelectorAll("text, tspan")].map(
          (node) => getComputedStyle(node).fill,
        ),
        shapeStrokes: [...svg.querySelectorAll("rect, circle, ellipse, polygon")].map(
          (node) => getComputedStyle(node).stroke,
        ),
      };
    }, FLOWCHART);

    expect(after).not.toBeNull();
    if (after === null || before.box === null) throw new Error("no drawing");

    for (const fill of after.textFills) {
      expect(["none", "rgba(0, 0, 0, 0)", ""]).not.toContain(fill);
    }
    for (const stroke of after.shapeStrokes) {
      expect(stroke).not.toBe("none");
    }

    const moved = boxOf(after.box);
    expect(Math.abs(moved.x - before.box.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(moved.y - before.box.y)).toBeLessThanOrEqual(1);
    expect(after.labels).toEqual(before.labels);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("no drawing element is hidden when forced colours are emulated", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  const copy = copyFixture("fixtures/diagrams-theming.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector(FLOWCHART);

    const sampled = await page.evaluate((selector) => {
      const region = document.querySelector(selector)?.closest("[data-mdv-diagram]");
      const svg = document.querySelector(selector);
      const hidden =
        svg === null
          ? 0
          : [...svg.querySelectorAll("*")].filter(
              (node) => getComputedStyle(node).display === "none",
            ).length;
      return {
        hidden,
        height: region?.getBoundingClientRect().height ?? 0,
        floor: Number(region?.getAttribute("data-mdv-reservation") ?? "0"),
      };
    }, FLOWCHART);

    expect(sampled.hidden).toBe(0);
    expect(sampled.height).toBeGreaterThanOrEqual(sampled.floor - 1);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a diagram appears without animation when reduced motion is emulated", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const copy = copyFixture("fixtures/diagrams-theming.md");
  const server = await startPreview(copy.file);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/flowchart-*.js", async (route) => {
    await gate;
    await route.continue();
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    const pending = page.locator('[data-mdv-diagram-state="pending"]').first();
    await pending.waitFor();

    const motion = await pending.evaluate((node) => {
      const style = getComputedStyle(node);
      return { animationName: style.animationName, transitionDuration: style.transitionDuration };
    });

    await page.evaluate(() => {
      const target = document.querySelector('[data-mdv-diagram="flowchart"]');
      const counts = { added: 0, removed: 0 };
      (window as unknown as { __replacement: typeof counts }).__replacement = counts;
      if (target === null) return;
      new MutationObserver((records) => {
        for (const record of records) {
          counts.added += record.addedNodes.length;
          counts.removed += record.removedNodes.length;
        }
      }).observe(target, { childList: true });
    });

    release();
    await page.waitForSelector(FLOWCHART);
    const counts = await page.evaluate(
      () =>
        (window as unknown as { __replacement: { added: number; removed: number } }).__replacement,
    );
    const animated = await page.evaluate((selector) => {
      const svg = document.querySelector(selector);
      return svg === null
        ? 1
        : svg.querySelectorAll("animate, animateTransform, animateMotion").length;
    }, FLOWCHART);

    expect(motion.animationName).toBe("none");
    expect(motion.transitionDuration).toBe("0s");
    expect(counts).toEqual({ added: 1, removed: 1 });
    expect(animated).toBe(0);
  } finally {
    await server.stop();
    copy.stop();
  }
});
