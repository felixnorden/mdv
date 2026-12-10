// @effect-diagnostics asyncFunction:off
/**
 * SS-6 and SS-7's browser evidence: an anchor stays in the page, an external
 * link leaves for a tab with no opener and no referrer, and a local Markdown
 * route opens the target buffer through the server's one sink.
 */
import { expect, test } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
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
  const dir = mkdtempSync(join(tmpdir(), "mdv-links-"));
  cpSync(fixtureDir, dir, { recursive: true });
  return {
    dir,
    text: readFileSync(join(dir, "source.md"), "utf8"),
    stop: () => rmSync(dir, { recursive: true, force: true }),
  };
};

const linkNamed = (page: import("@playwright/test").Page, text: string) =>
  page.locator("a", { hasText: text });

const openedPaths = (server: { serverFrames: () => readonly { readonly _tag: string }[] }) =>
  server
    .serverFrames()
    .flatMap((frame) =>
      frame._tag === "open" ? [frame as { readonly _tag: "open"; readonly path: string }] : [],
    );

test("SS-6: an anchor link scrolls within the page and never navigates", async ({ page }) => {
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    const before = await page.evaluate(() => ({
      url: location.href,
      length: history.length,
      y: window.scrollY,
      state: history.state,
    }));

    await linkNamed(page, "a section").click();
    await page.waitForFunction(() => location.hash === "#section-two");
    const after = await page.evaluate(() => ({
      url: location.href,
      length: history.length,
      y: window.scrollY,
      state: history.state,
      text: document.querySelector(".preview-body")?.textContent ?? "",
    }));

    expect(after.url).toBe(`${before.url}#section-two`);
    expect(after.text).toContain("Link targets");
    expect(after.text).toContain("Section two");
    expect(after.y).not.toBe(before.y);
    expect(after.length).toBe(before.length + 1);
    expect(after.state).toBeNull();
  } finally {
    await server.stop();
    fixture.stop();
  }
});

test("SS-6: an external link opens a tab with no handle back", async ({ page }) => {
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });
  const context = page.context();
  const referers: (string | undefined)[] = [];
  await context.route("https://example.com/**", async (route) => {
    referers.push(route.request().headers()["referer"]);
    await route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>external</title>external target",
    });
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");

    const [tab] = await Promise.all([
      context.waitForEvent("page"),
      linkNamed(page, "external").click(),
    ]);
    await tab.waitForLoadState();

    expect(await tab.evaluate(() => window.opener)).toBeNull();
    expect(tab.url()).toBe("https://example.com/link-targets");
    expect(referers).toHaveLength(1);
    expect(referers[0]).toBeUndefined();

    server.write({
      _tag: "document",
      editorProtocolVersion: 1,
      path: join(fixture.dir, "source.md"),
      text: `${fixture.text}\nAfter the popup.\n`,
    });
    await expect(page.locator(".preview-body")).toContainText("After the popup.");
  } finally {
    await server.stop();
    fixture.stop();
  }
});

test("SS-7: a click on a local Markdown route sends exactly one open", async ({ page }) => {
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    const before = await page.evaluate(() => ({ url: location.href, length: history.length }));

    await linkNamed(page, "to the target").click();
    await expect.poll(() => openedPaths(server)).toHaveLength(1);
    // A second frame would settle right behind the first; poll alone stops at one.
    await page.waitForTimeout(300);
    expect(openedPaths(server)).toHaveLength(1);

    const [open] = openedPaths(server);
    expect(open).toEqual({
      _tag: "open",
      editorProtocolVersion: 1,
      path: realpathSync(join(fixture.dir, "doc.md")),
    });
    expect(Object.keys(open ?? {})).toEqual(["_tag", "editorProtocolVersion", "path"]);
    expect(page.url()).toBe(before.url);
    expect(await page.evaluate(() => history.length)).toBe(before.length);
  } finally {
    await server.stop();
    fixture.stop();
  }
});

test("SS-7: a mapped route that does not resolve sends no open and does not navigate", async ({
  page,
}) => {
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    const before = page.url();

    await linkNamed(page, "missing target").click();
    await page.waitForTimeout(300);

    expect(openedPaths(server)).toEqual([]);
    expect(page.url()).toBe(before);
    await expect(page.locator(".preview-body")).toContainText("Link targets");
  } finally {
    await server.stop();
    fixture.stop();
  }
});

test("SS-7: an escaping reference is inert", async ({ page }) => {
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    const before = page.url();
    const outside = linkNamed(page, "outside");

    expect(await outside.getAttribute("href")).toBeNull();
    expect(await outside.getAttribute("data-mdv-link")).toBeNull();

    await outside.click();
    await page.waitForTimeout(300);

    expect(openedPaths(server)).toEqual([]);
    expect(page.url()).toBe(before);
  } finally {
    await server.stop();
    fixture.stop();
  }
});

test("SS-7: a marked route that names a directory sends no open", async ({ page }) => {
  const fixture = fixtureCopy();
  const server = await startEditorPage({
    document: { path: join(fixture.dir, "source.md"), text: fixture.text },
  });

  try {
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    const before = page.url();

    await linkNamed(page, "a directory").click();
    await page.waitForTimeout(300);

    expect(openedPaths(server)).toEqual([]);
    expect(page.url()).toBe(before);
  } finally {
    await server.stop();
    fixture.stop();
  }
});
