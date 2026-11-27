// @effect-diagnostics asyncFunction:off
/**
 * AR-1's browser evidence: axe-core over the rendered page, outside
 * `bun run check`. Every fixture is copied to a temporary path first.
 */
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";
import { openPanel, PANEL_TOGGLE } from "./panel.ts";

const TAGS = ["wcag2a", "wcag2aa", "best-practice"];

const PANEL_NAMES = [
  "Close",
  "Page theme",
  "Code theme",
  "Narrow",
  "Normal",
  "Wide",
  "Small",
  // One per axis: the width join and the scale join each offer a "Normal".
  "Normal",
  "Large",
] as const;

/** Every chrome tab stop, in DOM order: skip link, toolbar, then the panel. */
const CHROME_NAMES = [
  "Skip to document",
  "Dark mode",
  "Line numbers",
  PANEL_TOGGLE,
  ...PANEL_NAMES,
] as const;

const AFFORDANCE_PREFIXES = ["Copy link to"] as const;

type Ring = {
  readonly tag: string;
  readonly name: string;
  readonly inBody: boolean;
  readonly outlineWidth: number;
  readonly outlineStyle: string;
};

const ringOf = (page: Page): Promise<Ring | null> =>
  page.evaluate(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return null;
    const style = getComputedStyle(active);
    return {
      tag: active.tagName.toLowerCase(),
      name: active.getAttribute("aria-label") ?? (active.textContent ?? "").trim(),
      inBody: active.closest(".preview-body") !== null,
      outlineWidth: Number.parseFloat(style.outlineWidth),
      outlineStyle: style.outlineStyle,
    };
  });

const withDocument = async (
  page: Page,
  fixture: string,
  run: (url: string) => Promise<void>,
): Promise<void> => {
  const copy = copyFixture(fixture);
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    await run(server.url);
  } finally {
    await server.stop();
    copy.stop();
  }
};

const TYPOGRAPHY = "fixtures/render-fidelity/typography.md";

type Affordance = {
  readonly kind: "heading" | "link" | "table" | "code";
  readonly name: string;
  readonly payload: (url: string) => string;
};

const AFFORDANCES: readonly Affordance[] = [
  {
    kind: "heading",
    name: "Copy link to Section Heading",
    payload: (url) => new URL("#section-heading", url).href,
  },
  { kind: "table", name: "Copy table", payload: () => "Name\tValue\none\t1\ntwo\t2" },
  { kind: "code", name: "Copy code", payload: () => "const answer = 42;\n" },
];

/** The hidden surface is the cluster for block kinds and the control itself otherwise. */
const surfaceOpacity = (control: Locator): Promise<number> =>
  control.evaluate((element) => {
    const surface = element.closest("[data-mdv-actions]") ?? element;
    return Number.parseFloat(getComputedStyle(surface).opacity);
  });

/** One helper for all three kinds: present, hidden, revealed, named, copying. */
const expectAffordance = async (page: Page, url: string, affordance: Affordance): Promise<void> => {
  const control = page.getByRole("button", { name: affordance.name, exact: true });
  await expect(control, `${affordance.kind} exists before hover`).toHaveCount(1);
  expect(await surfaceOpacity(control), `${affordance.kind} is hidden before hover`).toBe(0);

  const container = page.locator(`[data-block-id]:has([aria-label="${affordance.name}"])`).first();
  await container.hover();
  await expect.poll(() => surfaceOpacity(control)).toBe(1);

  await control.click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(affordance.payload(url));

  if (affordance.kind === "code" || affordance.kind === "table") {
    // The block actions are icons now: success swaps the glyph, not the text.
    await expect(control).toHaveAttribute("data-mdv-state", "copied");
    await expect(control.locator('[data-mdv-icon="check"]')).toBeVisible();
    await expect(control.locator('[data-mdv-icon="copy"]')).toBeHidden();
    await expect(control).not.toHaveText("Copied");
  } else {
    await expect(control).toHaveAttribute("data-mdv-state", "copied");
  }
};

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("the rendered page reports no structural axe violation", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    console.log(`axe kitchen-sink: ${results.violations.length} violations`);
    expect(results.violations).toEqual([]);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the TOC document keeps every landmark unique", async ({ page }) => {
  const copy = copyFixture("fixtures/render-fidelity/toc.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    console.log(`axe toc: ${results.violations.length} violations`);
    expect(results.violations).toEqual([]);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a document that opens below h1 yields only the accepted heading-order finding", async ({
  page,
}) => {
  const copy = copyFixture("fixtures/render-fidelity/heading-structure.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const withHeadingOrder = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    const accepted = withHeadingOrder.violations.filter(
      (finding) => finding.id === "heading-order",
    );
    console.log(
      `accepted finding: heading-order x${accepted.length} on heading-structure (source skips a level)`,
    );

    const results = await new AxeBuilder({ page })
      .withTags(TAGS)
      .disableRules(["heading-order"])
      .analyze();
    expect(results.violations).toEqual([]);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("every panel control passes axe and shows a visible focus ring", async ({ page }) => {
  await withDocument(page, "fixtures/kitchen-sink.md", async () => {
    await openPanel(page);
    // Reload so the tab walk starts at the document, not at the clicked toggle.
    await page.reload();
    await page.waitForSelector("[data-block-id]");
    await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "open");

    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    console.log(`axe panel: ${results.violations.length} violations`);
    expect(results.violations).toEqual([]);

    await page.evaluate(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });

    const rings: Ring[] = [];
    const outline: Ring[] = [];
    for (let index = 0; index < 40; index += 1) {
      await page.keyboard.press("Tab");
      const ring = await ringOf(page);
      if (ring === null) continue;
      // The outline rail is chrome over the document, walked on its own below.
      const inOutline = await page.evaluate(
        () => document.activeElement?.closest(".mdv-toc") != null,
      );
      if (inOutline) {
        outline.push(ring);
        continue;
      }
      rings.push(ring);
      if (ring.inBody && ring.tag === "a") break;
    }

    // Every rail row is a tab stop and paints the one focus ring.
    expect(outline.length, "the rail rows join the tab order").toBeGreaterThan(1);
    for (const ring of outline) {
      expect(ring.outlineWidth, `${ring.name} outline width`).toBeGreaterThan(0);
      expect(ring.outlineStyle, `${ring.name} outline style`).not.toBe("none");
    }

    const chrome = rings.filter((ring) => !ring.inBody);
    expect(chrome.map((ring) => ring.name).toSorted()).toEqual([...CHROME_NAMES].toSorted());
    expect(chrome[0]?.name, "the skip link comes first").toBe("Skip to document");
    expect(chrome[1]?.name, "then the toolbar").toBe("Dark mode");

    const link = rings.find((ring) => ring.inBody && ring.tag === "a");
    expect(link, "Tab reaches one document link").toBeDefined();

    for (const ring of rings) {
      expect(ring.outlineWidth, `${ring.name} outline width`).toBeGreaterThan(0);
      expect(ring.outlineStyle, `${ring.name} outline style`).not.toBe("none");
    }
  });
});

test("the panel names are distinct and disjoint from the affordance names", async ({ page }) => {
  await withDocument(page, "fixtures/kitchen-sink.md", async () => {
    await openPanel(page);

    const names = await page.evaluate(() =>
      [...document.querySelectorAll("#preview-panel button")].map(
        (control) => control.getAttribute("aria-label") ?? (control.textContent ?? "").trim(),
      ),
    );

    // The exact multiset: Close, two dropdowns, two joins of three.
    const expected = [...PANEL_NAMES].toSorted();
    expect(names.toSorted()).toEqual(expected);
    expect(new Set(names).size, "no name repeats outside the two joins").toBe(
      new Set(expected).size,
    );
    for (const name of PANEL_NAMES) expect(names).toContain(name);
    for (const name of names) {
      expect(name.startsWith("Copy "), `${name} is not an affordance`).toBe(false);
      for (const prefix of AFFORDANCE_PREFIXES) expect(name.startsWith(prefix)).toBe(false);
    }
  });
});

test("Tab reaches one control per kind and each is visible while focused", async ({ page }) => {
  const KINDS = ["Copy link to", "Copy table", "Copy code"] as const;

  await withDocument(page, "fixtures/render-fidelity/typography.md", async () => {
    const seen = new Map<string, { readonly opacity: number; readonly inViewport: boolean }>();

    for (let index = 0; index < 60 && seen.size < KINDS.length; index += 1) {
      await page.keyboard.press("Tab");
      const label = await page.evaluate(
        () => document.activeElement?.getAttribute("aria-label") ?? "",
      );
      if (!label.startsWith("Copy ")) continue;

      await page.waitForFunction(() => {
        const active = document.activeElement;
        return (
          active instanceof HTMLElement && Number.parseFloat(getComputedStyle(active).opacity) === 1
        );
      });

      const state = await page.evaluate(() => {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement)) return null;
        const box = active.getBoundingClientRect();
        return {
          opacity: Number.parseFloat(getComputedStyle(active).opacity),
          inViewport:
            box.width > 0 &&
            box.height > 0 &&
            box.left >= -0.5 &&
            box.right <= window.innerWidth + 0.5 &&
            box.top >= -0.5 &&
            box.bottom <= window.innerHeight + 0.5,
        };
      });
      if (state === null) continue;

      const kind = KINDS.find((prefix) => label.startsWith(prefix));
      if (kind !== undefined) seen.set(kind, state);
    }

    expect([...seen.keys()].toSorted()).toEqual([...KINDS].toSorted());
    for (const [kind, state] of seen) {
      expect(state.opacity, `${kind} is visible while focused`).toBe(1);
      expect(state.inViewport, `${kind} lies inside the viewport`).toBe(true);
    }
  });
});

test("copy controls sit inside their block, beside or over the content", async ({ page }) => {
  await withDocument(page, "fixtures/kitchen-sink.md", async () => {
    const boxes = await page.evaluate(() => {
      const measure = (kind: string, selector: string, owner: string) => {
        const control = document.querySelector(selector);
        if (control === null) return null;
        const box = control.getBoundingClientRect();
        const container = control.closest(owner)?.getBoundingClientRect();
        const text = control.parentElement?.querySelector("h2, h3, h4, h5, h6");
        return {
          kind,
          width: box.width,
          height: box.height,
          rightGap: (container?.right ?? 0) - box.right,
          topGap: box.top - (container?.top ?? 0),
          textGap:
            text === null || text === undefined
              ? null
              : box.left - text.getBoundingClientRect().right,
        };
      };

      return [
        measure("code", "[data-mdv-copy-code]", "[data-block-id]"),
        measure("table", "[data-mdv-copy-table]", "[data-block-id]"),
        measure("heading", "[data-mdv-copy-link]", "[data-block-id]"),
      ];
    });

    const found = boxes.filter((entry) => entry !== null);
    expect(found.map((entry) => entry.kind).toSorted()).toEqual(["code", "heading", "table"]);

    for (const entry of found) {
      // A square, a little larger than the old chip.
      expect(entry.width, `${entry.kind} width`).toBeGreaterThanOrEqual(31.5);
      expect(entry.height, `${entry.kind} height`).toBeGreaterThanOrEqual(31.5);
      // Inside the block's box, at its top.
      expect(entry.topGap, `${entry.kind} top gap`).toBeLessThanOrEqual(9);
      expect(entry.topGap, `${entry.kind} top gap`).toBeGreaterThanOrEqual(-1);
    }

    // The heading control follows the text; the block controls hug the corner.
    const heading = found.find((entry) => entry.kind === "heading");
    expect(heading?.textGap ?? -1).toBeGreaterThanOrEqual(0);
    expect(heading?.textGap ?? 99).toBeLessThanOrEqual(12);
    for (const entry of found.filter((one) => one.kind !== "heading")) {
      expect(entry.rightGap, `${entry.kind} right gap`).toBeGreaterThanOrEqual(-1);
      expect(entry.rightGap, `${entry.kind} right gap`).toBeLessThanOrEqual(9);
    }

    console.log(
      `copy controls: ${found.map((entry) => `${entry.kind} ${Math.round(entry.width)}x${Math.round(entry.height)} right ${Math.round(entry.rightGap)} top ${Math.round(entry.topGap)}${entry.textGap === null ? "" : ` after text ${Math.round(entry.textGap)}`}`).join("; ")}`,
    );
  });
});

test("the panel and the affordances expose distinct, stable names", async ({ page }) => {
  await withDocument(page, TYPOGRAPHY, async () => {
    const affordanceNames = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "[data-mdv-copy-code], [data-mdv-copy-table], [data-mdv-copy-link]",
        ),
      ].map((control) => control.getAttribute("aria-label") ?? ""),
    );

    expect(affordanceNames).toEqual(expect.arrayContaining(["Copy code", "Copy table"]));
    expect(affordanceNames.some((name) => name.startsWith("Copy link to"))).toBe(true);
    expect(affordanceNames.some((name) => name.startsWith("Copy address of"))).toBe(false);

    const all = [...new Set(CHROME_NAMES), ...affordanceNames];
    expect(new Set(all).size, `distinct names: ${all.join(" | ")}`).toBe(all.length);
  });
});

for (const affordance of AFFORDANCES) {
  test(`the ${affordance.kind} affordance copies its payload`, async ({ page }) => {
    await withDocument(page, TYPOGRAPHY, async (url) => {
      await expectAffordance(page, url, affordance);
    });
  });
}

test("the reading joins apply and remember the chosen preset", async ({ page }) => {
  await withDocument(page, "fixtures/kitchen-sink.md", async () => {
    await openPanel(page);
    const paper = () =>
      page.locator(".preview-body").evaluate((element) => element.getBoundingClientRect().width);
    const width = page.getByRole("group", { name: "Reading width" });
    const scale = page.getByRole("group", { name: "Font scale" });
    const wide = width.getByRole("button", { name: "Wide", exact: true });

    const normal = await paper();
    expect(normal).toBeGreaterThan(0);
    await expect(wide).toHaveAttribute("aria-pressed", "false");
    await wide.click();
    await expect(wide).toHaveAttribute("aria-pressed", "true");
    await expect.poll(paper, "a wider preset widens the document").toBeGreaterThan(normal);
    expect(await page.evaluate(() => sessionStorage.getItem("preview-width"))).toBe("wide");

    await scale.getByRole("button", { name: "Large", exact: true }).click();
    expect(await page.evaluate(() => sessionStorage.getItem("preview-scale"))).toBe("large");
    console.log(
      `reading joins: paper ${Math.round(normal)}px normal, ${Math.round(await paper())}px wide`,
    );

    await page.reload();
    await page.waitForSelector("[data-block-id]");
    await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "open");
    await expect(
      page.getByRole("group", { name: "Reading width" }).getByRole("button", {
        name: "Wide",
        exact: true,
      }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("group", { name: "Font scale" }).getByRole("button", {
        name: "Large",
        exact: true,
      }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});

test("the inspector is a column and the prose measure never narrows", async ({ page }) => {
  await withDocument(page, "fixtures/kitchen-sink.md", async () => {
    const toggle = page.getByRole("button", { name: PANEL_TOGGLE, exact: true });
    const panel = page.locator("#preview-panel");
    const prose = (): Promise<number> =>
      page.locator(".preview-body").evaluate((element) => element.getBoundingClientRect().width);

    // A first visit is closed, and the Settings button stays visible.
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(panel).toHaveAttribute("data-state", "closed");
    await expect(panel).toBeHidden();
    await expect(toggle).toBeVisible();
    await expect(page.getByRole("button", { name: "Dark mode" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Line numbers" })).toBeVisible();
    const closed = await prose();

    await openPanel(page);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#preview-panel .mdv-dropdown__trigger")).toHaveCount(2);

    // The panel is a grid column, so the prose keeps its measure.
    const open = await prose();
    const box = await panel.evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        position: getComputedStyle(element).position,
        width: rect.width,
        right: rect.right,
        viewport: window.innerWidth,
      };
    });
    console.log(
      `inspector ${Math.round(box.width)}px ${box.position}; prose ${closed}px closed, ${open}px open`,
    );

    expect(open).toBe(closed);
    expect(box.position).toBe("sticky");
    expect(box.width).toBeCloseTo(320, 0);
    expect(box.right).toBeCloseTo(box.viewport, 0);

    expect(await page.evaluate(() => sessionStorage.getItem("preview-inspector"))).toBe("open");
  });
});

test("the narrow inspector is a modal sheet that closes on Escape or the scrim", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await withDocument(page, "fixtures/kitchen-sink.md", async () => {
    const toggle = page.getByRole("button", { name: PANEL_TOGGLE, exact: true });

    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      "the closed button adds no horizontal scroll",
    ).toBeLessThanOrEqual(360);

    await toggle.click();
    const sheet = page.getByRole("dialog", { name: "Settings" });
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await expect(page.locator(".mdv-scrim")).toHaveCount(1);

    const boxes = await page.evaluate(() =>
      [...document.querySelectorAll("#preview-panel button")].map((control) => {
        const box = control.getBoundingClientRect();
        return [box.left, box.right, box.top, box.bottom] as const;
      }),
    );
    expect(boxes).toHaveLength(PANEL_NAMES.length);
    for (const [left, right, top, bottom] of boxes) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(360.5);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(800.5);
    }

    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    console.log(`axe sheet: ${results.violations.length} violations`);
    expect(results.violations).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expect(toggle).toBeFocused();

    await toggle.click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await page.locator(".mdv-scrim").click({ position: { x: 10, y: 10 } });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});
