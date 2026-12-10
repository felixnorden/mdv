// @effect-diagnostics asyncFunction:off
/**
 * The design system's browser evidence: the specimen's column and scale, the
 * inspector's two shapes, and the one-h1 rule. Outside `bun run check`, like the
 * rest of the a11y suite.
 */
import { expect, test } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { copyFixture, startEditorPage, startPreview } from "../e2e-harness/preview-server.ts";

const REM = 16;

/** One measured rectangle, rounded to whole pixels. */
type Box = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
} | null;

test("the specimen keeps one column, its scale, and no sideways scroll", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`${server.url}?specimen`);
    await page.waitForSelector(".specimen");

    const specimen = await page.evaluate(() => {
      const root = document.querySelector(".specimen");
      const rows = [...document.querySelectorAll(".specimen__type-row")];
      const sizeOf = (index: number): number => {
        const sample = rows[index]?.lastElementChild;
        return sample === null || sample === undefined
          ? 0
          : Number.parseFloat(getComputedStyle(sample).fontSize);
      };
      return {
        width: root?.getBoundingClientRect().width ?? 0,
        scrollWidth: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
        largeTitle: sizeOf(0),
        body: sizeOf(5),
        caption2: sizeOf(10),
        rows: rows.length,
      };
    });

    console.log(
      `specimen ${specimen.width}px, type ${specimen.largeTitle}/${specimen.body}/${specimen.caption2}px, ${specimen.rows} styles`,
    );
    expect(specimen.rows).toBe(11);
    expect(specimen.width).toBeLessThanOrEqual(72 * REM);
    expect(specimen.largeTitle).toBeGreaterThanOrEqual(specimen.body * 1.9);
    expect(specimen.body).toBeGreaterThanOrEqual(16);
    expect(specimen.caption2).toBeGreaterThanOrEqual(11);
    expect(specimen.scrollWidth).toBeLessThanOrEqual(specimen.viewport);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the panel floats and never narrows the document", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-document");
    const widthOf = (): Promise<number> =>
      page.evaluate(
        () => document.querySelector(".preview-document")?.getBoundingClientRect().width ?? 0,
      );

    const closed = await widthOf();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.locator("#preview-panel")).toBeVisible();
    await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "open");
    const open = await widthOf();

    expect(Math.abs(open - closed)).toBeLessThanOrEqual(1);
    // It is an overlay: the card covers part of the frame on both axes, which is
    // exactly why nothing behind it has to move.
    const overlap = await page.evaluate(() => {
      const panel = document.querySelector("#preview-panel")?.getBoundingClientRect();
      const frame = document.querySelector(".preview-document")?.getBoundingClientRect();
      if (panel === undefined || frame === undefined) return { width: 0, height: 0 };
      return {
        width: Math.round(Math.min(panel.right, frame.right) - Math.max(panel.left, frame.left)),
        height: Math.round(Math.min(panel.bottom, frame.bottom) - Math.max(panel.top, frame.top)),
      };
    });
    console.log(
      `overlay: ${overlap.width}px wide and ${overlap.height}px tall of the frame sits under the card`,
    );
    expect(overlap.width).toBeGreaterThan(0);
    expect(overlap.height).toBeGreaterThan(0);
    await expect(page.locator(".mdv-scrim")).toHaveCount(0);
    await expect(page.locator("main")).not.toHaveAttribute("inert", /.*/u);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the panel is the same flat card as the rail", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".mdv-toc");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.locator("#preview-panel")).toBeVisible();

    // Two chrome cards, one treatment: surface, a hairline, and no glow. Radius
    // is the only difference, and the radius scale allows it (card 12, rail 16).
    const cards = await page.evaluate(() => {
      const read = (selector: string) => {
        const node = document.querySelector(selector);
        if (node === null) return null;
        const style = getComputedStyle(node);
        return {
          surface: style.backgroundColor,
          hairline: style.borderTopWidth,
          hairlineColor: style.borderTopColor,
          shadow: style.boxShadow,
        };
      };
      return { panel: read("#preview-panel"), rail: read(".mdv-toc") };
    });

    expect(cards.panel).not.toBeNull();
    expect(cards.rail).not.toBeNull();
    expect(cards.panel?.shadow).toBe("none");
    expect(cards.rail?.shadow).toBe("none");
    expect(cards.panel).toEqual(cards.rail);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the open dropdown is a flat card on the field's fill", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".mdv-toc");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const trigger = page.locator(".mdv-dropdown__trigger").first();
    await trigger.click();
    const menu = page.locator(".mdv-dropdown__popup:not([hidden])");
    await expect(menu).toBeVisible();

    // One card language for everything that floats but the sheet: the list
    // shares the trigger's fill and lifts by its hairline, not by a glow.
    const cards = await page.evaluate(() => {
      const read = (selector: string) => {
        const node = document.querySelector(selector);
        if (node === null) return null;
        const style = getComputedStyle(node);
        return {
          surface: style.backgroundColor,
          hairline: style.borderTopWidth,
          shadow: style.boxShadow,
        };
      };
      return {
        trigger: read(".mdv-dropdown__trigger"),
        menu: read(".mdv-dropdown__popup:not([hidden])"),
      };
    });

    expect(cards.menu).not.toBeNull();
    expect(cards.menu?.shadow).toBe("none");
    expect(cards.menu?.hairline).toBe("1px");
    expect(cards.menu?.surface).toBe(cards.trigger?.surface);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the panel floats at any width and Escape returns focus to its toggle", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 600, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-document");

    const toggle = page.getByRole("button", { name: "Settings", exact: true });
    await toggle.click();
    const panel = page.getByRole("dialog", { name: "Settings" });
    await expect(panel).toBeVisible();
    // Non-modal: the page behind keeps its tab order, its scroll, and no scrim.
    await expect(panel).not.toHaveAttribute("aria-modal", /.*/u);
    await expect(page.locator(".mdv-scrim")).toHaveCount(0);
    await expect(page.locator(".mdv-toolbar")).not.toHaveAttribute("inert", /.*/u);
    await expect(page.locator("main")).not.toHaveAttribute("inert", /.*/u);
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).overflowY),
    ).not.toBe("hidden");
    await expect(page.locator("#preview-panel .mdv-inspector__close")).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    await expect(toggle).toBeFocused();

    // The closed panel stays mounted, so aria-controls always resolves.
    await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "closed");
    await expect(page.locator("#preview-panel")).toBeHidden();
    await expect(page.locator("[data-inspector-toggle]")).toHaveAttribute(
      "aria-controls",
      "preview-panel",
    );
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the tab names the document and the skip link lands in it", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-document");

    await expect(page).toHaveTitle("Kitchen Sink");

    await page.locator(".mdv-skip-link").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#preview-document")).toBeFocused();
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the dropdown and a segment keep their 44px targets", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-document");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.locator("#preview-panel")).toBeVisible();

    const metrics = await page.evaluate(() => {
      const box = (selector: string) => {
        const node = document.querySelector(selector);
        const rect = node?.getBoundingClientRect();
        return rect === undefined ? null : { height: Math.round(rect.height) };
      };
      const hitAbove = (selector: string, distance: number): string | null => {
        const node = document.querySelector(selector);
        if (node === null) return null;
        const rect = node.getBoundingClientRect();
        const found = document.elementFromPoint(rect.left + rect.width / 2, rect.top - distance);
        return found === null ? null : found.className;
      };
      return {
        dropdown: box(".mdv-dropdown__trigger"),
        segment: box(".mdv-segment"),
        segmentHit: hitAbove(".mdv-segment", 5),
      };
    });

    // A dropdown is 44px tall; a 30px segment still owns a 44px region.
    expect(metrics.dropdown?.height).toBeGreaterThanOrEqual(44);
    expect(metrics.segment?.height).toBeLessThan(44);
    expect(metrics.segmentHit).toContain("mdv-segment");
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the dropdown opens a listbox, moves by keyboard, and returns focus", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-document");
    await page.getByRole("button", { name: "Settings", exact: true }).click();

    const trigger = page.locator('[data-theme-select="light"]');
    const listbox = page.locator('[data-theme-select="light"] ~ [role="listbox"]');
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(listbox).toBeHidden();

    await trigger.focus();
    await page.keyboard.press("ArrowDown");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(listbox).toBeVisible();
    await expect(listbox).toBeFocused();

    // One row down from the selected theme, Enter chooses and closes.
    await page.keyboard.press("ArrowDown");
    await expect(listbox).toHaveAttribute("aria-activedescendant", /.+/u);
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("data-value", "light-plus");
    await expect(trigger).toContainText("Light Plus");

    // Escape closes without choosing.
    await trigger.click();
    await expect(listbox).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute("data-value", "light-plus");

    // An outside press closes the list.
    await trigger.click();
    await expect(listbox).toBeVisible();
    await page.locator(".mdv-toolbar h1").click();
    await expect(listbox).toBeHidden();
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the fence uses the code scale and the card shape", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-body pre");

    const reading = await page.evaluate(() => {
      const pre = document.querySelector(".preview-body pre");
      const code = pre?.querySelector("code");
      const inline = document.querySelector(".preview-body p code");
      const preStyle = pre === null || pre === undefined ? null : getComputedStyle(pre);
      const codeStyle = code === null || code === undefined ? null : getComputedStyle(code);
      const body = Number.parseFloat(
        getComputedStyle(document.querySelector(".preview-body") ?? document.body).fontSize,
      );
      return {
        body,
        padding: preStyle?.padding ?? "",
        radius: Number.parseFloat(preStyle?.borderTopLeftRadius ?? "0"),
        border: Number.parseFloat(preStyle?.borderTopWidth ?? "0"),
        family: codeStyle?.fontFamily ?? "",
        size: Number.parseFloat(codeStyle?.fontSize ?? "0"),
        leading: Number.parseFloat(codeStyle?.lineHeight ?? "0"),
        tab: preStyle?.tabSize ?? "",
        inlineRadius: Number.parseFloat(
          inline === null || inline === undefined
            ? "0"
            : getComputedStyle(inline).borderTopLeftRadius,
        ),
      };
    });

    // Card shape: tokens for padding and radius, one hairline.
    expect(reading.padding).toBe("12px 16px");
    expect(reading.radius).toBe(12);
    expect(reading.border).toBe(1);
    // Code type: the mono stack, 0.9em of the body, 1.5 leading, four-wide tabs.
    expect(reading.family).toContain("mono");
    expect(reading.size).toBeCloseTo(reading.body * 0.9, 1);
    expect(reading.leading).toBeCloseTo(reading.size * 1.5, 1);
    expect(reading.tab).toBe("4");
    expect(reading.inlineRadius).toBe(8);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the toolbar is the page's only h1", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector(".preview-body");

    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator(".mdv-toolbar h1")).toHaveCount(1);
    await expect(page.locator(".preview-body h1")).toHaveCount(0);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("labels are sentence case and unpunctuated", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-document");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.locator("#preview-panel")).toBeVisible();

    const labels = await page.$$eval(
      "#preview-panel :is(.mdv-inspector__group-title, .mdv-inspector__title, .mdv-field__label, legend)",
      (elements) =>
        elements.map((element) => element.textContent?.trim() ?? "").filter((text) => text !== ""),
    );
    const names = await page.$$eval(".mdv-toolbar button", (buttons) =>
      buttons.map(
        (button) => button.getAttribute("aria-label") ?? button.textContent?.trim() ?? "",
      ),
    );

    expect(labels.length).toBeGreaterThanOrEqual(6);
    expect(names.length).toBeGreaterThanOrEqual(3);
    for (const label of [...labels, ...names]) {
      expect(label, label).toMatch(/^[A-Z0-9]/u);
      expect(label, label).not.toMatch(/[.:;]$/u);
      expect(label, label).not.toBe(label.toLocaleUpperCase("en"));
    }
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a copy confirmation announces off-screen and moves nothing", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const block = page.locator("[data-block-id]:has(pre)").first();
    await block.scrollIntoViewIfNeeded();
    await block.hover();

    const measure = (): Promise<{
      toolbar: number;
      document: number;
      status: { width: number; height: number; clip: string } | null;
    }> =>
      page.evaluate(() => {
        const toolbar = document.querySelector(".mdv-toolbar")?.getBoundingClientRect();
        const documentTop = document.querySelector("#preview-document")?.getBoundingClientRect();
        const status = document.querySelector(".preview-status");
        return {
          toolbar: toolbar?.height ?? 0,
          document: documentTop?.top ?? 0,
          status:
            status === null
              ? null
              : {
                  width: status.getBoundingClientRect().width,
                  height: status.getBoundingClientRect().height,
                  clip: getComputedStyle(status).clipPath,
                },
        };
      });

    const before = await measure();
    await block.locator("[data-mdv-copy-code]").click();
    await expect(block.locator("[data-mdv-copy-code]")).toHaveAttribute("data-mdv-state", "copied");
    await expect(page.locator(".preview-status")).toHaveText("Copied code");

    const after = await measure();
    // The confirmation is announced, never painted, so the bar keeps its height.
    expect(after.toolbar).toBe(before.toolbar);
    expect(after.document).toBe(before.document);
    expect(after.status).not.toBeNull();
    expect(after.status?.width).toBeLessThanOrEqual(1);
    expect(after.status?.height).toBeLessThanOrEqual(1);
    expect(after.status?.clip).not.toBe("none");
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the appearance toggle turns one glyph into the other in place", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".mdv-mode-icon");

    const read = (): Promise<{
      wrapper: string | null;
      sun: string;
      moon: string;
      sunTransform: string;
      duration: string;
      button: { width: number; height: number };
    }> =>
      page.evaluate(() => {
        const sun = document.querySelector('[data-mode-glyph="sun"]');
        const moon = document.querySelector('[data-mode-glyph="moon"]');
        const button = document.querySelector(".mdv-mode-icon")?.closest("button");
        const rect = button?.getBoundingClientRect();
        return {
          wrapper: document.querySelector(".mdv-mode-icon")?.getAttribute("data-mode-icon") ?? null,
          sun: sun === null ? "" : getComputedStyle(sun).opacity,
          moon: moon === null ? "" : getComputedStyle(moon).opacity,
          sunTransform: sun === null ? "" : getComputedStyle(sun).transform,
          duration: sun === null ? "" : getComputedStyle(sun).transitionDuration,
          button: { width: rect?.width ?? 0, height: rect?.height ?? 0 },
        };
      });

    const light = await read();
    expect(light.wrapper).toBe("sun");
    expect(light).toMatchObject({ sun: "1", moon: "0" });
    expect(light.duration).not.toBe("0s");

    await page.getByRole("button", { name: "Dark mode" }).click();
    await expect.poll(async () => (await read()).wrapper).toBe("moon");
    const dark = await read();
    await expect.poll(async () => (await read()).sun).toBe("0");
    expect((await read()).moon).toBe("1");
    // The outgoing glyph turns away; the incoming one lands upright.
    expect(dark.sunTransform).not.toBe("none");
    expect(dark.button).toEqual(light.button);

    // No motion means an instant exchange, not a slower one.
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect((await read()).duration).toBe("0s");
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a failed copy shows an alert glyph in the chip, not a line at the top", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  // A refused write: the clipboard API rejects, as it does without permission.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
  });

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const block = page.locator("[data-block-id]:has(pre)").first();
    await block.scrollIntoViewIfNeeded();
    await block.hover();
    const control = block.locator("[data-mdv-copy-code]");
    const toolbar = await page
      .locator(".mdv-toolbar")
      .evaluate((element) => element.getBoundingClientRect().height);

    await control.click();
    await expect(control).toHaveAttribute("data-mdv-state", "failed");

    // The chip shows the alert; the copy glyph steps aside. Shape, not colour alone.
    const glyphs = await control.evaluate((element) => ({
      copy: getComputedStyle(element.querySelector('[data-mdv-icon="copy"]')!).display,
      alert: getComputedStyle(element.querySelector('[data-mdv-icon="alert"]')!).display,
    }));
    expect(glyphs.copy).toBe("none");
    expect(glyphs.alert).not.toBe("none");
    await expect(page.locator(".preview-status")).toHaveText("Copy failed");
    expect(
      await page
        .locator(".mdv-toolbar")
        .evaluate((element) => element.getBoundingClientRect().height),
    ).toBe(toolbar);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("hover is colour and stops under reduced motion", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".mdv-toolbar .mdv-button--icon");

    const duration = (): Promise<string> =>
      page
        .locator(".mdv-toolbar .mdv-button--icon")
        .first()
        .evaluate((element) => getComputedStyle(element).transitionDuration);

    expect(await duration()).not.toBe("0s");

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await duration()).toBe("0s");

    const block = page.locator("[data-block-id]:has(pre)").first();
    await block.scrollIntoViewIfNeeded();
    await block.hover();
    await block.locator("[data-mdv-copy-code]").click();
    const animation = await block
      .locator('[data-mdv-icon="check"]')
      .evaluate((element) => getComputedStyle(element).animationName);
    expect(animation).toBe("none");
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the document copy control is a 32px secondary chip with a 44px target", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const block = page.locator("[data-block-id]:has(pre)").first();
    await block.scrollIntoViewIfNeeded();
    await block.hover();
    const control = block.locator("[data-mdv-copy-code]");
    await expect(control).toBeVisible();

    const chip = await control.evaluate((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const fence = element.closest("[data-block-id]")?.querySelector("pre");
      const glyph = element.querySelector('svg[data-mdv-icon="copy"]');
      const probe = (dx: number, dy: number): boolean => {
        const found = document.elementFromPoint(rect.left + dx, rect.top + dy);
        return found !== null && (found === element || element.contains(found));
      };
      return {
        width: rect.width,
        height: rect.height,
        radius: style.borderTopLeftRadius,
        border: Number.parseFloat(style.borderTopWidth),
        background: style.backgroundColor,
        fence: fence === null || fence === undefined ? "" : getComputedStyle(fence).backgroundColor,
        glyphFill: glyph?.getAttribute("fill"),
        glyphStroke: glyph?.getAttribute("stroke"),
        hit: {
          above: probe(rect.width / 2, -5),
          below: probe(rect.width / 2, rect.height + 5),
          left: probe(-5, rect.height / 2),
          right: probe(rect.width + 5, rect.height / 2),
        },
      };
    });

    // One chip shape in the system: 32px paint, 8px corner, a real hairline.
    expect(chip.width).toBe(32);
    expect(chip.height).toBe(32);
    expect(chip.radius).toBe("8px");
    expect(chip.border).toBe(1);
    expect(chip.background).not.toBe("rgba(0, 0, 0, 0)");
    // The chip owns its surface, so it stays legible over any code theme.
    expect(chip.background).not.toBe(chip.fence);
    // One stroke weight: the glyph is drawn, not filled.
    expect(chip.glyphFill).toBe("none");
    expect(chip.glyphStroke).toBe("currentColor");
    // The 44px region survives the hairline.
    expect(chip.hit).toEqual({ above: true, below: true, left: true, right: true });
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("icon hit regions stay 44px and never overlap", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".mdv-toolbar .mdv-button--icon");

    const buttons = page.locator(".mdv-toolbar .mdv-button--icon");
    const boxes = await buttons.evaluateAll((elements) =>
      elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
      }),
    );
    expect(boxes.length).toBeGreaterThanOrEqual(3);

    // The 32px paint plus the 6px ::after on each side makes a 44px target.
    const EXPAND = 6;
    for (const [index, box] of boxes.entries()) {
      const paint = box.right - box.left;
      expect(paint).toBeGreaterThanOrEqual(32);
      expect(paint + EXPAND * 2).toBeGreaterThanOrEqual(44);

      const probes = [
        { x: (box.left + box.right) / 2, y: box.top - 5 },
        { x: (box.left + box.right) / 2, y: box.bottom + 5 },
        { x: box.left - 5, y: (box.top + box.bottom) / 2 },
        { x: box.right + 5, y: (box.top + box.bottom) / 2 },
      ];
      for (const probe of probes) {
        const hit = await page.evaluate(
          (point) => {
            const found = document.elementFromPoint(point.x, point.y);
            const target = document.querySelectorAll(".mdv-toolbar .mdv-button--icon")[point.index];
            return (
              found !== null && target !== undefined && (found === target || target.contains(found))
            );
          },
          { ...probe, index },
        );
        expect(hit, `button ${String(index)} at ${String(probe.x)},${String(probe.y)}`).toBe(true);
      }
    }

    for (let first = 0; first < boxes.length; first += 1) {
      for (let second = first + 1; second < boxes.length; second += 1) {
        const a = boxes[first];
        const b = boxes[second];
        if (a === undefined || b === undefined) continue;
        const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        const regionsMeet = across <= -EXPAND * 2 || down <= -EXPAND * 2;
        expect(regionsMeet, `buttons ${String(first)} and ${String(second)} overlap`).toBe(true);
      }
    }
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the fence has an edge and the table starts at the prose edge", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-body pre");

    const reading = await page.evaluate(() => {
      const fence = document.querySelector(".preview-body pre");
      const table = document.querySelector(".preview-body table");
      const paragraph = document.querySelector(".preview-body p");
      const probe = document.createElement("div");
      probe.style.backgroundColor = "var(--color-surface)";
      document.body.append(probe);
      const surface = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const style = fence === null ? null : getComputedStyle(fence);
      return {
        border: style === null ? 0 : Number.parseFloat(style.borderTopWidth),
        borderColour: style?.borderTopColor ?? "",
        radius: style === null ? 0 : Number.parseFloat(style.borderTopLeftRadius),
        surface,
        table: table?.getBoundingClientRect().left ?? 0,
        paragraph: paragraph?.getBoundingClientRect().left ?? 0,
      };
    });

    // A fence on the same value as the page needs an edge to read as a block.
    expect(reading.border).toBeGreaterThanOrEqual(1);
    expect(reading.borderColour).not.toBe("rgba(0, 0, 0, 0)");
    expect(reading.radius).toBeCloseTo(12, 0);
    expect(reading.surface).not.toBe("");
    // A shrink-wrapped table aligns with the prose, not with its centre.
    expect(reading.table).toBeGreaterThan(0);
    expect(Math.abs(reading.table - reading.paragraph)).toBeLessThanOrEqual(1);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the outline rail sits expanded in the gutter and lands the section", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(server.url);
    const nav = page.getByRole("navigation", { name: "On this page" });
    await nav.waitFor();

    // Expanded at rest: 224px, one 44px row per section, labels already showing.
    await expect(nav).toHaveCSS("width", "224px");
    // Chrome, not content: the rail is never inside main, so the preview's
    // reading surface and an exported document compare equal.
    expect(await page.evaluate(() => document.querySelector("main .mdv-toc") === null)).toBe(true);
    const rows = await nav
      .getByRole("link")
      .evaluateAll((links) => links.map((link) => link.getBoundingClientRect().height));
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(Math.min(...rows)).toBeGreaterThanOrEqual(44);
    await expect(nav.getByRole("link", { name: "Lists" })).toBeVisible();

    // One tab stop for the whole rail: a roving tabindex, moved by the arrows.
    // At rest it sits on the reading line, which at the top is the title row.
    const tabbable = (): Promise<readonly (string | null)[]> =>
      nav
        .getByRole("link")
        .evaluateAll((links) =>
          links
            .filter((link) => link.getAttribute("tabindex") !== "-1")
            .map((link) => link.getAttribute("aria-label")),
        );
    const readingLine = await page
      .locator('.mdv-toc__link[aria-current="location"]')
      .getAttribute("aria-label");
    expect(await tabbable(), "the tab stop follows the reading line").toEqual([readingLine]);

    await nav.getByRole("link", { name: "Lists" }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(nav.getByRole("link", { name: "Table" })).toBeFocused();
    expect(await tabbable()).toEqual(["Table"]);

    await page.keyboard.press("End");
    await expect(nav.getByRole("link").last()).toBeFocused();

    await page.keyboard.press("Home");
    await expect(nav.getByRole("link").first()).toBeFocused();

    // Tab leaves the rail in one press, not one per heading.
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement?.closest(".mdv-toc") === null)).toBe(
      true,
    );

    // The card stays in the gutter: its right edge clears the prose by a space step.
    const gap = await page.evaluate(() => {
      const rail = document.querySelector(".mdv-toc")?.getBoundingClientRect();
      const prose = document.querySelector(".preview-body p")?.getBoundingClientRect();
      return (prose?.left ?? 0) - (rail?.right ?? 0);
    });
    expect(gap).toBeGreaterThanOrEqual(16);

    // One shape at rest: hover and focus leave the width and the tick inset alone.
    const tickLeft = (): Promise<number> =>
      page
        .locator(".mdv-toc__tick")
        .first()
        .evaluate((tick) => tick.getBoundingClientRect().left);
    const before = await tickLeft();
    await nav.hover();
    await expect(nav).toHaveCSS("width", "224px");
    expect(await tickLeft()).toBeCloseTo(before, 1);
    await nav.getByRole("link", { name: "Lists" }).focus();
    expect(await tickLeft()).toBeCloseTo(before, 1);

    await nav.getByRole("link", { name: "Lists" }).click();

    await expect.poll(() => page.evaluate(() => location.hash)).toBe("#lists");

    // The jump is smooth, so the landing is measured once the scroll settles.
    const clearOfToolbar = () =>
      page.evaluate(() => {
        const toolbar = document.querySelector(".mdv-toolbar")?.getBoundingClientRect();
        const heading = document.getElementById("lists")?.getBoundingClientRect();
        return (heading?.top ?? 0) - (toolbar?.bottom ?? 0);
      });
    await expect.poll(clearOfToolbar).toBeLessThanOrEqual(24);
    expect(await clearOfToolbar()).toBeGreaterThan(0);

    const current = page.locator('.mdv-toc__link[aria-label="Lists"]');
    await expect(current).toHaveAttribute("aria-current", "location");
    // The active row paints its whole 44px target, not just the 12px tick.
    const active = await current.evaluate((row) => ({
      background: getComputedStyle(row).backgroundColor,
      height: row.getBoundingClientRect().height,
    }));
    expect(active.background).not.toBe("rgba(0, 0, 0, 0)");
    expect(active.height).toBeGreaterThanOrEqual(44);

    // Under 72rem the frame starts too close: the expanded rail would cover the prose.
    await page.setViewportSize({ width: 1100, height: 900 });
    await expect(nav).toBeHidden();
    await page.setViewportSize({ width: 1200, height: 900 });
    await expect(nav).toBeVisible();
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the rail owns a leading gutter, so no wide block passes under it", async ({ page }) => {
  // A 1200px session is wider than the room beside the rail at 72rem: the frame
  // must centre in what remains, never slide under the rail.
  const server = await startEditorPage({
    configuration: [{ key: "preview.width", value: "1200px", source: "setup:preview.width" }],
    document: {
      path: join(tmpdir(), "rail-gutter.md"),
      text: "# Guide\n\n## First\n\n```js\nconst measure = 1;\n```\n\n## Second\n\nText.\n",
    },
  });

  try {
    await page.setViewportSize({ width: 1152, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".mdv-toc__link");

    const geometry = await page.evaluate(() => {
      const rail = document.querySelector(".mdv-toc")?.getBoundingClientRect();
      const frame = document.querySelector(".preview-document")?.getBoundingClientRect();
      const fence = document.querySelector(".preview-body pre")?.getBoundingClientRect();
      return {
        railRight: Math.round(rail?.right ?? 0),
        frameLeft: Math.round(frame?.left ?? 0),
        fenceLeft: Math.round(fence?.left ?? 0),
        frameWidth: Math.round(frame?.width ?? 0),
      };
    });

    // A space step of clearance, for the frame and for the widest block in it.
    expect(geometry.railRight).toBe(232);
    expect(geometry.frameLeft).toBeGreaterThanOrEqual(geometry.railRight + 8);
    expect(geometry.fenceLeft).toBeGreaterThanOrEqual(geometry.railRight + 8);
    // The frame gives way to the gutter rather than covering the 40rem prose.
    expect(geometry.frameWidth).toBeLessThan(1200);

    // A window with room keeps the session width and still clears the rail.
    await page.setViewportSize({ width: 1600, height: 900 });
    await expect
      .poll(() =>
        page.evaluate(() =>
          Math.round(
            document.querySelector(".preview-document")?.getBoundingClientRect().width ?? 0,
          ),
        ),
      )
      .toBe(1200);
    expect(
      await page.evaluate(() => {
        const rail = document.querySelector(".mdv-toc")?.getBoundingClientRect();
        const frame = document.querySelector(".preview-document")?.getBoundingClientRect();
        return Math.round((frame?.left ?? 0) - (rail?.right ?? 0));
      }),
    ).toBeGreaterThanOrEqual(8);
  } finally {
    await server.stop();
  }
});

test("a panel that loads open takes focus on Close and leaves the page interactive", async ({
  page,
}) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 600, height: 900 });
    // The stored choice is what the toolbar writes; a reload must honour it.
    await page.addInitScript(() => {
      try {
        sessionStorage.setItem("preview-chrome", "settings");
      } catch {
        // No origin yet: the next document runs this script again.
      }
    });
    await page.goto(server.url);

    await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "open");
    await expect(page.locator("#preview-panel .mdv-inspector__close")).toBeFocused();
    // The card is an overlay, not a modal: the bar stays available.
    await expect(page.locator(".mdv-toolbar")).not.toHaveAttribute("inert", /.*/u);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a document without a rail keeps the whole width", async ({ page }) => {
  // The gutter is the rail's, not the breakpoint's: with fewer than two
  // headings the rail renders nothing, so the frame must stay centred.
  const server = await startEditorPage({
    document: {
      path: join(tmpdir(), "single-heading.md"),
      text: "# Only one heading\n\nOne paragraph, so no outline row.\n",
    },
  });

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-body");

    await expect(page.locator(".mdv-toc")).toHaveCount(0);
    const geometry = await page.evaluate(() => {
      const main = document.querySelector(".preview-main");
      const frame = document.querySelector(".preview-document")?.getBoundingClientRect();
      return {
        padStart: main === null ? null : getComputedStyle(main).paddingInlineStart,
        left: Math.round(frame?.left ?? 0),
        right: Math.round(frame?.right ?? 0),
        viewport: window.innerWidth,
      };
    });

    // The content gutter alone, so the two margins match.
    expect(geometry.padStart).toBe("48px");
    expect(Math.abs(geometry.left - (geometry.viewport - geometry.right))).toBeLessThanOrEqual(1);
  } finally {
    await server.stop();
  }
});

test("opening the panel moves nothing behind it", async ({ page }) => {
  const server = await startEditorPage({
    document: {
      path: join(tmpdir(), "rail-measure.md"),
      text: "# Guide\n\n## First\n\nA paragraph long enough to measure the reading column.\n\n## Second\n\nText.\n",
    },
  });

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".preview-body p");

    const geometryOf = (): Promise<{
      frame: Box;
      rail: Box;
      paragraph: Box;
      position: string;
    }> =>
      page.evaluate(() => {
        const box = (selector: string) => {
          const rect = document.querySelector(selector)?.getBoundingClientRect();
          return rect === undefined
            ? null
            : {
                left: Math.round(rect.left),
                top: Math.round(rect.top),
                width: Math.round(rect.width),
                height: Math.round(rect.height),
              };
        };
        const panel = document.querySelector("#preview-panel");
        return {
          frame: box(".preview-document"),
          rail: box(".mdv-toc"),
          paragraph: box(".preview-body p"),
          position: panel === null ? "" : getComputedStyle(panel).position,
        };
      });

    const closed = await geometryOf();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "open");
    const open = await geometryOf();

    console.log(
      `panel ${open.position}; frame ${JSON.stringify(closed.frame)}; paragraph ${JSON.stringify(closed.paragraph)}`,
    );
    // The card is fixed, so every box behind it keeps its exact geometry: the
    // rail stays, the frame stays, and the prose keeps the 48rem column.
    expect(open.position).toBe("fixed");
    expect(open.frame).toEqual(closed.frame);
    expect(open.rail).toEqual(closed.rail);
    expect(open.paragraph).toEqual(closed.paragraph);
    expect(closed.paragraph?.width).toBe(768);
  } finally {
    await server.stop();
  }
});

test("Tab past the panel's last stop leaves it and dismisses the card", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  const stops = page.locator(
    '#preview-panel a[href], #preview-panel button:not([disabled]), #preview-panel input:not([disabled]), #preview-panel select:not([disabled]), #preview-panel textarea:not([disabled]), #preview-panel [tabindex]:not([tabindex="-1"])',
  );

  try {
    await page.setViewportSize({ width: 600, height: 900 });
    await page.goto(server.url);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await expect(page.locator("#preview-panel")).toHaveAttribute("data-state", "open");

    // The card is not modal, so Tab leaves it; focus stays where the browser
    // put it and the card closes behind the user.
    await stops.last().focus();
    await page.keyboard.press("Tab");
    await expect(page.locator("#preview-panel")).toBeHidden();
    expect(
      await page.evaluate(() => document.activeElement?.closest("#preview-panel") !== null),
    ).toBe(false);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a pressed toolbar toggle paints a ring, not only a tint", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(server.url);
    await page.waitForSelector(".mdv-toolbar .mdv-button--icon");

    const toggle = page.getByRole("button", { name: "Line numbers", exact: true });
    const ring = (): Promise<{ width: number; colour: string; paint: number }> =>
      toggle.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          width: Number.parseFloat(style.borderTopWidth),
          colour: style.borderTopColor,
          paint: element.getBoundingClientRect().width,
        };
      });

    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    const off = await ring();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    const on = await ring();

    // The ring is a shape: the outline exists only while the toggle is on.
    expect(off.width).toBe(1);
    expect(off.colour).toBe("rgba(0, 0, 0, 0)");
    expect(on.width).toBe(1);
    expect(on.colour).not.toBe("rgba(0, 0, 0, 0)");
    // The paint and the 44px region survive the border.
    expect(off.paint).toBe(32);
    expect(on.paint).toBe(32);
    const hit = await page.evaluate(() => {
      const button = document.querySelector('button[aria-label="Line numbers"]');
      if (button === null) return false;
      const box = button.getBoundingClientRect();
      const found = document.elementFromPoint(box.left + box.width / 2, box.top - 5);
      return found !== null && (found === button || button.contains(found));
    });
    expect(hit).toBe(true);

    // System colours paint the rest-state border too, so the pressed state
    // keeps a heavier ring rather than resting on the hue alone.
    await page.emulateMedia({ forcedColors: "active" });
    const restBorder = (): Promise<number> =>
      page
        .getByRole("button", { name: "Settings", exact: true })
        .evaluate((element) => Number.parseFloat(getComputedStyle(element).borderTopWidth));
    await expect.poll(async () => (await ring()).width).toBe(2);
    expect(await restBorder()).toBe(1);
    expect((await ring()).paint).toBe(32);
  } finally {
    await server.stop();
    copy.stop();
  }
});
