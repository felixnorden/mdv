// @effect-diagnostics asyncFunction:off
/**
 * Core-path parity: the same facts read from today's page and from the ported
 * page. Every row must match. The divergences live in
 * `docs/effect-ui/divergences.md`, and each entry's assertion is spelled out in
 * the suite it names, so an entry cannot drift from the test that backs it.
 *
 * Today's page is read only after its first document has landed, so a row is
 * never "equal" because both pages are empty.
 *
 * Outside `bun run check`, like the frame spec: it needs a built artifact.
 */
import { expect, test, type Page } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";
import { coreComplete } from "../src/client/effect/core-complete.ts";

type Facts = {
  readonly shellClass: string | null;
  readonly shellInspector: string | null;
  readonly shellOutline: string | null;
  readonly headerRole: string | null;
  readonly headerClass: string | null;
  readonly skipHref: string | null;
  readonly skipClass: string | null;
  readonly skipText: string | null;
  readonly statusLive: string | null;
  readonly statusClass: string | null;
  readonly statusInHeader: boolean;
  readonly documentClass: string | null;
  readonly surfaceId: string | null;
  readonly surfaceTabindex: string | null;
  readonly surfaceClass: string | null;
  readonly surfaceLineNumbers: string | null;
  readonly alertCount: number;
  readonly blocks: number;
  readonly rail: boolean;
  readonly inspector: boolean;
  readonly exportSheet: boolean;
  readonly styleAttribute: string | null;
  readonly heading: string | null;
  readonly fileName: string | null;
};

const factsAt = async (page: Page, url: string, loaded: boolean): Promise<Facts> => {
  await page.goto(url);
  await page.waitForSelector(".preview-shell");
  if (loaded) {
    // Today's page is compared in its loaded state: the first block and the
    // session-derived identity are what the register's entries differ from.
    await page.waitForSelector("[data-block-id]", { state: "attached" });
    await page.waitForSelector(".preview-title", { state: "attached" });
    await page.waitForSelector(".preview-file-name", { state: "attached" });
  } else {
    // The ported page paints its shell before the first frame; the rail and the
    // gutter attribute are derived from that frame, so wait for its blocks.
    await page.waitForSelector("[data-block-id]", { state: "attached" });
  }
  // An empty reading surface has no box, so "attached" is the honest state.
  await page.waitForSelector("#preview-document", { state: "attached" });
  return page.evaluate(() => {
    const attr = (selector: string, name: string): string | null =>
      document.querySelector(selector)?.getAttribute(name) ?? null;
    const text = (selector: string): string | null =>
      document.querySelector(selector)?.textContent ?? null;
    return {
      shellClass: attr(".preview-shell", "class"),
      shellInspector: attr(".preview-shell", "data-inspector"),
      shellOutline: attr(".preview-shell", "data-outline"),
      headerRole: attr(".mdv-toolbar", "role"),
      headerClass: attr(".mdv-toolbar", "class"),
      skipHref: attr(".mdv-skip-link", "href"),
      skipClass: attr(".mdv-skip-link", "class"),
      skipText: text(".mdv-skip-link"),
      statusLive: attr(".preview-status", "aria-live"),
      statusClass: attr(".preview-status", "class"),
      statusInHeader: document.querySelector(".mdv-toolbar .preview-status") !== null,
      documentClass: attr(".preview-document", "class"),
      surfaceId: attr("#preview-document", "id"),
      surfaceTabindex: attr("#preview-document", "tabindex"),
      surfaceClass: attr("#preview-document", "class"),
      surfaceLineNumbers: attr("#preview-document", "data-line-numbers"),
      alertCount: document.querySelectorAll('[role="alert"]').length,
      blocks: document.querySelectorAll("#preview-document [data-block-id]").length,
      rail: document.querySelector(".mdv-toc") !== null,
      inspector: document.querySelector(".mdv-inspector, #preview-panel") !== null,
      exportSheet: document.querySelector(".mdv-export, #preview-export") !== null,
      styleAttribute: attr(".preview-shell", "style"),
      heading: text(".preview-title"),
      fileName: text(".preview-file-name"),
    };
  });
};

const styleAttribute = (facts: Facts): string | null => facts.styleAttribute;
const headingOf = (facts: Facts): string | null => facts.heading;
const fileNameOf = (facts: Facts): string | null => facts.fileName;

test("the core paths match today's page, divergences excepted", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    const react = await factsAt(page, server.url, true);
    const ported = await factsAt(
      page,
      new URL("effect/index.html?arm=effect", server.url).href,
      false,
    );

    // Today's page really carries what the register says it carries.
    expect(react.blocks).toBeGreaterThan(0);
    expect((headingOf(react) ?? "").length).toBeGreaterThan(0);
    expect((fileNameOf(react) ?? "").length).toBeGreaterThan(0);

    // The contract rows this slice can match: the shell's state attribute, the
    // banner landmark, the skip link, the polite status region and its place in
    // the landmark, and the reading surface's identities.
    expect(ported.shellClass).toBe(react.shellClass);
    expect(ported.shellInspector).toBe(react.shellInspector);
    // The rail's gutter is derived from the outline on both arms, so the
    // attribute is compared against today's value, not merely present.
    expect(ported.shellOutline).toBe(react.shellOutline);
    expect(react.shellOutline).toBe("on");
    expect(ported.headerClass).toBe(react.headerClass);
    expect(ported.headerRole).toBe("banner");
    expect(react.headerRole).toBe("banner");
    expect(ported.skipHref).toBe(react.skipHref);
    expect(ported.skipClass).toBe(react.skipClass);
    expect(ported.skipText).toBe(react.skipText);
    expect(ported.statusLive).toBe(react.statusLive);
    expect(ported.statusClass).toBe(react.statusClass);
    expect(ported.statusInHeader).toBe(true);
    expect(react.statusInHeader).toBe(true);
    expect(ported.documentClass).toBe(react.documentClass);
    expect(ported.surfaceId).toBe(react.surfaceId);
    expect(ported.surfaceTabindex).toBe(react.surfaceTabindex);
    expect(ported.surfaceClass).toBe(react.surfaceClass);
    // Line numbers are off by default on both pages, so the attribute matches;
    // so do the shell's custom properties, which a default session never sets.
    expect(ported.surfaceLineNumbers).toBe(react.surfaceLineNumbers);
    expect(styleAttribute(ported)).toBe(styleAttribute(react));
    // No banner on either page before a message arrives.
    expect(ported.alertCount).toBe(react.alertCount);

    // The session arrives on the socket, so the identity matches too.
    expect(headingOf(ported)).toBe(headingOf(react));
    expect(fileNameOf(ported)).toBe(fileNameOf(react));

    // The precondition every conditional slice reads, from this page's own tree.
    // The chrome landed in slices 15a-15c, the rail in slice 16 and the export
    // sheet in slice 17, so all three surfaces are part of the core now.
    expect(
      coreComplete({
        shell: ported.shellClass !== null,
        surface: ported.surfaceId !== null,
        blocks: ported.blocks,
        rail: ported.rail,
        chrome: ported.inspector,
        exportSheet: ported.exportSheet,
      }),
    ).toEqual({
      complete: true,
      surfaces: ["block-list", "outline-rail", "chrome", "export-sheet"],
    });
  } finally {
    await server.stop();
    copy.stop();
  }
});
