// @effect-diagnostics asyncFunction:off
/**
 * Slice 14's browser evidence: an edit to the source file arrives as a patch,
 * the reading surface gains the changed block, and the `preview:patch` anchor
 * exists for the measurement. The ported arm is opened through its own config
 * (`playwright.effect.config.ts`), outside `bun run check`.
 */
import { appendFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { copyFixture, startPreview } from "../e2e/preview-server.ts";

const idsOf = (page: import("@playwright/test").Page): Promise<readonly string[]> =>
  page.evaluate(() => {
    // The wrappers, not the id attribute: an attribute selector cannot see the
    // defect this read exists for, a wrapper that lost its id.
    const surface = document.querySelector("#preview-document");
    if (surface === null) throw new Error("no reading surface");
    return [...surface.children].map((node) => {
      const id = node.getAttribute("data-block-id");
      if (id === null) throw new Error("a block wrapper has no id");
      return id;
    });
  });

test("a one-paragraph edit repaints the document and marks the patch", async ({ page }) => {
  const copy = copyFixture("fixtures/kitchen-sink.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(new URL("effect/index.html?arm=effect", server.url).href);
    await page.waitForSelector("#preview-document [data-block-id]", { state: "attached" });

    const before = await idsOf(page);
    expect(before.length).toBeGreaterThan(0);

    // The mark count before the edit: the resolving mark must be the next one,
    // which ties the bracket to this edit's message rather than to some mark.
    const marksBefore = await page.evaluate(
      () => performance.getEntriesByName("preview:patch").length,
    );

    // Install first, then wait for the page to confirm the observer is ticking,
    // so the edit cannot win the race and make the bracket vacuous.
    const installed = page.evaluate(
      () =>
        new Promise<boolean>((resolve) => {
          requestAnimationFrame(() => resolve(true));
        }),
    );
    // The observer runs before the edit, so the frame it reports is the frame
    // that first paints the patched text: the mark window then brackets the
    // paint instead of being read after it.
    const painted = page.evaluate(
      (previous: number) =>
        new Promise<{ foldAt: number; patchAt: number; paintAt: number }>((resolve, reject) => {
          const deadline = performance.now() + 15_000;
          const tick = (): void => {
            const text = document.querySelector("#preview-document")?.textContent ?? "";
            const patches = performance.getEntriesByName("preview:patch");
            // The edit's own mark is the one after the snapshot's, so the
            // bracket is tied to this message rather than to "some mark".
            if (patches.length > previous && text.includes("A patched paragraph.")) {
              const folds = performance.getEntriesByName("preview:fold");
              resolve({
                foldAt: folds.at(-1)?.startTime ?? -1,
                patchAt: patches[previous]?.startTime ?? -1,
                paintAt: performance.now(),
              });
              return;
            }
            if (performance.now() > deadline) {
              reject(new Error("the patched paragraph never painted"));
              return;
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
      marksBefore,
    );

    await installed;

    // The one edit: a new paragraph at the end of the document.
    appendFileSync(copy.file, "\n\nA patched paragraph.\n");

    const measured = await painted;
    expect(measured.foldAt).toBeGreaterThan(0);
    // The fold's mark precedes the edge's mark for this message; the paint is
    // the frame that resolution observed, which the text assertion above pins.
    // A `paintAt > patchAt` check would be true of any mark ever read and is
    // deliberately not asserted.
    expect(measured.patchAt).toBeGreaterThanOrEqual(measured.foldAt);
    expect(measured.patchAt).toBeLessThanOrEqual(measured.paintAt);

    const after = await idsOf(page);
    // The document grew by one block and kept every earlier block in place.
    expect(after.length).toBe(before.length + 1);
    expect(after.slice(0, before.length)).toEqual(before);
  } finally {
    await server.stop();
    copy.stop();
  }
});
