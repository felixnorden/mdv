// @effect-diagnostics asyncFunction:off
/**
 * PF-4's editor-path clause, non-baseline: twenty document frames through the
 * editor harness, last `preview:patch` mark to the next double-rAF paint. The
 * figure excludes the adapter's 33 ms coalescing window; nothing is stored.
 */
import { expect, test, type Page } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { startEditorPage } from "../e2e/preview-server.ts";

const ITERATIONS = 20;
const BUDGET_MS = 100;

const p95 = (values: readonly number[]): number => {
  const sorted = [...values].toSorted((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * 0.95) - 1)] ?? 0;
};

const paragraphs = (marker: string): string =>
  `${["# Latency", ...Array.from({ length: 20 }, (_, index) => `Paragraph ${index} ${marker}`)].join("\n\n")}\n`;

const markToPaint = async (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const mark = performance
      .getEntriesByType("mark")
      .filter((entry) => entry.name === "preview:patch")
      .at(-1);
    await new Promise<void>((resolvePaint) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolvePaint())),
    );
    return performance.now() - (mark?.startTime ?? performance.now());
  });

test("PF-4: an editor-path document frame paints inside 100 ms p95", async ({ page }) => {
  const path = join(tmpdir(), "editor-latency.md");
  const server = await startEditorPage({
    document: { path, text: paragraphs("initial") },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const samples: number[] = [];
    for (let run = 0; run < ITERATIONS; run += 1) {
      server.write({
        _tag: "document",
        editorProtocolVersion: 1,
        path,
        text: paragraphs(`run-${run}`),
      });
      await page.waitForFunction(
        (marker) => document.body.textContent?.includes(marker) === true,
        `run-${run}`,
      );
      samples.push(await markToPaint(page));
    }

    const measured = p95(samples);
    console.log(`editor-path samples (ms): ${samples.map((ms) => ms.toFixed(2)).join(", ")}`);
    console.log(
      `editor path p95 ${measured.toFixed(2)} ms (excludes the adapter's 33 ms coalescing window)`,
    );

    expect(samples).toHaveLength(ITERATIONS);
    expect(measured).toBeLessThanOrEqual(BUDGET_MS);
  } finally {
    await server.stop();
  }
});
