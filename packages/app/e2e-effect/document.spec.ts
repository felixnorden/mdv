// @effect-diagnostics asyncFunction:off
/**
 * Slice 13's browser evidence: a replayed snapshot paints every block, in the
 * same order and with the same text as today's page. Slice 15e paid the
 * register's two entries and the reading surface's debts, so the affordance rows
 * are parity readings now: both pages paint the same controls and answer the
 * same presses. The one remainder is `shell-layout-style`, which needs a session
 * that sets a width.
 *
 * The ported arm is opened through its own config (`playwright.effect.config.ts`),
 * outside `bun run check`.
 */
import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { copyFixture, startEditorPage, startPreview } from "../e2e/preview-server.ts";

type DocumentFacts = {
  readonly ids: readonly (string | null)[];
  readonly text: string;
  readonly headings: number;
  readonly copyLinks: number;
  readonly actions: number;
  readonly placeholders: number;
};

const documentFacts = async (page: Page, url: string): Promise<DocumentFacts> => {
  await page.goto(url);
  await page.waitForSelector("#preview-document [data-block-id]", { state: "attached" });
  // The session names the document in the same breath as the snapshot, so the
  // reading surface is settled when its own blocks are.
  return page.evaluate(() => {
    const surface = document.querySelector("#preview-document");
    if (surface === null) throw new Error("no reading surface");
    // The image fallback prints the resolved reference where the port keeps the
    // img, so its text is read separately and left out of the comparison.
    const withoutPlaceholders = surface.cloneNode(true) as HTMLElement;
    for (const node of withoutPlaceholders.querySelectorAll("[data-mdv-placeholder]")) {
      node.remove();
    }
    const comparableText = (withoutPlaceholders.textContent ?? "").replaceAll(/\s+/gu, " ").trim();
    return {
      ids: [...surface.querySelectorAll("[data-block-id]")].map((node) =>
        node.getAttribute("data-block-id"),
      ),
      text: comparableText,
      headings: surface.querySelectorAll("h1").length,
      copyLinks: surface.querySelectorAll("[data-mdv-copy-link]").length,
      actions: surface.querySelectorAll("[data-mdv-actions]").length,
      placeholders: surface.querySelectorAll("[data-mdv-placeholder]").length,
    };
  });
};

test("the replayed document paints every block with today's order and text", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    const react = await documentFacts(page, server.url);
    const ported = await documentFacts(
      page,
      new URL("effect/index.html?arm=effect", server.url).href,
    );

    // Today's page really paints a document, so the comparison is not vacuous.
    expect(react.ids.length).toBeGreaterThan(0);
    expect(react.text.length).toBeGreaterThan(0);

    expect(ported.ids).toEqual(react.ids);
    // The text row is compared with the register's divergences excepted: the
    // fallback's reference text is stripped from today's side above.
    expect(ported.text).toBe(react.text);

    // The toolbar owns the page's h1, so a document heading is demoted. The
    // frame's own h1 lives in the header, outside this surface.
    expect(ported.headings).toBe(0);
    expect(react.headings).toBe(0);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the register's affordance entries hold on both pages", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    const reactPage = await page.context().newPage();
    const portedPage = await page.context().newPage();
    await documentFacts(reactPage, server.url);
    await documentFacts(portedPage, new URL("effect/index.html?arm=effect", server.url).href);

    // Today's page paints the controls; the port paints none of them yet, and
    // `docs/effect-ui/divergences.md` records each absence.
    expect(await reactPage.locator("[data-mdv-copy-link]").count()).toBeGreaterThan(0);
    expect(await reactPage.locator("[data-mdv-actions]").count()).toBeGreaterThan(0);
    // The fallback replaces a broken image after its `error` event, so it is
    // awaited rather than counted at once. Both arms swap the image for the
    // same node — the same stamp, the reference it prints, and the box it keeps
    // — so the fallback is compared, not merely counted.
    const placeholdersAt = async (reading: Page) => {
      await expect
        .poll(async () => reading.locator("[data-mdv-placeholder]").count())
        .toBeGreaterThan(0);
      return reading.evaluate(() =>
        [...document.querySelectorAll("[data-mdv-placeholder]")].map((node) => ({
          source: node.getAttribute("data-mdv-source"),
          resolved: node.getAttribute("data-mdv-resolved"),
          role: node.getAttribute("role"),
          label: node.getAttribute("aria-label"),
          style: node.getAttribute("style"),
          text: node.textContent,
          imagesLeft: node.parentElement?.querySelectorAll("img").length ?? 0,
        })),
      );
    };
    const reactPlaceholders = await placeholdersAt(reactPage);
    const portedPlaceholders = await placeholdersAt(portedPage);
    expect(reactPlaceholders.length).toBeGreaterThan(0);
    // The register's `image-fallback` entry priced the absence; this is the
    // parity reading that replaces it.
    expect(portedPlaceholders).toEqual(reactPlaceholders);

    // The copy clusters: the same count, the same kinds, the same names, and the
    // same payload copied when one is pressed. The register no longer records
    // their absence, so the row is a parity reading.
    const clustersAt = async (reading: Page) => {
      await expect
        .poll(async () => reading.locator("[data-mdv-actions]").count())
        .toBeGreaterThan(0);
      return reading.evaluate(() =>
        [...document.querySelectorAll("[data-mdv-actions]")].map((cluster) => {
          const button = cluster.querySelector("button");
          return {
            kind: [...(button?.attributes ?? [])]
              .map((attribute) => attribute.name)
              .filter((name) => name.startsWith("data-mdv-copy-"))
              .join(","),
            label: button?.getAttribute("aria-label") ?? null,
            title: button?.getAttribute("title") ?? null,
            className: button?.getAttribute("class") ?? null,
            icons: [...(button?.querySelectorAll("[data-mdv-icon]") ?? [])].map((icon) =>
              icon.getAttribute("data-mdv-icon"),
            ),
            chip: cluster.querySelector("button")?.outerHTML.includes("<svg") ?? false,
          };
        }),
      );
    };
    const reactClusters = await clustersAt(reactPage);
    const portedClusters = await clustersAt(portedPage);
    expect(reactClusters.length).toBeGreaterThan(0);
    expect(portedClusters).toEqual(reactClusters);

    // A press copies the payload and swaps the glyph, on both pages alike.
    const copyOutcome = async (reading: Page) => {
      // The press is dispatched on the control rather than hit-tested: a chip
      // can rest under the sticky toolbar, and what this row proves is the
      // delegated handler both arms install, not the pointer's arithmetic.
      const chip = reading.locator("[data-mdv-copy-code]").first();
      await chip.evaluate((node) => {
        node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      await expect
        .poll(async () => reading.locator('[data-mdv-copy-code][data-mdv-state="copied"]').count())
        .toBe(1);
      const status = await reading.locator(".preview-status").evaluate((node) => node.textContent);
      const copied = await reading.evaluate(() => navigator.clipboard.readText());
      // The flash clears itself, so the chip returns to its resting glyph.
      await expect
        .poll(async () => reading.locator("[data-mdv-copy-code][data-mdv-state]").count(), {
          timeout: 5_000,
        })
        .toBe(0);
      return { status, copied };
    };
    const reactCopy = await copyOutcome(reactPage);
    const portedCopy = await copyOutcome(portedPage);
    expect(reactCopy.status).toBe("Copied code");
    expect(portedCopy).toEqual(reactCopy);

    // The heading's copy-link control: one per heading that has an id, in the
    // same order, with the same names — the register's last entry, paid.
    const linksAt = async (reading: Page) =>
      reading.evaluate(() =>
        [...document.querySelectorAll("[data-mdv-copy-link]")].map((control) => ({
          target: control.getAttribute("data-mdv-copy-link"),
          label: control.getAttribute("aria-label"),
          label_: control.getAttribute("title"),
          className: control.getAttribute("class"),
          sibling: control.previousElementSibling?.tagName ?? null,
          icons: [...control.querySelectorAll("[data-mdv-icon]")].map((icon) =>
            icon.getAttribute("data-mdv-icon"),
          ),
        })),
      );
    const reactLinks = await linksAt(reactPage);
    const portedLinks = await linksAt(portedPage);
    expect(reactLinks.length).toBeGreaterThan(0);
    expect(portedLinks).toEqual(reactLinks);

    // The control copies the heading's own anchor, not the page's address.
    const linkCopy = async (reading: Page) => {
      const control = reading.locator("[data-mdv-copy-link]").first();
      await control.evaluate((node) => {
        node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      await expect(control).toHaveAttribute("data-mdv-state", "copied");
      return reading.evaluate(() => navigator.clipboard.readText());
    };
    const reactAnchor = await linkCopy(reactPage);
    const portedAnchor = await linkCopy(portedPage);
    // Each page copies its own address plus the heading's id, so the fragment is
    // the fact the two can share.
    expect(new URL(reactAnchor).hash).toBe("#kitchen-sink");
    expect(new URL(portedAnchor).hash).toBe(new URL(reactAnchor).hash);

    // A mapped Markdown link is a route, not a navigation: today's page cancels
    // the click and asks the socket to carry it, so the preview tab stays where
    // the reader left it. The port carries the same intent, so neither page
    // moves. The old price asserted the port navigated to `/local/`; a parity
    // reading that both pages hold still replaces it.
    const reactUrl = reactPage.url();
    await reactPage.locator('[data-mdv-link="markdown"]').first().click();
    await reactPage.waitForTimeout(200);
    expect(reactPage.url()).toBe(reactUrl);

    const portedUrl = portedPage.url();
    await portedPage.locator('[data-mdv-link="markdown"]').first().click();
    await portedPage.waitForTimeout(200);
    expect(portedPage.url()).toBe(portedUrl);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("an unexpanded mention prints its reason while the pointer rests on it", async ({ page }) => {
  const copy = copyFixture("fixtures/mentions-issues.md");
  const server = await startPreview(copy.file);

  try {
    const shownOn = async (url: string): Promise<readonly number[]> => {
      const reading = await page.context().newPage();
      await reading.goto(url);
      await reading.waitForSelector(".mdv-tooltip-anchor");
      // Hidden before the pointer arrives, so the reveal is the only thing that
      // can make it visible.
      const before = await reading.locator(`.mdv-tooltip[data-shown]`).count();
      await reading.locator(".mdv-tooltip-anchor").first().hover();
      await reading.waitForSelector(`.mdv-tooltip[data-shown="true"]`);
      const during = await reading.locator(`.mdv-tooltip[data-shown="true"]`).count();
      // Escape dismisses it while the pointer still rests on the anchor.
      await reading.keyboard.press("Escape");
      const afterEscape = await reading.locator(`.mdv-tooltip[data-shown]`).count();
      // Leaving clears the dismissal, so the reason comes back on a new hover.
      await reading.mouse.move(0, 0);
      await reading.locator(".mdv-tooltip-anchor").first().hover();
      const again = await reading.locator(`.mdv-tooltip[data-shown="true"]`).count();
      await reading.close();
      return [before, during, afterEscape, again];
    };

    const react = await shownOn(server.url);
    const ported = await shownOn(new URL("effect/index.html?arm=effect", server.url).href);

    expect(react).toEqual([0, 1, 0, 1]);
    expect(ported).toEqual(react);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a box that outgrows the column becomes a labelled tab stop", async ({ page }) => {
  const copy = copyFixture("fixtures/wide-fence.md");
  const server = await startPreview(copy.file);

  try {
    // The facts a keyboard reader depends on: whether the box can take focus,
    // what it is called, and that the name is the same in both arms.
    const boxesAt = async (url: string) => {
      const reading = await page.context().newPage();
      await reading.goto(url);
      await reading.waitForSelector("#preview-document pre");
      // The measurement runs after the first paint, so the marker is awaited.
      await reading.waitForSelector("pre[data-mdv-scroll]");
      const facts = await reading.evaluate(() =>
        [...document.querySelectorAll("#preview-document pre")].map((node) => ({
          scroll: node.getAttribute("data-mdv-scroll"),
          tabIndex: node.getAttribute("tabindex"),
          role: node.getAttribute("role"),
          label: node.getAttribute("aria-label"),
          wide: node.scrollWidth > node.clientWidth + 1,
        })),
      );
      await reading.close();
      return facts;
    };

    const react = await boxesAt(server.url);
    const ported = await boxesAt(new URL("effect/index.html?arm=effect", server.url).href);

    // The wide fence justifies the stop; the short one keeps none.
    expect(react).toEqual([
      { scroll: "true", tabIndex: "0", role: "group", label: "Code block", wide: true },
      // The renderer already gives a fence a programmatic stop; the marker adds
      // the name and the role, and leaves the authored attribute alone.
      { scroll: null, tabIndex: "0", role: null, label: null, wide: false },
    ]);
    expect(ported).toEqual(react);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the configured sheets land in the head, in today's order", async ({ page }) => {
  // A configured page sheet is the one case the built-in sheets cannot cover:
  // the session names it, so the head follows the session.
  const dir = mkdtempSync(join(tmpdir(), "mdv-sheets-"));
  const path = join(dir, "page.css");
  // The toolbar owns the page's one h1, so a document heading is demoted.
  writeFileSync(path, ".preview-body h2 { color: rgb(9, 9, 9); }\n");
  const server = await startEditorPage({
    configuration: [{ key: "theme.markdown_css", value: path, source: "setup:theme" }],
    document: { path: join(tmpdir(), "sheets.md"), text: "# Sheets\n\nBody.\n" },
  });

  try {
    const sheetsAt = async (url: string) => {
      const reading = await page.context().newPage();
      await reading.goto(url);
      await reading.waitForSelector(".preview-body h2");
      // The session names the sheet, so its link is awaited, not counted.
      await reading.waitForSelector('link[data-slot="markdown"]', { state: "attached" });
      const sheets = await reading.evaluate(() =>
        [...document.querySelectorAll("link[data-slot]")].map((node) => ({
          slot: node.getAttribute("data-slot"),
          kind: (node.getAttribute("href") ?? "").startsWith("data:")
            ? "inline"
            : new URL(node.getAttribute("href") ?? "", location.href).pathname,
        })),
      );
      const heading = await reading
        .locator(".preview-body h2")
        .evaluate((element) => getComputedStyle(element).color);
      await reading.close();
      return { sheets, heading };
    };

    const react = await sheetsAt(server.url);
    const ported = await sheetsAt(new URL("effect/index.html?arm=effect", server.url).href);

    // Mode sheets first, then the configured page sheet: the pinned cascade.
    expect(react.sheets.map((sheet) => sheet.slot)).toEqual(["light", "dark", "markdown"]);
    expect(react.heading).toBe("rgb(9, 9, 9)");
    expect(ported).toEqual(react);
  } finally {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the shell carries the session's own measurements", async ({ page }) => {
  // A session that sets a width and a size is the case the kitchen-sink page
  // cannot show: its session leaves both values to the stylesheet, so both
  // shells have no style attribute and the comparison proves only absence.
  const server = await startEditorPage({
    configuration: [
      { key: "preview.width", value: "700px", source: "setup:style" },
      { key: "preview.font_size", value: "18px", source: "setup:style" },
    ],
  });

  try {
    const shellAt = async (url: string) => {
      const reading = await page.context().newPage();
      await reading.goto(url);
      await reading.waitForSelector(".preview-title", { state: "attached" });
      const style = await reading.locator(".preview-shell").getAttribute("style");
      await reading.close();
      return style;
    };

    const react = await shellAt(server.url);
    const ported = await shellAt(new URL("effect/index.html?arm=effect", server.url).href);

    expect(react).toBe("--preview-width: 700px; --preview-font-size: 18px;");
    expect(ported).toBe(react);
  } finally {
    await server.stop();
  }
});
