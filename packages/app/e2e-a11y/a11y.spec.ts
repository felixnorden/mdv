// @effect-diagnostics asyncFunction:off
/**
 * AR-1's browser evidence: axe-core over the rendered page, outside
 * `bun run check`. Every fixture is copied to a temporary path first.
 */
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e-harness/preview-server.ts";
import { AXE_TAGS } from "./axe-tags.ts";
import { openPanel, PANEL_TOGGLE } from "./panel.ts";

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

/** Every chrome tab stop while the panel is closed, in DOM order. */
const CHROME_NAMES = ["Skip to document", "Dark mode", "Line numbers", PANEL_TOGGLE] as const;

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
const WIDE_TABLE = "fixtures/render-fidelity/wide-table.md";
const NEGATIVE_TABINDEX = "fixtures/render-fidelity/fence-tabindex.md";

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

    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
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

    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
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

    const withHeadingOrder = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    const accepted = withHeadingOrder.violations.filter(
      (finding) => finding.id === "heading-order",
    );
    console.log(
      `accepted finding: heading-order x${accepted.length} on heading-structure (source skips a level)`,
    );

    const results = await new AxeBuilder({ page })
      .withTags(AXE_TAGS)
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
    // Reload so the panel comes back from its stored state, not from the click.
    await page.reload();
    await page.waitForSelector("[data-block-id]");
    await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "open");

    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    console.log(`axe panel: ${results.violations.length} violations`);
    expect(results.violations).toEqual([]);

    // The panel opens focused on Close. Walk its own stops first: the last Tab
    // leaves the card, which dismisses itself because it is not modal.
    const panelRings: Ring[] = [];
    for (let index = 0; index < PANEL_NAMES.length; index += 1) {
      const ring = await ringOf(page);
      if (ring !== null) panelRings.push(ring);
      await page.keyboard.press("Tab");
    }
    await expect(page.locator("#preview-panel")).toBeHidden();
    expect(panelRings.map((ring) => ring.name)).toEqual([...PANEL_NAMES]);

    // Then the document's own chrome, from its first stop.
    await page.locator(".mdv-skip-link").focus();
    const rings: Ring[] = [];
    const outline: Ring[] = [];
    const first = await ringOf(page);
    if (first !== null) rings.push(first);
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

    // The rail holds one tab stop; the arrows move inside it.
    expect(outline.length, "the rail holds one tab stop").toBe(1);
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

    for (const ring of [...panelRings, ...rings]) {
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
    const frame = () =>
      page
        .locator(".preview-document")
        .evaluate((element) => element.getBoundingClientRect().width);
    const paper = () =>
      page.locator(".preview-body").evaluate((element) => element.getBoundingClientRect().width);
    const width = page.getByRole("group", { name: "Reading width" });
    const scale = page.getByRole("group", { name: "Font scale" });
    const wide = width.getByRole("button", { name: "Wide", exact: true });

    const normalFrame = await frame();
    const normal = await paper();
    expect(normal).toBeGreaterThan(0);
    await expect(wide).toHaveAttribute("aria-pressed", "false");
    await wide.click();
    await expect(wide).toHaveAttribute("aria-pressed", "true");
    // The preset widens the frame and the column inside it, so the text moves;
    // the column never leaves the frame, and every block shares that edge.
    await expect.poll(frame, "a wider preset widens the frame").toBeGreaterThan(normalFrame);
    await expect.poll(paper, "a wider preset widens the column").toBeGreaterThan(normal);
    const widePaper = await paper();
    expect(widePaper).toBeLessThanOrEqual(await frame());
    expect(await page.evaluate(() => sessionStorage.getItem("preview-width"))).toBe("wide");

    await scale.getByRole("button", { name: "Large", exact: true }).click();
    expect(await page.evaluate(() => sessionStorage.getItem("preview-scale"))).toBe("large");
    console.log(
      `reading joins: frame ${Math.round(normalFrame)}px normal, ${Math.round(await frame())}px wide; column ${Math.round(normal)}px normal, ${Math.round(widePaper)}px wide`,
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

test("a block wider than the column is a labelled tab stop the arrows scroll", async ({ page }) => {
  await withDocument(page, WIDE_TABLE, async () => {
    const block = page.locator("[data-mdv-scroll][aria-label='Table']");
    await expect(block).toHaveAttribute("role", "group");
    await expect(block).toHaveAttribute("tabindex", "0");

    // The page never scrolls sideways; the block does, from the keyboard.
    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(widths.document).toBe(widths.viewport);

    // A focused scroll box takes the arrow keys: the block moves, the page does
    // not. `press` focuses the element before it types.
    await block.press("ArrowRight");
    await expect
      .poll(() => block.evaluate((element) => element.scrollLeft), {
        message: "the focused table scrolls with the arrow keys",
      })
      .toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});

test("a fence that overflows is a labelled tab stop and keeps its own", async ({ page }) => {
  await withDocument(page, WIDE_TABLE, async () => {
    const fence = page.locator("[data-mdv-scroll][aria-label='Code block']");

    await expect(fence).toHaveCount(1);
    await expect(fence).toHaveAttribute("role", "group");
    // The renderer wrote the fence's tab stop; the page must not take it away.
    await expect(fence).toHaveAttribute("tabindex", "0");
  });
});

test("a block that fits again gives its tab stop back", async ({ page }) => {
  await withDocument(page, WIDE_TABLE, async () => {
    const handle = await page.locator("[data-mdv-scroll][aria-label='Table']").elementHandle();
    if (handle === null) throw new Error("missing scroll box");
    const block = handle;

    // The patch path: the wide content leaves, so the block stops overflowing.
    await page.evaluate(() => document.querySelector("main table")?.remove());

    await expect
      .poll(() => block.evaluate((element) => element.hasAttribute("data-mdv-scroll")))
      .toBe(false);
    expect(
      await block.evaluate((element) => ({
        role: element.getAttribute("role"),
        label: element.getAttribute("aria-label"),
        tabindex: element.getAttribute("tabindex"),
      })),
    ).toEqual({ role: null, label: null, tabindex: null });
  });
});

test("a fence that asks for no tab stop still gets one", async ({ page }) => {
  await withDocument(page, NEGATIVE_TABINDEX, async () => {
    const fence = page.locator("[data-mdv-scroll][aria-label='Code block']");

    await expect(fence).toHaveCount(1);
    // `-1` is a programmatic stop, so the page raises it rather than leaving the
    // scroll box unreachable by Tab.
    await expect(fence).toHaveAttribute("tabindex", "0");
    await expect(fence).toHaveAttribute("role", "group");
  });
});

test("a block that fits has no scroll of its own", async ({ page }) => {
  await withDocument(page, "fixtures/kitchen-sink.md", async () => {
    const block = page.locator(".preview-body > [data-block-id]:has(> table)").first();

    // The copy chip sits one space step in, so its 44px region ends inside the
    // block: a table that fits leaves no scrollbar to appear.
    const sizes = await block.evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
    }));
    expect(sizes.scroll).toBe(sizes.client);
  });
});

test("the panel floats and the prose measure never narrows", async ({ page }) => {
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

    // The panel is fixed, so the prose keeps its measure and the frame its box.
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
      `panel ${Math.round(box.width)}px ${box.position}; prose ${closed}px closed, ${open}px open`,
    );

    expect(open).toBe(closed);
    expect(box.position).toBe("fixed");
    expect(box.width).toBeCloseTo(320, 0);
    expect(box.right).toBeLessThan(box.viewport);

    expect(await page.evaluate(() => sessionStorage.getItem("preview-chrome"))).toBe("settings");
  });
});

test("the panel closes on Escape, an outside click, and Close", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await withDocument(page, "fixtures/kitchen-sink.md", async () => {
    const toggle = page.getByRole("button", { name: PANEL_TOGGLE, exact: true });

    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      "the closed button adds no horizontal scroll",
    ).toBeLessThanOrEqual(360);

    await toggle.click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await expect(panel).toBeVisible();
    // Non-modal: no aria-modal, no scrim, and the page keeps scrolling.
    await expect(panel).not.toHaveAttribute("aria-modal", /.*/u);
    await expect(page.locator(".mdv-scrim")).toHaveCount(0);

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

    const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
    console.log(`axe panel: ${results.violations.length} violations`);
    expect(results.violations).toEqual([]);

    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expect(toggle).toBeFocused();

    // A pointer outside the card dismisses it, as the backdrop would for a sheet.
    await toggle.click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await page.mouse.click(10, 790);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    await toggle.click();
    await page.locator("#preview-panel .mdv-inspector__close").click();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});
