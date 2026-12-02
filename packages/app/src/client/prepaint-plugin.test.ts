import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { HtmlTagDescriptor } from "vite";

import { APPEARANCE_SEED_TOKEN } from "../appearance-seed.ts";
import { prepaint } from "../../vite-plugin-prepaint.ts";
import { PAGE_THEMES } from "./page-theme.ts";

const clientDir = fileURLToPath(new URL(".", import.meta.url));
const indexHtml = readFileSync(path.join(clientDir, "index.html"), "utf8");

type Handler = (html: string) => readonly HtmlTagDescriptor[];

const injectedTags = (): readonly HtmlTagDescriptor[] => {
  const hook = prepaint().transformIndexHtml as unknown as Handler;
  return hook(indexHtml);
};

describe("prepaint", () => {
  it("injects the snippet after the seed line, before the module script", () => {
    const script = injectedTags().find((tag) => tag.tag === "script");
    const children = script?.children;
    const snippet = typeof children === "string" ? children : "";

    // The seed must exist first: the snippet reads it on the same parse pass.
    expect(script?.injectTo).toBe("head");
    expect(indexHtml).toContain(APPEARANCE_SEED_TOKEN);
    expect(snippet).toContain("sessionStorage");
    expect(snippet).toContain("__mdvAppearance");
    for (const theme of PAGE_THEMES) expect(snippet).toContain(`"${theme.name}"`);

    const rendered = indexHtml.replace("</head>", `<script>${snippet}</script></head>`);
    const seed = rendered.indexOf(APPEARANCE_SEED_TOKEN);
    const injected = rendered.indexOf(snippet);
    const head = rendered.indexOf("<head>");
    const headEnd = rendered.indexOf("</head>");
    const moduleScript = rendered.indexOf('<script type="module"');

    expect(seed).toBeGreaterThan(head);
    expect(injected).toBeGreaterThan(seed);
    expect(injected).toBeLessThan(headEnd);
    expect(injected).toBeLessThan(moduleScript);
  });
});
