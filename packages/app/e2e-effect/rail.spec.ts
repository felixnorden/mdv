// @effect-diagnostics asyncFunction:off
/**
 * The outline rail on both arms in one run: two rows paint today's nav with the
 * same eyebrow, rows and levels, exactly one roving tab stop, the arrows,
 * Home and End moving focus inside it, Enter landing the heading under the
 * sticky toolbar, and the reading line's `aria-current` agreeing after a
 * scroll. A one-heading document paints no rail on either page.
 *
 * Outside `bun run check`, like the frame spec: it needs a built artifact.
 */
import { expect, test, type Page } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";

const portedUrl = (base: string): string => new URL("effect/index.html?arm=effect", base).href;
const todayUrl = (base: string): string => new URL("index.html", base).href;

type Row = {
  readonly href: string | null;
  readonly label: string | null;
  readonly level: string | null;
  readonly tabindex: string | null;
  readonly current: string | null;
};

type RailFacts = {
  readonly label: string | null;
  readonly eyebrow: string | null;
  readonly rows: readonly Row[];
  readonly shell: string | null;
};

/** The rail's painted facts, read from the page once its rows exist. */
const railFactsOf = async (target: Page, url: string): Promise<RailFacts> => {
  await target.setViewportSize({ width: 1440, height: 900 });
  await target.goto(url);
  await target.waitForSelector(".mdv-toc");
  // The reading line is a measurement, so both arms have to have marked it.
  await expect(target.locator('.mdv-toc__link[aria-current="location"]')).toHaveCount(1);

  return target.evaluate(() => {
    const nav = document.querySelector(".mdv-toc");
    const rows = [...(nav?.querySelectorAll(".mdv-toc__link") ?? [])];
    return {
      label: nav?.getAttribute("aria-label") ?? null,
      eyebrow: nav?.querySelector(".mdv-toc__title")?.textContent ?? null,
      rows: rows.map((row) => ({
        href: row.getAttribute("href"),
        label: row.getAttribute("aria-label"),
        level: row.getAttribute("data-level"),
        tabindex: row.getAttribute("tabindex"),
        current: row.getAttribute("aria-current"),
      })),
      shell: document.querySelector(".preview-shell")?.getAttribute("data-outline") ?? null,
    };
  });
};

/** Only what a reader sees of each row, without which one holds the tab stop. */
const structureOf = (facts: RailFacts): readonly string[] =>
  facts.rows.map((row) => `${row.href ?? ""}|${row.label ?? ""}|${row.level ?? ""}`);

/** How a page names the focused element: the row's own label, or its place. */
const focusedLabel = (target: Page): Promise<string | null> =>
  target.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? null);

test("the outline rail matches today's page, key for key", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  const today = await page.context().newPage();

  try {
    const ported = await railFactsOf(page, portedUrl(server.url));
    const react = await railFactsOf(today, todayUrl(server.url));

    // Both arms paint the same rail, with two or more rows.
    expect(ported.rows.length).toBeGreaterThanOrEqual(2);
    expect(ported.rows.length).toBe(react.rows.length);
    expect(ported.label).toBe(react.label);
    expect(ported.label).toBe("On this page");
    expect(ported.eyebrow).toBe(react.eyebrow);
    expect(ported.eyebrow).toBe("On this page");
    expect(structureOf(ported)).toEqual(structureOf(react));

    // Exactly one row is tabbable, and it is the same row on both pages.
    const tabStops = (facts: RailFacts): readonly (string | null)[] =>
      facts.rows.filter((row) => row.tabindex !== "-1").map((row) => row.label);
    expect(tabStops(ported)).toHaveLength(1);
    expect(tabStops(react)).toHaveLength(1);
    expect(tabStops(ported)).toEqual(tabStops(react));
    // The shell's gutter is the rail's, on both pages.
    expect(ported.shell).toBe(react.shell);
    expect(react.shell).toBe("on");

    // Tab enters the rail once: from the last toolbar control focus lands on
    // its one stop, and the next Tab leaves the rail. This fixture's page is
    // served with no session, so the toolbar's last control is Settings: the
    // export trigger exists only while a session reports a destination.
    for (const target of [page, today]) {
      await target.getByRole("button", { name: "Settings", exact: true }).focus();
      await target.keyboard.press("Tab");
      expect(
        await target.evaluate(() => document.activeElement?.closest(".mdv-toc") !== null),
        "Tab lands in the rail",
      ).toBe(true);
      await target.keyboard.press("Tab");
      expect(
        await target.evaluate(() => document.activeElement?.closest(".mdv-toc") === null),
        "the rail costs one Tab, not one per row",
      ).toBe(true);
    }

    // The arrows move inside the rail, and Home and End land the ends.
    for (const target of [page, today]) {
      const rows = target.locator(".mdv-toc__link");
      const last = await rows.last().getAttribute("aria-label");
      await rows.first().focus();
      await target.keyboard.press("ArrowDown");
      await expect(rows.nth(1)).toBeFocused();
      await target.keyboard.press("End");
      await expect(rows.last()).toBeFocused();
      expect(await focusedLabel(target)).toBe(last);
      await target.keyboard.press("Home");
      await expect(rows.first()).toBeFocused();
    }

    // Enter lands the heading under the sticky toolbar and moves the hash.
    const clearOfToolbar = (target: Page) =>
      target.evaluate(() => {
        const toolbar = document.querySelector(".mdv-toolbar")?.getBoundingClientRect();
        const heading = document.getElementById("lists")?.getBoundingClientRect();
        return (heading?.top ?? 0) - (toolbar?.bottom ?? 0);
      });
    for (const target of [page, today]) {
      await target.locator('.mdv-toc__link[aria-label="Lists"]').focus();
      await target.keyboard.press("Enter");
      await expect.poll(() => target.evaluate(() => location.hash)).toBe("#lists");
      await expect.poll(() => clearOfToolbar(target)).toBeLessThanOrEqual(24);
      expect(await clearOfToolbar(target)).toBeGreaterThan(0);
    }

    // A scroll to the middle marks the same section on both pages, and not the
    // first one: the reading line moved.
    for (const target of [page, today]) {
      await target.evaluate(() =>
        window.scrollTo(0, Math.round(document.documentElement.scrollHeight / 2)),
      );
    }
    const currentLabel = (target: Page): Promise<string | null> =>
      target.locator('.mdv-toc__link[aria-current="location"]').getAttribute("aria-label");

    await expect
      .poll(async () => {
        const [portedLabel, reactLabel] = [await currentLabel(page), await currentLabel(today)];
        return portedLabel === reactLabel && portedLabel !== "Kitchen Sink" ? portedLabel : null;
      })
      .not.toBeNull();
  } finally {
    await today.close();
    await server.stop();
    copy.stop();
  }
});

test("a one-heading document paints no rail on either page", async ({ page }) => {
  // `wide-fence.md` has its one h1 and nothing above level 2, so the outline has
  // one row and the rail stays out of the page.
  const copy = copyFixture("fixtures/wide-fence.md");
  const server = await startPreview(copy.file);
  const today = await page.context().newPage();

  try {
    for (const [target, url] of [
      [page, portedUrl(server.url)],
      [today, todayUrl(server.url)],
    ] as const) {
      await target.setViewportSize({ width: 1440, height: 900 });
      await target.goto(url);
      await target.waitForSelector("#preview-document [data-block-id]", { state: "attached" });
      await expect(target.locator(".mdv-toc")).toHaveCount(0);
      await expect(target.locator(".preview-shell")).not.toHaveAttribute("data-outline", "on");
    }
  } finally {
    await today.close();
    await server.stop();
    copy.stop();
  }
});
