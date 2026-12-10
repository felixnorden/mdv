// @effect-diagnostics asyncFunction:off
/**
 * TH-3's browser evidence: a theme choice repaints every fence without a
 * reload, a navigation, a block replacement, or a scroll move. The code-controls
 * half proves N line numbers and the exact copied source.
 */
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

import { copyFixture, startEditorPage, startPreview } from "../e2e-harness/preview-server.ts";
import { chooseCodeTheme, openPanel } from "./panel.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

const setMode = async (page: Page, wanted: "light" | "dark"): Promise<void> => {
  const pressed = await page
    .getByRole("button", { name: "Dark mode" })
    .getAttribute("aria-pressed");
  if ((pressed === "true") !== (wanted === "dark")) {
    await page.getByRole("button", { name: "Dark mode" }).click();
  }
  await page.waitForFunction(
    (mode) => document.documentElement.getAttribute("data-color-mode") === mode,
    wanted,
  );
};

const fenceColours = (page: Page): Promise<string[][]> =>
  page.evaluate(() =>
    [...document.querySelectorAll(".shiki")].map((fence) =>
      [...fence.querySelectorAll("span")]
        .map((token) => getComputedStyle(token).color)
        .filter((colour) => colour !== ""),
    ),
  );

/** The sheet loads asynchronously, so wait for the paint, not just the value. */
const waitForRepaint = async (
  page: Page,
  before: readonly (readonly string[])[],
): Promise<string[][]> => {
  await expect
    .poll(async () => (await fenceColours(page)).flat().join("|"), { timeout: 4000 })
    .not.toBe(before.flat().join("|"));
  return fenceColours(page);
};

test("repaints both modes without a reload and without replacing a block", async ({ page }) => {
  const copy = copyFixture("fixtures/render-fidelity/themes-alt.md");
  const server = await startPreview(copy.file);
  let navigations = 0;
  page.on("framenavigated", () => {
    navigations += 1;
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".shiki");
    navigations = 0;

    await openPanel(page);
    await setMode(page, "light");
    const before = await page.evaluate(() => {
      const block = document.querySelector("[data-block-id]");
      (window as unknown as { __mdvBlock?: Element | null }).__mdvBlock = block;
      return {
        text: block?.textContent ?? "",
        scrollY: window.scrollY,
        blocks: document.querySelectorAll("[data-block-id]").length,
      };
    });
    const lightDefault = await fenceColours(page);

    await chooseCodeTheme(page, "light", "light-plus");
    const lightChosen = await waitForRepaint(page, lightDefault);

    expect(lightChosen).toHaveLength(lightDefault.length);
    for (const [index, colours] of lightChosen.entries()) {
      expect(colours, `light fence ${index}`).not.toEqual(lightDefault[index]);
    }

    await setMode(page, "dark");
    const darkDefault = await fenceColours(page);
    await chooseCodeTheme(page, "dark", "dark-plus");
    const darkChosen = await waitForRepaint(page, darkDefault);

    for (const [index, colours] of darkChosen.entries()) {
      expect(colours, `dark fence ${index}`).not.toEqual(darkDefault[index]);
    }

    // Regression: a second choice must repaint. Hoisted links used to keep the
    // first sheet alive, so later choices were silently ignored.
    await setMode(page, "light");
    await chooseCodeTheme(page, "light", "github-light-default");
    const lightAgain = await waitForRepaint(page, lightChosen);
    for (const [index, colours] of lightAgain.entries()) {
      expect(colours, `light fence ${index} after a second choice`).not.toEqual(lightChosen[index]);
    }

    const after = await page.evaluate(() => {
      const block = document.querySelector("[data-block-id]");
      return {
        same: (window as unknown as { __mdvBlock?: Element | null }).__mdvBlock === block,
        text: block?.textContent ?? "",
        scrollY: window.scrollY,
        blocks: document.querySelectorAll("[data-block-id]").length,
      };
    });

    expect(navigations).toBe(0);
    expect(after.same).toBe(true);
    expect(after.text).toBe(before.text);
    expect(after.scrollY).toBe(before.scrollY);
    expect(after.blocks).toBe(before.blocks);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a non-default page theme keeps every code role resolving", async ({ page }) => {
  const copy = copyFixture("fixtures/render-fidelity/themes.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector(".shiki");
    await openPanel(page);
    await setMode(page, "light");

    const before = await fenceColours(page);
    expect(before.flat().every((colour) => colour.trim() !== "")).toBe(true);

    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "garden"));
    const afterPageTheme = await fenceColours(page);
    expect(afterPageTheme).toEqual(before);

    await chooseCodeTheme(page, "light", "light-plus");
    const afterCodeTheme = await waitForRepaint(page, before);
    expect(afterCodeTheme).not.toEqual(before);
    console.log(
      `garden kept ${before.length} fences unchanged; the code theme still repaints them`,
    );
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("numbers N lines and copies the exact source", async ({ page }) => {
  const copy = copyFixture("fixtures/render-fidelity/code-controls.md");
  const server = await startPreview(copy.file);
  const source = readFileSync(copy.file, "utf8");
  const fenceText = [...source.matchAll(/```ts\n([\s\S]*?)```/gu)]
    .map((match) => match[1] ?? "")
    .find((text) => text.split("\n").filter(Boolean).length === 3);

  try {
    await page.goto(server.url);
    await page.waitForSelector(".shiki");
    await page.getByRole("button", { name: "Line numbers" }).click();

    const threeLine = page.locator("[data-block-id]").filter({ hasText: "const y = 2;" });
    // Chrome reports the counter expression, not the rendered number, so the
    // proof counts the lines that increment the counter and checks the guard.
    const lines = await threeLine.evaluate((block) =>
      [...block.querySelectorAll(".line")].map((line) => ({
        increment: getComputedStyle(line, "::before").counterIncrement,
        content: getComputedStyle(line, "::before").content,
        text: line.textContent ?? "",
      })),
    );
    const numbered = lines.filter((line) => line.increment.includes("mdv-line"));
    expect(numbered).toHaveLength(3);
    expect(numbered.map((line) => line.text)).toEqual([
      "const x = 1;",
      "const y = 2;",
      "const z = 3;",
    ]);
    expect(lines.at(-1)?.text).toBe("");
    expect(lines.at(-1)?.content).toBe("none");

    // The cluster reveals on hover; the pointer must enter the block first.
    await threeLine.hover();
    await threeLine.getByRole("button", { name: "Copy code" }).click();
    const code = threeLine.getByRole("button", { name: "Copy code" });
    await expect(code).toHaveAttribute("data-mdv-state", "copied");
    await expect(code.locator('[data-mdv-icon="check"]')).toBeVisible();
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());

    expect(fenceText).toBeDefined();
    expect(clipboard).toBe(fenceText);
    console.log(`line numbers: ${numbered.length}; clipboard: ${JSON.stringify(clipboard)}`);
  } finally {
    await server.stop();
    copy.stop();
  }
});

/** A control's resolved background, after any state transition settles. */
const backgroundOf = (control: Locator): Promise<string> =>
  control.evaluate((element) => getComputedStyle(element).backgroundColor);

/**
 * Chromium serialises the same mix to the last digit differently on a probe and
 * on an element. Compare components with a tolerance instead of the string.
 */
const sameColour = (actual: string, expected: string): boolean => {
  const numbers = (value: string): readonly number[] =>
    (value.match(/-?\d+(?:\.\d+)?/gu) ?? []).map(Number);
  const left = numbers(actual);
  const right = numbers(expected);
  return (
    left.length === right.length &&
    left.every((value, index) => Math.abs(value - (right[index] ?? 0)) < 0.002)
  );
};

/** The colour the panel's state utilities declare, resolved by the browser. */
const tokenBackground = (page: Page, share: number): Promise<string> =>
  page.evaluate((percent) => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = `color-mix(in oklab, var(--color-base-content) ${String(percent)}%, transparent)`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, share);

/** The resolved colour of `--color-accent` at `share` percent over transparent. */
const accentBackground = (page: Page, share: number): Promise<string> =>
  page.evaluate((percent) => {
    const probe = document.createElement("div");
    probe.style.backgroundColor = `color-mix(in oklab, var(--color-accent) ${String(percent)}%, transparent)`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, share);

test("the toolbar toggles paint hover and pressed from the page theme", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const mode = page.getByRole("button", { name: "Dark mode" });
    const numbers = page.getByRole("button", { name: "Line numbers" });
    const rest = "rgba(0, 0, 0, 0)";
    const hoverTokens: string[] = [];
    const pressedTokens: string[] = [];
    // The test follows the token, so a retuned tint never breaks the proof.
    const tintPercent = await page.evaluate(() =>
      Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--tint-selected"),
      ),
    );
    const tintHoverPercent = await page.evaluate(() =>
      Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--tint-selected-hover"),
      ),
    );

    for (const scheme of ["light", "dark"] as const) {
      await setMode(page, scheme);
      await page.mouse.move(0, 0);

      // The mode chip is a toggle: light rests empty, dark rests pressed.
      const pressedToken = await accentBackground(page, tintPercent);
      await expect
        .poll(
          async () =>
            scheme === "dark"
              ? sameColour(await backgroundOf(mode), pressedToken)
              : (await backgroundOf(mode)) === rest,
          { message: `${scheme} rest` },
        )
        .toBe(true);
      pressedTokens.push(pressedToken);
      await expect(
        page.locator(`[data-mode-icon="${scheme === "dark" ? "moon" : "sun"}"]`),
      ).toHaveCount(1);

      // Hover the unpressed chip: one tint in both schemes, one token each.
      await expect.poll(() => backgroundOf(numbers), { message: `${scheme} unpressed` }).toBe(rest);
      const hoverToken = await tokenBackground(page, 10);
      await numbers.hover();
      await expect
        .poll(async () => sameColour(await backgroundOf(numbers), hoverToken), {
          message: `${scheme} hover`,
        })
        .toBe(true);
      hoverTokens.push(hoverToken);

      // Pressed keeps its tint after the pointer leaves the chip.
      await numbers.click();
      await page.mouse.move(0, 0);
      await expect
        .poll(async () => sameColour(await backgroundOf(numbers), pressedToken), {
          message: `${scheme} pressed`,
        })
        .toBe(true);

      // Pressed plus hovered: the stronger tint wins over the plain pressed one.
      const compositeToken = await accentBackground(page, tintHoverPercent);
      await numbers.hover();
      await expect
        .poll(async () => sameColour(await backgroundOf(numbers), compositeToken), {
          message: `${scheme} pressed hover`,
        })
        .toBe(true);

      // Restore the document for the next scheme.
      await numbers.click();
      await page.mouse.move(0, 0);
      await expect.poll(() => backgroundOf(numbers), { message: `${scheme} released` }).toBe(rest);
    }

    // One recipe, two resolutions: the tokens come from the theme, not a fixed colour.
    expect(hoverTokens).toHaveLength(2);
    expect(pressedTokens).toHaveLength(2);
    expect(hoverTokens[0]).not.toBe(hoverTokens[1]);
    expect(pressedTokens[0]).not.toBe(pressedTokens[1]);

    const titles = await page.evaluate(() =>
      [...document.querySelectorAll(".mdv-inspector__group-title")].map((title) =>
        (title.textContent ?? "").trim(),
      ),
    );
    expect(titles).toEqual(["Appearance", "Reading"]);

    console.log(
      `toolbar states: hover ${hoverTokens.join(" / ")}; pressed ${pressedTokens.join(" / ")}`,
    );
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a configured code theme repaints the fences in place", async ({ page }) => {
  // Record the tags the page receives, so "repainted in place" also means no
  // document frame arrived: the colours may move, the markup may not.
  await page.addInitScript(() => {
    const tags: string[] = [];
    (window as unknown as { __frameTags: string[] }).__frameTags = tags;
    const Original = window.WebSocket;
    window.WebSocket = class extends Original {
      constructor(...args: ConstructorParameters<typeof Original>) {
        super(...args);
        this.addEventListener("message", (event) => {
          try {
            // A frame carries its own tag; the ported page's envelopes carry the
            // page's messages inside a chunk, so the tags are the same either way.
            const parsed = JSON.parse(String(event.data)) as {
              readonly _tag: string;
              readonly values?: readonly { readonly _tag?: string }[];
            };
            if (parsed._tag === "Chunk" && Array.isArray(parsed.values)) {
              for (const value of parsed.values) {
                if (typeof value._tag === "string") tags.push(value._tag);
              }
            } else {
              tags.push(parsed._tag);
            }
          } catch {
            // A frame the page cannot read is the protocol's problem, not this case's.
          }
        });
      }
    };
  });

  const server = await startEditorPage({
    configuration: [
      { key: "theme.mode", value: "dark", source: "setup:theme.mode" },
      {
        key: "theme.code_dark",
        value: "catppuccin-mocha",
        source: "setup:theme.code_dark",
      },
    ],
    document: {
      path: join(tmpdir(), "notes.md"),
      text: "# Fences\n\n\u0060\u0060\u0060js\nconst answer = 42;\n\u0060\u0060\u0060\n",
    },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector(".shiki");
    await expect
      .poll(() => page.locator('link[data-slot="dark"]').getAttribute("href"))
      .toBe("/theme-sheets/catppuccin-mocha.css");

    const before = await fenceColours(page);
    const fencesBefore = await page.evaluate(() => {
      const fence = document.querySelector(".shiki");
      (window as unknown as { __fence?: Element | null }).__fence = fence;
      return document.querySelectorAll(".shiki").length;
    });
    const tagsBefore = await page.evaluate(
      () => (window as unknown as { __frameTags: string[] }).__frameTags.length,
    );

    server.write({
      _tag: "configuration",
      editorProtocolVersion: 1,
      values: [
        { key: "theme.mode", value: "dark", source: "setup:theme.mode" },
        { key: "theme.code_dark", value: "dark-plus", source: "setup:theme.code_dark" },
      ],
    });

    const after = await waitForRepaint(page, before);

    expect(after).toHaveLength(before.length);
    for (const [index, colours] of after.entries()) {
      expect(colours, `fence ${index}`).not.toEqual(before[index]);
    }
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { __fence?: Element | null }).__fence ===
          document.querySelector(".shiki"),
      ),
    ).toBe(true);
    expect(await page.evaluate(() => document.querySelectorAll(".shiki").length)).toBe(
      fencesBefore,
    );

    // The theme changed; the document did not, so no frame may replace it.
    const tagsAfter = await page.evaluate(() =>
      (window as unknown as { __frameTags: string[] }).__frameTags.slice(),
    );
    expect(
      tagsAfter.slice(tagsBefore).filter((tag) => tag === "patch" || tag === "snapshot"),
    ).toEqual([]);
    expect(tagsAfter.slice(tagsBefore)).toEqual(["session"]);
  } finally {
    await server.stop();
  }
});
