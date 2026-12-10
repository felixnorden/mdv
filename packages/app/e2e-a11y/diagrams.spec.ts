// @effect-diagnostics asyncFunction:off
/**
 * RD-5's first browser evidence: one declared Mermaid fence becomes one drawing
 * inside the region the server reserved, the source stays hidden for copy, and
 * neither the console nor the network leaves the preview.
 */
import { sentenceFor } from "@mdv/core/protocol";
import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";

import { copyFixture, startPreview } from "../e2e-harness/preview-server.ts";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("a mermaid fence renders an svg inside the reserved region when the page paints", async ({
  page,
}) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);
  const consoleErrors: string[] = [];
  const requests: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("request", (request) => requests.push(request.url()));

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    await page.waitForSelector("[data-mdv-diagram] svg");

    const origin = new URL(server.url).origin;
    const remote = requests.filter((url) => new URL(url).origin !== origin);
    const drawings = await page
      .locator(
        '[data-block-id] [data-mdv-diagram="flowchart"][data-mdv-diagram-syntax="mermaid"] svg',
      )
      .count();
    const source = await page
      .locator('[data-mdv-diagram="flowchart"][data-mdv-diagram-syntax="mermaid"] pre code')
      .first()
      .textContent();
    const errorLines = await page
      .locator(
        '[data-mdv-diagram="flowchart"][data-mdv-diagram-state="drawn"] [data-mdv-diagram-error]',
      )
      .count();

    console.log(`diagrams: ${drawings} drawings, ${errorLines} error lines`);

    expect(drawings).toBe(1);
    expect(source).toBe("flowchart TD\n  A[Start] --> B[Done]\n");
    expect(errorLines).toBe(0);
    expect(remote).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("an unlabelled gantt fence renders an svg and a plain fence does not", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-mdv-diagram] svg");

    const drawings = await page.locator("[data-mdv-diagram] svg").count();
    const gantt = await page.locator('[data-mdv-diagram="gantt"] svg').count();
    const sequences = await page.locator('[data-mdv-diagram="sequence"] svg').count();
    const flowcharts = await page.locator('[data-mdv-diagram="flowchart"] svg').count();
    const fallbacks = await page.locator("[data-mdv-diagram-fallback]").count();
    const prose = await page.locator("pre.shiki code").allTextContents();

    expect(drawings).toBe(5);
    expect(gantt).toBe(1);
    expect(sequences).toBe(2);
    expect(flowcharts).toBe(2);
    expect(fallbacks).toBe(2);
    expect(prose).toContain("Just a paragraph.\n");
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a sequence-diagrams fence renders the same labels as its mermaid twin", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector('[data-mdv-diagram-syntax="sequence-diagrams"] svg');
    await page.waitForSelector(
      '[data-mdv-diagram="sequence"][data-mdv-diagram-syntax="mermaid"] svg',
    );

    const deprecated = page.locator('[data-mdv-diagram-syntax="sequence-diagrams"] svg');
    const twin = page.locator(
      '[data-mdv-diagram="sequence"][data-mdv-diagram-syntax="mermaid"] svg',
    );
    const labels = (await deprecated.textContent())?.replace(/\s+/gu, " ");
    const twinLabels = (await twin.textContent())?.replace(/\s+/gu, " ");

    expect(labels).toBe(twinLabels);
    expect(await deprecated.count()).toBe(1);
    expect(await twin.count()).toBe(1);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a flowchart fence renders one drawing and no deprecated text", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    const block = page.locator('[data-mdv-diagram-syntax="flowchart"]').first();
    await block.waitFor();
    await block.locator("svg").waitFor();

    const drawings = await block.locator("svg").count();
    const visible = await block.innerText();

    expect(drawings).toBe(1);
    expect(visible).not.toContain("=>");
    expect(visible).not.toContain("operation:");
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a plantuml fence shows its source and exactly one error line when it is out of scope", async ({
  page,
}) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-mdv-diagram-fallback]");

    const blocks = await page.locator("[data-mdv-diagram-fallback]").all();
    const sources: string[] = [];
    const sentences: string[] = [];

    for (const block of blocks) {
      sources.push((await block.locator("pre code").textContent()) ?? "");
      sentences.push((await block.locator("[data-mdv-diagram-error]").textContent()) ?? "");
      expect(await block.locator("[data-mdv-diagram-error]").count()).toBe(1);
      expect(await block.locator("svg").count()).toBe(0);
    }

    expect(sources).toEqual(["A -> B\n", "quadrantChart\n  A: 1, 2\n"]);
    expect(sentences).toHaveLength(2);
    expect(sentences[0]).not.toBe(sentences[1]);
  } finally {
    await server.stop();
    copy.stop();
  }
});
test("a diagram the renderer rejects shows one error line and keeps the blocks below it in place", async ({
  page,
}) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);
  const consoleErrors: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const paragraph = page.getByText("A paragraph after the rejected diagram stays where it was.");
    await paragraph.scrollIntoViewIfNeeded();
    const before = await paragraph.boundingBox();

    await page.waitForSelector('[data-mdv-diagram-state="failed"] [data-mdv-diagram-error]');
    const after = await paragraph.boundingBox();
    const lines = page.locator('[data-mdv-diagram-state="failed"] [data-mdv-diagram-error]');
    const text = await lines.textContent();

    expect(await lines.count()).toBe(1);
    expect(text).toBe(sentenceFor("rejected", 3));
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThanOrEqual(1);
    expect(consoleErrors).toEqual([]);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a hostile drawing leaves no console error and no remote request when adopted", async ({
  page,
}) => {
  const copy = copyFixture("fixtures/diagrams-hostile.md");
  const server = await startPreview(copy.file);
  const consoleErrors: string[] = [];
  const requests: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("request", (request) => requests.push(request.url()));

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-mdv-diagram] svg");

    const origin = new URL(server.url).origin;
    const remote = requests.filter((url) => new URL(url).origin !== origin);
    const html = await page.locator("[data-mdv-diagram] svg").innerHTML();

    expect(html).not.toMatch(/<script|<image|\son[a-z]+=|href="(?!#)/iu);
    expect(remote).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("the diagram control puts the fence source on the clipboard when clicked", async ({
  page,
}) => {
  const fixture = readFileSync(new URL("../../../fixtures/diagrams.md", import.meta.url), "utf8");
  const expected = /```sequence-diagrams\n([\s\S]*?)```/u.exec(fixture)?.[1] ?? "";
  expect(expected).toContain("A->B: hello");

  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector('[data-mdv-diagram-syntax="sequence-diagrams"] svg');

    const block = page.locator("[data-block-id]", {
      has: page.locator('[data-mdv-diagram-syntax="sequence-diagrams"]'),
    });
    // The cluster reveals on hover; the pointer must enter the block first.
    await block.hover();
    await block.getByRole("button", { name: "Copy sequence-diagrams fence source" }).click();

    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(expected);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a held module request shows a silent pending region and a released one shows the drawing once", async ({
  page,
}) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/flowchart-*.js", async (route) => {
    await gate;
    await route.continue();
  });
  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const pending = page
      .locator(
        '[data-mdv-diagram="flowchart"][data-mdv-diagram-syntax="mermaid"] [data-mdv-diagram-state="pending"]',
      )
      .first();
    await pending.waitFor();

    const silent = await pending.evaluate((node) => ({
      live: node.getAttribute("aria-live"),
      role: node.getAttribute("role"),
      busy: node.getAttribute("aria-busy"),
    }));
    const paragraph = page.getByText("A paragraph after it.");
    const before = await paragraph.boundingBox();

    await page.evaluate(() => {
      const target = document.querySelector(
        '[data-mdv-diagram="flowchart"][data-mdv-diagram-syntax="mermaid"]',
      );
      const counts = { added: 0, removed: 0 };
      (window as unknown as { __replacement: typeof counts }).__replacement = counts;
      if (target === null) return;
      new MutationObserver((records) => {
        for (const record of records) {
          counts.added += record.addedNodes.length;
          counts.removed += record.removedNodes.length;
        }
      }).observe(target, { childList: true });
    });

    // The held request waits on the gate; releasing it lets exactly one import through.
    release();
    await page.waitForSelector(
      '[data-mdv-diagram="flowchart"][data-mdv-diagram-syntax="mermaid"] svg',
    );
    const counts = await page.evaluate(
      () =>
        (window as unknown as { __replacement: { added: number; removed: number } }).__replacement,
    );
    const after = await paragraph.boundingBox();

    expect(silent).toEqual({ live: null, role: null, busy: null });
    expect(counts).toEqual({ added: 1, removed: 1 });
    expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThanOrEqual(1);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("no diagram code is requested during the first paint and the chunks arrive once after it", async ({
  page,
}) => {
  await page.addInitScript(() => {
    (window as unknown as { __paint: number | null }).__paint = null;
    requestAnimationFrame(() => {
      (window as unknown as { __paint: number | null }).__paint = performance.now();
    });
  });

  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector('[data-mdv-diagram="gantt"] svg');
    await page.waitForSelector('[data-mdv-diagram="sequence"] svg');

    const report = await page.evaluate(() => ({
      paint: (window as unknown as { __paint: number | null }).__paint,
      entries: performance
        .getEntriesByType("resource")
        .map((entry) => ({ name: entry.name, start: entry.startTime })),
    }));

    const chunks = report.entries.filter((entry) =>
      /\/assets\/(?:engine|sanitize|flowchart|gantt|sequence|pie|timeline)-[^/]+\.js$/u.test(
        entry.name,
      ),
    );
    const features = chunks.filter(
      (entry) => entry.name.includes("/engine-") || entry.name.includes("/sanitize-"),
    );
    const flowcharts = chunks.filter((entry) => entry.name.includes("/flowchart-"));
    const gantts = chunks.filter((entry) => entry.name.includes("/gantt-"));
    const absent = chunks.filter(
      (entry) => entry.name.includes("/pie-") || entry.name.includes("/timeline-"),
    );

    expect(report.paint).not.toBeNull();
    expect(features).toHaveLength(2);
    expect(flowcharts).toHaveLength(1);
    expect(gantts).toHaveLength(1);
    expect(absent).toEqual([]);
    for (const entry of chunks) {
      expect(entry.start, entry.name).toBeGreaterThan(report.paint ?? 0);
    }
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("editing a paragraph keeps the drawing's DOM node in place", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);
  const flowchart = '[data-mdv-diagram="flowchart"][data-mdv-diagram-syntax="mermaid"] svg';

  try {
    await page.goto(server.url);
    await page.waitForSelector(flowchart);

    await page.evaluate((selector) => {
      (window as unknown as { __svg?: Element | null }).__svg = document.querySelector(selector);
    }, flowchart);

    const source = readFileSync(copy.file, "utf8");
    writeFileSync(
      copy.file,
      source.replace("A paragraph after it.", "A paragraph after it. Edited."),
    );
    await page.waitForFunction(() => (document.body.textContent ?? "").includes("Edited."));

    const result = await page.evaluate((selector) => {
      const kept = (window as unknown as { __svg?: Element | null }).__svg;
      return {
        same: kept !== null && kept !== undefined && kept === document.querySelector(selector),
        connected: kept?.isConnected === true,
        drawings: document.querySelectorAll("[data-mdv-diagram] svg").length,
      };
    }, flowchart);

    expect(result.same).toBe(true);
    expect(result.connected).toBe(true);
    expect(result.drawings).toBe(5);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("every covered family draws one svg and no family shows an error line", async ({ page }) => {
  const copy = copyFixture("fixtures/render-fidelity/diagrams-first-line.md");
  const server = await startPreview(copy.file);
  const consoleErrors: string[] = [];
  const requests: string[] = [];

  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("request", (request) => requests.push(request.url()));

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-mdv-diagram] svg");
    await expect.poll(async () => page.locator("[data-mdv-diagram] svg").count()).toBe(11);

    const regions = await page.locator("[data-mdv-diagram]").count();
    const errorLines = await page.locator("[data-mdv-diagram-error]").count();
    const families = await page.evaluate(() =>
      [...document.querySelectorAll("[data-mdv-diagram]")].map((region) =>
        region.getAttribute("data-mdv-diagram"),
      ),
    );
    const adopted = await page.evaluate(() =>
      [...document.querySelectorAll("[data-mdv-diagram] svg")].map((svg) => ({
        url: (svg.innerHTML ?? "").includes("url(#"),
        defs: (svg.innerHTML ?? "").includes("<defs"),
      })),
    );

    const origin = new URL(server.url).origin;
    const remote = requests.filter((url) => new URL(url).origin !== origin);

    expect(regions).toBe(11);
    expect(new Set(families).size).toBe(11);
    expect(errorLines).toBe(0);
    expect(adopted.filter((entry) => entry.url || entry.defs)).toEqual([]);
    expect(remote).toEqual([]);
    expect(consoleErrors).toEqual([]);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("every undrawn and uncovered fence shows its source and exactly one error line", async ({
  page,
}) => {
  const copy = copyFixture("fixtures/render-fidelity/diagrams-uncovered.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-mdv-diagram-fallback]");

    const fallbacks = await page.locator("[data-mdv-diagram-fallback]").count();
    const errorLines = await page.locator("[data-mdv-diagram-error]").count();
    const perBlock = await page.evaluate(() =>
      [...document.querySelectorAll("[data-mdv-diagram-fallback]")].map(
        (block) => block.querySelectorAll("[data-mdv-diagram-error]").length,
      ),
    );

    expect(fallbacks).toBe(27);
    expect(errorLines).toBe(27);
    expect(perBlock.every((count) => count === 1)).toBe(true);
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("fixing a rejected fence hides the revealed source under the drawing", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    const failed = page.locator('[data-mdv-diagram-state="failed"]');
    await failed.waitFor();
    const blockId = await failed.evaluate((node) =>
      node.closest("[data-block-id]")?.getAttribute("data-block-id"),
    );
    expect(blockId).not.toBeNull();

    const revealed = await page
      .locator(`[data-block-id="${blockId}"] pre`)
      .evaluate((node) => (node as HTMLElement).hidden);
    expect(revealed).toBe(false);

    const source = readFileSync(copy.file, "utf8");
    writeFileSync(copy.file, source.replace("  subgraph one\n  A --> B\n", "  A --> B\n"));

    await page.waitForSelector(`[data-block-id="${blockId}"] [data-mdv-diagram] svg`);
    const hidden = await page
      .locator(`[data-block-id="${blockId}"] pre`)
      .evaluate((node) => (node as HTMLElement).hidden);
    const state = await page
      .locator(`[data-block-id="${blockId}"] [data-mdv-diagram]`)
      .getAttribute("data-mdv-diagram-state");

    expect(hidden).toBe(true);
    expect(state).toBe("drawn");
  } finally {
    await server.stop();
    copy.stop();
  }
});

test("a renderer line in a translated fence maps back to the author's line", async ({ page }) => {
  const copy = copyFixture("fixtures/diagrams-translated-line.md");
  const server = await startPreview(copy.file);

  try {
    await page.goto(server.url);
    const failed = page.locator('[data-mdv-diagram-state="failed"]');
    await failed.waitFor();

    const text = await failed.locator("[data-mdv-diagram-error]").textContent();
    const lines = await failed.locator("[data-mdv-diagram-error]").count();

    // The renderer rejected translated line 2; the author wrote it on line 1.
    expect(lines).toBe(1);
    expect(text).toBe(sentenceFor("rejected", 1));
  } finally {
    await server.stop();
    copy.stop();
  }
});
