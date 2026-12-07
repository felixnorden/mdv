// @effect-diagnostics asyncFunction:off
/**
 * The toolbar's controls on the ported page: the four triggers' accessible
 * names, the two disclosures, and the two toggles that change the page.
 *
 * The Appearance group's two dropdowns are read on both arms in the same run:
 * the same labels, the same measured placement, the same page theme and code
 * sheet after the same keys, and the same focus destination on Escape.
 *
 * The issues trigger is absent here because this fixture expands every mention,
 * so the page has no reason to show it; `chrome.test.ts` compares that state
 * against React's own markup. The panels themselves land with their slices.
 *
 * Outside `bun run check`, like the frame spec: it needs a built artifact.
 */
import { expect, test, type Page } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";
import { PAGE_THEME_LIGHT_KEY } from "../src/client/page-theme.ts";

const portedUrl = (base: string): string => new URL("effect/index.html?arm=effect", base).href;

test("the toolbar carries today's controls, and the toggles act on the page", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(portedUrl(server.url));
    await page.waitForSelector(".preview-title", { state: "attached" });

    const actions = page.locator(".mdv-toolbar__actions");
    await expect(actions.locator("[aria-pressed]")).toHaveCount(2);
    await expect(actions.getByRole("button", { name: "Dark mode" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(actions.getByRole("button", { name: "Line numbers" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    // The settings trigger is a disclosure: it names the panel it opens.
    const settings = actions.getByRole("button", { name: "Settings" });
    await expect(settings).toHaveAttribute("aria-controls", "preview-panel");
    await expect(settings).toHaveAttribute("aria-expanded", "false");
    // This fixture names every mention, so the issues trigger is absent.
    await expect(actions.getByRole("button", { name: /^Issues/u })).toHaveCount(0);

    // The scheme toggle states which appearance is on, and the title names the
    // one it switches to; both exchange in place.
    const mode = actions.getByRole("button", { name: "Dark mode" });
    await expect(mode).toHaveAttribute("title", "Use dark appearance");
    await mode.click();
    await expect(mode).toHaveAttribute("aria-pressed", "true");
    await expect(mode).toHaveAttribute("title", "Use light appearance");
    await expect(mode.locator("[data-mode-icon]")).toHaveAttribute("data-mode-icon", "moon");

    // The toggle paints the page, not just itself: the root carries the scheme
    // and the other slot's name, and the choice is remembered for the reload.
    // The toggle is already dark here. Flipping back paints the light slot and
    // remembers the choice; flipping again returns every attribute to where the
    // dark pass left it.
    const root = page.locator("html");
    const darkTheme = await root.getAttribute("data-theme");
    await expect(root).toHaveAttribute("data-color-mode", "dark");
    await mode.click();
    await expect(root).toHaveAttribute("data-color-mode", "light");
    const lightTheme = await root.getAttribute("data-theme");
    expect(lightTheme).not.toBe(darkTheme);
    expect(await page.evaluate(() => window.sessionStorage.getItem("preview-color-mode"))).toBe(
      "light",
    );
    await mode.click();
    await expect(root).toHaveAttribute("data-color-mode", "dark");
    expect(await root.getAttribute("data-theme")).toBe(darkTheme);

    // Line numbers move the sheet's own attribute on the reading surface.
    const numbers = actions.getByRole("button", { name: "Line numbers" });
    await expect(page.locator("#preview-document")).not.toHaveAttribute("data-line-numbers");
    await numbers.click();
    await expect(numbers).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#preview-document")).toHaveAttribute("data-line-numbers", "on");
    await numbers.click();
    await expect(page.locator("#preview-document")).not.toHaveAttribute("data-line-numbers");
    // The second press turned it back off, and the stored flag says so.
    expect(await page.evaluate(() => window.sessionStorage.getItem("preview-line-numbers"))).toBe(
      "off",
    );

    // Today's page writes the same attribute from the same preference, so the
    // spelling is compared, not described. The debt this closes was priced on
    // the attribute being absent; a positive parity reading replaces it.
    const today = await page.context().newPage();
    await today.goto(new URL("index.html", server.url).href);
    await today.waitForSelector(".preview-title", { state: "attached" });
    await today.getByRole("button", { name: "Line numbers" }).click();
    await today.waitForSelector("#preview-document[data-line-numbers]", { state: "attached" });
    const todayValue = await today.locator("#preview-document").getAttribute("data-line-numbers");
    await today.close();
    expect(todayValue).toBe("on");
    await numbers.click();
    await expect(page.locator("#preview-document")).toHaveAttribute(
      "data-line-numbers",
      todayValue ?? "",
    );

    // The settings trigger opens the panel: a dialog, named by its own heading,
    // with the close control a keyboard reader lands on first.
    const panel = page.locator("#preview-panel");
    await expect(panel).toBeHidden();
    await settings.click();
    await expect(settings).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".preview-shell")).toHaveAttribute("data-inspector", "open");
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute("data-state", "open");
    await expect(panel).toHaveAttribute("role", "dialog");
    const namedBy = await panel.getAttribute("aria-labelledby");
    expect(namedBy).toBeTruthy();
    await expect(page.locator(`#${namedBy ?? ""}`)).toHaveText("Settings");

    // The Reading group is two pressed axes of three segments each, and a press
    // moves the root's width and remembers it.
    const axes = panel.locator("[data-preset-axis]");
    await expect(axes).toHaveCount(2);
    await expect(panel.locator(".mdv-segment")).toHaveCount(6);
    await expect(panel.locator('.mdv-segment[aria-pressed="true"]')).toHaveCount(2);
    const width = panel.locator('[data-preset-axis="width"] [aria-label="Wide"]');
    await width.click();
    await expect(width).toHaveAttribute("aria-pressed", "true");
    await expect(root).toHaveAttribute("data-width", "wide");
    expect(await page.evaluate(() => window.sessionStorage.getItem("preview-width"))).toBe("wide");

    // The close control closes it, and the panel stays in the DOM, hidden.
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toBeHidden();
    await expect(settings).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".preview-shell")).toHaveAttribute("data-inspector", "closed");
  } finally {
    await server.stop();
    copy.stop();
  }
});

/** One page's trigger and its list, by the same selectors on both arms. */
type Dropdown = {
  readonly trigger: ReturnType<Page["locator"]>;
  readonly list: ReturnType<Page["locator"]>;
};

const dropdownOf = (page: Page, selector: string): Dropdown => ({
  trigger: page.locator(selector),
  list: page.locator(`${selector} ~ [role="listbox"]`),
});

test("the Appearance group's two lists match today's page", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  const today = await page.context().newPage();

  try {
    await page.goto(portedUrl(server.url));
    await page.waitForSelector(".preview-title", { state: "attached" });
    await today.goto(new URL("index.html", server.url).href);
    await today.waitForSelector(".preview-title", { state: "attached" });

    const openPanel = async (target: Page): Promise<void> => {
      await target.getByRole("button", { name: "Settings", exact: true }).click();
      await expect(target.locator("#preview-panel")).toBeVisible();
    };

    // Both lists exist, with today's names and today's hooks, on both arms.
    for (const target of [page, today]) {
      await openPanel(target);
      const panel = target.locator("#preview-panel");
      await expect(panel.getByRole("button", { name: "Page theme", exact: true })).toHaveCount(1);
      await expect(panel.getByRole("button", { name: "Code theme", exact: true })).toHaveCount(1);
      await expect(panel.locator(".mdv-dropdown")).toHaveCount(2);
      await expect(target.locator('[data-page-theme-select="light"]')).toHaveCount(1);
      await expect(target.locator('[data-theme-select="light"]')).toHaveCount(1);
    }

    // Open a list from its trigger on both arms: it is placed at the trigger's
    // own rect, and the two pages place it at the same numbers.
    const place = async (
      target: Page,
      selector: string,
    ): Promise<{ top: number; left: number; width: number }> => {
      const { trigger, list } = dropdownOf(target, selector);
      await trigger.focus();
      await target.keyboard.press("ArrowDown");
      await expect(list).toBeVisible();
      await expect(list).toBeFocused();
      const raw = (await target.evaluate((chosen) => {
        const node = document.querySelector(chosen);
        const popup = node?.parentElement?.querySelector('[role="listbox"]');
        const rect = node?.getBoundingClientRect();
        return {
          style: popup?.getAttribute("style") ?? "",
          bottom: rect?.bottom ?? 0,
          left: rect?.left ?? 0,
          width: rect?.width ?? 0,
        };
      }, selector)) as { style: string; bottom: number; left: number; width: number };
      const read = (name: string): number => {
        const match = new RegExp(`(?:^|;)\\s*${name}:\\s*(-?[\\d.]+)px`, "u").exec(raw.style);
        return Number(match?.[1]);
      };
      const placement = { top: read("top"), left: read("left"), width: read("width") };
      expect(placement.top).toBeCloseTo(raw.bottom + 4, 0);
      expect(placement.left).toBeCloseTo(raw.left, 0);
      expect(placement.width).toBeCloseTo(raw.width, 0);
      return placement;
    };

    // Both names before the press, so the change is measured against them.
    const themeBefore = {
      ported: await page.locator("html").getAttribute("data-theme"),
      today: await today.locator("html").getAttribute("data-theme"),
    };
    const portedPlace = await place(page, '[data-page-theme-select="light"]');
    const todayPlace = await place(today, '[data-page-theme-select="light"]');
    expect(Math.round(portedPlace.top)).toBe(Math.round(todayPlace.top));
    expect(Math.round(portedPlace.left)).toBe(Math.round(todayPlace.left));
    expect(Math.round(portedPlace.width)).toBe(Math.round(todayPlace.width));

    // The next row is a page theme, and the press paints the root and stores
    // the pick; the same keys on the two arms leave the same two values.
    const chooseNext = async (target: Page, selector: string): Promise<void> => {
      await target.keyboard.press("ArrowDown");
      await target.keyboard.press("Enter");
      await expect(dropdownOf(target, selector).trigger).toBeFocused();
    };
    await chooseNext(page, '[data-page-theme-select="light"]');
    await chooseNext(today, '[data-page-theme-select="light"]');
    const portedTheme = await page.locator("html").getAttribute("data-theme");
    const todayTheme = await today.locator("html").getAttribute("data-theme");
    expect(portedTheme).toBe(todayTheme);
    // The press moved the name it found, rather than leaving it where it was.
    expect(portedTheme).not.toBe(themeBefore.ported);
    expect(todayTheme).not.toBe(themeBefore.today);
    const portedPick = await page.evaluate(
      (key) => window.sessionStorage.getItem(key),
      PAGE_THEME_LIGHT_KEY,
    );
    const todayPick = await today.evaluate(
      (key) => window.sessionStorage.getItem(key),
      PAGE_THEME_LIGHT_KEY,
    );
    expect(portedPick).toBe(todayPick);
    expect(portedPick).toBe(portedTheme);

    // A code theme press moves the head's light sheet, on both arms alike.
    const lightHref = (target: Page): Promise<string | null> =>
      target.locator('link[data-slot="light"]').getAttribute("href");
    const portedBefore = await lightHref(page);
    const todayBefore = await lightHref(today);
    expect(portedBefore).toBe(todayBefore);
    for (const target of [page, today]) {
      const { trigger, list } = dropdownOf(target, '[data-theme-select="light"]');
      await trigger.focus();
      await target.keyboard.press("ArrowDown");
      await expect(list).toBeVisible();
      await target.keyboard.press("ArrowDown");
      await target.keyboard.press("Enter");
      await expect(trigger).toBeFocused();
    }
    const portedAfter = await lightHref(page);
    const todayAfter = await lightHref(today);
    expect(portedAfter).toBe(todayAfter);
    expect(portedAfter).not.toBe(portedBefore);

    // Escape closes the list and returns focus to its trigger, both arms.
    for (const target of [page, today]) {
      const { trigger, list } = dropdownOf(target, '[data-page-theme-select="light"]');
      await trigger.click();
      await expect(list).toBeVisible();
      await target.keyboard.press("Escape");
      await expect(list).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  } finally {
    await today.close();
    await server.stop();
    copy.stop();
  }
});

/**
 * An open list's own markup. React's `Dropdown` opens only from its own events,
 * so static markup cannot carry this state and the closed fixture in
 * `dropdown.test.ts` cannot either: the browser is the only place the two arms
 * can be compared row for row.
 */
type ListRow = {
  readonly value: string | null;
  readonly text: string;
  readonly selected: string | null;
};

type OpenList = {
  readonly rows: readonly ListRow[];
  readonly active: string | null;
  /** True when `aria-activedescendant` names the row carrying `data-active`. */
  readonly namesActive: boolean | null;
  /** The placement with its numbers replaced, so only the spelling compares. */
  readonly spelling: string;
};

const openListOf = (target: Page, selector: string): Promise<OpenList> =>
  dropdownOf(target, selector).list.evaluate((node) => {
    const rows = [...node.querySelectorAll('[role="option"]')];
    const active = node.querySelector('[data-active="true"]');
    const descendant = node.getAttribute("aria-activedescendant");
    const named = descendant === null ? null : node.ownerDocument.getElementById(descendant);
    return {
      rows: rows.map((row) => ({
        value: row.getAttribute("data-option-value"),
        text: row.textContent ?? "",
        selected: row.getAttribute("aria-selected"),
      })),
      active: active?.getAttribute("data-option-value") ?? null,
      namesActive: named === null ? null : named === active,
      // Only the spelling compares: each arm measures its own rect.
      spelling: (node.getAttribute("style") ?? "").replace(/-?[\d.]+/gu, "N"),
    };
  });

test("an open list's rows and placement match today's page, row for row", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  const today = await page.context().newPage();
  const selector = '[data-page-theme-select="light"]';

  try {
    for (const [target, url] of [
      [page, portedUrl(server.url)],
      [today, new URL("index.html", server.url).href],
    ] as const) {
      await target.goto(url);
      await target.waitForSelector(".preview-title", { state: "attached" });
      await target.getByRole("button", { name: "Settings", exact: true }).click();
      await target.locator(selector).focus();
      await target.keyboard.press("ArrowDown");
      await expect(dropdownOf(target, selector).list).toBeVisible();
    }

    const ported = await openListOf(page, selector);
    const react = await openListOf(today, selector);

    // The same rows, in the same order, offering the same values; one selected.
    expect(ported.rows.length).toBeGreaterThan(1);
    expect(ported.rows).toEqual(react.rows);
    const selected = (rows: readonly ListRow[]): readonly string[] =>
      rows.filter((row) => row.selected === "true").map((row) => row.value ?? "");
    expect(selected(ported.rows)).toHaveLength(1);
    expect(selected(ported.rows)).toEqual(selected(react.rows));
    // The trigger's own value is the row the list opened on, on both arms.
    expect(selected(ported.rows)).toEqual([
      await page.locator(selector).getAttribute("data-value"),
    ]);
    expect(selected(react.rows)).toEqual([
      await today.locator(selector).getAttribute("data-value"),
    ]);

    // The marker sits on that row, and the listbox names it.
    expect(ported.active).toBe(selected(ported.rows)[0]);
    expect(ported.active).toBe(react.active);
    expect(ported.namesActive).toBe(true);
    expect(react.namesActive).toBe(true);

    // The placement is spelled as React writes it, and only the numbers differ.
    expect(ported.spelling).toBe(react.spelling);
    expect(ported.spelling).toBe("top: Npx; left: Npx; width: Npx;");

    // One arrow moves the marker and the name on both arms.
    for (const target of [page, today]) await target.keyboard.press("ArrowDown");
    const portedMoved = await openListOf(page, selector);
    const reactMoved = await openListOf(today, selector);
    expect(portedMoved.active).not.toBe(ported.active);
    expect(portedMoved.active).toBe(reactMoved.active);
    expect(portedMoved.namesActive).toBe(true);
    expect(reactMoved.namesActive).toBe(true);
  } finally {
    await today.close();
    await server.stop();
    copy.stop();
  }
});

/** How a page names the element focus sits on: its word, its id or its class. */
const focusKey = (target: Page): Promise<string> =>
  target.evaluate(() => {
    const element = document.activeElement;
    if (element === null || element === document.body) return "body";
    const label = element.getAttribute("aria-label");
    const id = element.getAttribute("id");
    if (label !== null) return label;
    if (id !== null && id !== "") return id;
    return typeof element.className === "string" ? element.className : element.tagName;
  });

/** One page's answers to the shared dismissal, in order. */
type Dismissal = {
  readonly focusIn: string;
  // A field read after a passing `toBeHidden` could only be `true`, so the
  // type carries the fact that can differ: where focus went.
  readonly escape: { readonly focus: string };
  readonly outside: { readonly focus: string };
  readonly focusOut: { readonly focus: string };
  readonly menuEscape: { readonly panel: string | null; readonly focus: string };
  readonly secondEscape: { readonly focus: string };
};

const dismissalsOf = async (
  target: Page,
  url: string,
  openPanel: (page: Page) => Promise<void>,
): Promise<Dismissal> => {
  await target.goto(url);
  await target.waitForSelector(".preview-document");
  await target.waitForSelector(".preview-title", { state: "attached" });
  const panel = target.locator("#preview-panel");
  const settings = target.getByRole("button", { name: "Settings", exact: true });
  const code = target.locator('[data-theme-select="light"]');
  const list = target.locator('[data-theme-select="light"] ~ [role="listbox"]');

  await openPanel(target);
  await expect(panel).toBeVisible();
  // Focus enters the card on open, as today's card takes it.
  const focusIn = await focusKey(target);

  // Escape closes and returns focus to the trigger it came from.
  await target.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const escape = { focus: await focusKey(target) };

  // A press on the reading surface closes it, and focus stays where the press
  // put it.
  await openPanel(target);
  await expect(panel).toBeVisible();
  await target.locator("#preview-document").click({ position: { x: 5, y: 5 } });
  await expect(panel).toBeHidden();
  const outside = { focus: await focusKey(target) };

  // Focus leaving the card closes it and keeps the destination.
  await openPanel(target);
  await expect(panel).toBeVisible();
  await target.locator(".mdv-skip-link").focus();
  await expect(panel).toBeHidden();
  const focusOut = { focus: await focusKey(target) };

  // A list's Escape closes the list only and returns focus to its trigger;
  // the panel stays open until the next Escape.
  await openPanel(target);
  await expect(panel).toBeVisible();
  await code.focus();
  await target.keyboard.press("ArrowDown");
  await expect(list).toBeVisible();
  await target.keyboard.press("Escape");
  await expect(list).toBeHidden();
  const menuEscape = {
    panel: await panel.getAttribute("data-state"),
    focus: await focusKey(target),
  };
  await expect(panel).toBeVisible();
  await target.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const secondEscape = { focus: await focusKey(target) };
  // Leave the card closed for the next case.
  if (!(await panel.isHidden())) await settings.click();

  return { focusIn, escape, outside, focusOut, menuEscape, secondEscape };
};

test("the panel's one dismissal closes it the same way on both pages", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);
  const today = await page.context().newPage();

  try {
    const openPorted = async (target: Page): Promise<void> => {
      await target.getByRole("button", { name: "Settings", exact: true }).click();
    };
    const openToday = async (target: Page): Promise<void> => {
      await target.getByRole("button", { name: "Settings", exact: true }).click();
    };

    const ported = await dismissalsOf(page, portedUrl(server.url), openPorted);
    const react = await dismissalsOf(today, new URL("index.html", server.url).href, openToday);

    // One fact per line, so a difference names the behaviour it broke.
    expect(ported.focusIn).toBe(react.focusIn);
    expect(ported.focusIn).toBe("Close");
    expect(ported.escape).toEqual(react.escape);
    expect(ported.escape.focus).toBe("Settings");
    expect(ported.outside).toEqual(react.outside);
    expect(ported.outside.focus).toBe("preview-document");
    expect(ported.focusOut).toEqual(react.focusOut);
    expect(ported.focusOut.focus).toBe("mdv-skip-link");
    expect(ported.menuEscape).toEqual(react.menuEscape);
    // The list's Escape leaves the panel open: that is the fact the row carries.
    expect(ported.menuEscape).toEqual({ panel: "open", focus: "Code theme" });
    expect(ported.secondEscape).toEqual(react.secondEscape);
    expect(ported.secondEscape.focus).toBe("Settings");
  } finally {
    await today.close();
    await server.stop();
    copy.stop();
  }
});

/** One page's issues card: its trigger, its structure and where Escape leaves focus. */
type IssuesFacts = {
  readonly triggerName: string | null;
  readonly controls: string | null;
  readonly expandedBefore: string | null;
  readonly expandedAfter: string | null;
  readonly cardId: string | null;
  readonly role: string | null;
  readonly heading: string | null;
  readonly labelledBy: string | null;
  readonly lineClass: string | null;
  readonly lines: readonly string[];
  readonly count: number;
  readonly focusAfterEscape: string;
};

const issuesFactsOf = async (target: Page, url: string): Promise<IssuesFacts> => {
  await target.goto(url);
  await target.waitForSelector("[data-block-id]");

  const trigger = target.getByRole("button", { name: "Issues, 3", exact: true });
  await expect(trigger).toHaveAttribute("aria-controls", "preview-issues");
  const expandedBefore = await trigger.getAttribute("aria-expanded");
  await trigger.focus();
  await target.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const expandedAfter = await trigger.getAttribute("aria-expanded");

  const card = target.locator("#preview-issues");
  await expect(card).toBeVisible();
  const facts = await card.evaluate((node) => {
    const named = node.getAttribute("aria-labelledby");
    const label = named === null ? null : node.ownerDocument.getElementById(named);
    const lines = [...node.querySelectorAll(".mdv-issues__line")];
    return {
      cardId: node.getAttribute("id"),
      role: node.getAttribute("role"),
      heading: label?.textContent ?? null,
      labelledBy: named,
      lineClass: lines[0]?.getAttribute("class") ?? null,
      lines: lines.map((line) => line.textContent ?? ""),
    };
  });

  await target.keyboard.press("Escape");
  await expect(card).toBeHidden();
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  const focusAfterEscape = await focusKey(target);

  return {
    triggerName: await trigger.getAttribute("aria-label"),
    controls: await trigger.getAttribute("aria-controls"),
    expandedBefore,
    expandedAfter,
    ...facts,
    count: facts.lines.reduce((total, line) => {
      const match = /\((\d+)\)/u.exec(line);
      return total + (match?.[1] === undefined ? 0 : Number(match[1]));
    }, 0),
    focusAfterEscape,
  };
};

test("the issues card matches today's card, count and focus included", async ({ page }) => {
  const fixture = copyFixture("fixtures/mentions-issues.md");
  const server = await startPreview(fixture.file, { env: { DISCORD_TOKEN: "" } });
  const today = await page.context().newPage();

  try {
    const ported = await issuesFactsOf(page, portedUrl(server.url));
    const react = await issuesFactsOf(today, new URL("index.html", server.url).href);

    // The same trigger, the same card, the same words and the same return.
    expect(ported.triggerName).toBe(react.triggerName);
    expect(ported.triggerName).toBe("Issues, 3");
    expect(ported.controls).toBe(react.controls);
    expect(ported.expandedBefore).toBe(react.expandedBefore);
    expect(ported.expandedAfter).toBe("true");
    expect(ported.cardId).toBe(react.cardId);
    expect(ported.role).toBe("dialog");
    expect(ported.heading).toBe(react.heading);
    expect(ported.heading).toBe("Issues");
    // The heading names the card, in both trees.
    expect(ported.labelledBy).not.toBeNull();
    expect(ported.lineClass).toBe(react.lineClass);
    expect(ported.lines).toEqual(react.lines);
    expect(ported.lines).toEqual(["DISCORD_TOKEN is not set (3)"]);
    expect(ported.count).toBe(react.count);
    expect(ported.count).toBe(3);
    expect(ported.focusAfterEscape).toBe(react.focusAfterEscape);
    expect(ported.focusAfterEscape).toBe("Issues, 3");
  } finally {
    await today.close();
    await server.stop();
    fixture.stop();
  }
});
