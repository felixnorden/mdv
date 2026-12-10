// @effect-diagnostics asyncFunction:off
/**
 * SS-8 beyond ED-10's reload: a reported restore re-runs the one handshake, a
 * fragment entry steps back onto the same document, and the page adds no
 * history of its own. ED-10's reload case stays in scroll-sync.spec.ts.
 */
import { expect, test, type Page } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { startEditorPage } from "../e2e-harness/preview-server.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const fixtureDir = resolve(here, "../../../fixtures/link-targets");

const fixtureCopy = (): {
  readonly dir: string;
  readonly text: string;
  readonly stop: () => void;
} => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-restore-"));
  cpSync(fixtureDir, dir, { recursive: true });
  return {
    dir,
    text: readFileSync(join(dir, "source.md"), "utf8"),
    stop: () => rmSync(dir, { recursive: true, force: true }),
  };
};

const sentTags = (page: Page): string[] => {
  const tags: string[] = [];
  page.on("websocket", (socket) => {
    socket.on("framesent", (frame) => {
      const payload = JSON.parse(String(frame.payload)) as { readonly _tag?: unknown };
      // The RPC protocol's keep-alive is not part of a handshake.
      if (payload._tag === "Ping" || payload._tag === "Pong") return;
      if (typeof payload._tag === "string") tags.push(payload._tag);
    });
  });
  return tags;
};

const dispatchPageShow = (page: Page, persisted: boolean): Promise<void> =>
  page.evaluate((restored) => {
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: restored }));
  }, persisted);

test("SS-8: a reported restore re-runs the page's one handshake", async ({ page }) => {
  const tags = sentTags(page);
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    // The two wires name the handshake differently: today's page sends its
    // three frames, and the ported page opens one `document` request whose ack
    // the protocol answers with. The contract is that the page runs it again on
    // a reported restore, and not on an unreported one.
    await expect.poll(() => tags.length).toBeGreaterThan(0);
    const baseline = [...tags];
    expect(baseline[0] === "hello" || baseline[0] === "Request").toBe(true);
    expect(baseline.some((tag) => tag === "ack" || tag === "Ack")).toBe(true);

    await dispatchPageShow(page, false);
    await page.waitForTimeout(200);
    expect(tags).toEqual(baseline);

    await dispatchPageShow(page, true);
    // The port closes its old subscription with an interrupt before opening the
    // next one; today's page says the same thing with a second hello.
    const replay = baseline[0] === "Request" ? ["Interrupt", "Request", "Ack"] : baseline;
    await expect.poll(() => tags).toEqual([...baseline, ...replay]);
  } finally {
    await server.stop();
    fixture.stop();
  }
});

test("SS-8: an in-page anchor and a step back keep the same document", async ({ page }) => {
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    await page.evaluate(() => {
      document.documentElement.dataset.mdvProbe = "kept";
      window.scrollTo(0, 600);
    });
    const before = await page.evaluate(() => ({
      text: document.querySelector(".preview-body")?.textContent ?? "",
      y: window.scrollY,
    }));
    expect(before.y).toBeGreaterThan(0);

    await page.locator("a", { hasText: "a section" }).click();
    await page.waitForFunction(() => location.hash === "#section-two");
    await expect.poll(() => page.evaluate(() => window.scrollY)).not.toBe(before.y);

    await page.goBack();
    await page.waitForFunction(() => location.hash === "");

    // The scroll offset after a step back is the browser's own restoration; the
    // page owns the document, not the entry. §1.1 records that boundary.
    const after = await page.evaluate(() => ({
      text: document.querySelector(".preview-body")?.textContent ?? "",
      probe: document.documentElement.dataset.mdvProbe,
    }));
    expect(after.text).toBe(before.text);
    expect(after.probe).toBe("kept");
  } finally {
    await server.stop();
    fixture.stop();
  }
});

test("SS-8: the page creates no history entry and no history state", async ({ page }) => {
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    const before = await page.evaluate(() => ({
      length: history.length,
      state: history.state,
    }));

    server.write({
      _tag: "document",
      editorProtocolVersion: 1,
      path: join(fixture.dir, "source.md"),
      text: `${fixture.text}\nA history-free update.\n`,
    });
    await expect(page.locator(".preview-body")).toContainText("A history-free update.");
    const afterUpdate = await page.evaluate(() => ({
      length: history.length,
      state: history.state,
    }));

    await dispatchPageShow(page, true);
    const afterRestore = await page.evaluate(() => ({
      length: history.length,
      state: history.state,
    }));

    await page.locator("a", { hasText: "a section" }).click();
    await page.waitForFunction(() => location.hash === "#section-two");
    const afterAnchor = await page.evaluate(() => ({
      length: history.length,
      state: history.state,
    }));

    expect(afterUpdate.length).toBe(before.length);
    expect(afterUpdate.state).toBeNull();
    expect(afterRestore.length).toBe(before.length);
    expect(afterRestore.state).toBeNull();
    expect(afterAnchor.length).toBe(before.length + 1);
    expect(afterAnchor.state).toBeNull();
  } finally {
    await server.stop();
    fixture.stop();
  }
});
