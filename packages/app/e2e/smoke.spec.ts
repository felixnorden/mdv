// @effect-diagnostics asyncFunction:off
/**
 * `bun run check:page`'s smoke run: axe-core over the ported page, once with
 * the sheet closed and once with it open, over the registered tag set.
 *
 * It reports and certifies nothing. The AR-1 evidence stays
 * `e2e-a11y/a11y.spec.ts` on today's page, and this file makes no parity claim:
 * the pass counts are attached to the report, not compared. The two assertions
 * it does make are about the instrument, not a verdict — the scan reached the
 * page, and it found no violation of a rule the register names.
 *
 * Outside `bun run check`, like the rest of the ported suite: it needs a build
 * and a running editor server.
 */
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { Array as Arr, Order } from "effect";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { copyFixture, startEditorPage } from "../e2e-harness/preview-server.ts";
import { AXE_TAGS } from "../e2e-a11y/axe-tags.ts";

type Scan = {
  readonly violations: readonly string[];
  readonly passes: readonly string[];
  readonly incomplete: readonly string[];
};

/**
 * The page at rest. A rule that measures colour computes it against what is
 * painted, and mid-fade the scrim is translucent: measured there, both arms fail
 * `color-contrast` on nodes that pass once the sheet has finished arriving. The
 * scan reads the settled page, so it judges the page and not the transition.
 */
const settle = (page: Page): Promise<unknown> =>
  page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished.catch(() => null))),
  );

/** One axe run: the rule ids it failed, passed and could not decide, in order. */
const scan = async (page: Page): Promise<Scan> => {
  const results = await new AxeBuilder({ page }).withTags([...AXE_TAGS]).analyze();
  return {
    violations: Arr.map(results.violations, (violation) => violation.id),
    passes: Arr.sort(
      Arr.map(results.passes, (pass) => pass.id),
      Order.String,
    ),
    incomplete: Arr.sort(
      Arr.map(results.incomplete, (row) => row.id),
      Order.String,
    ),
  };
};

test("the ported page reports no axe violation over the registered tags", async ({ page }) => {
  const fixture = copyFixture("fixtures/kitchen-sink.md");
  const text = readFileSync(fixture.file, "utf8");
  const dir = mkdtempSync(join(tmpdir(), "mdv-axe-smoke-"));
  const file = join(dir, "notes.md");
  writeFileSync(file, text);
  fixture.stop();
  // An editor-bound page, so the session, the toolbar's primary and the sheet
  // are all on the page the scan reads.
  const server = await startEditorPage({ document: { path: file, text } });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    await settle(page);

    const closed = await scan(page);
    // The scan reached the page: a rule set that matched nothing would pass an
    // empty-violation assertion for the wrong reason.
    expect(closed.passes.length).toBeGreaterThan(0);
    expect(closed.violations).toEqual([]);

    const trigger = page.getByRole("button", { name: "Export", exact: true });
    await expect(trigger).toBeVisible();
    await trigger.click();
    await expect(page.locator("#preview-export")).toHaveAttribute("data-state", "open");
    await settle(page);

    const open = await scan(page);
    expect(open.passes.length).toBeGreaterThan(0);
    expect(open.violations).toEqual([]);

    // The report is the record: the rule set, what it reached and what it left
    // undecided, beside the run. `AXE_SMOKE_RECORD=1` writes it where the slice
    // keeps it, so the committed file and the run are the same code path.
    const report = JSON.stringify({ tags: AXE_TAGS, closed, open }, null, 2);
    await test.info().attach("axe-smoke.json", { contentType: "application/json", body: report });
    if (process.env.AXE_SMOKE_RECORD === "1") {
      writeFileSync(
        new URL("../../../docs/effect-ui/axe-smoke.json", import.meta.url),
        `${report}\n`,
      );
    }
  } finally {
    await server.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
