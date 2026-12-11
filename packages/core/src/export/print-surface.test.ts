import { Array as Arr, String as Str } from "effect";
import { describe, expect, it } from "vitest";

import type { ExportOptions } from "./options.ts";
import { printSurface } from "./print-surface.ts";

const options: ExportOptions = {
  pageSize: { name: "A4", orientation: null },
  margins: "20mm",
  header: true,
  footer: false,
  toc: false,
  printTheme: "light",
  codeSheets: { light: null, dark: null },
};

const COLOUR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/iu;

const occurrences = (text: string, needle: string): number => Str.split(text, needle).length - 1;

describe("print surface", () => {
  it("hides the toolbar, inspector, rail, overlays, and copy affordances", () => {
    const css = printSurface(options);

    for (const selector of [
      "header.mdv-toolbar",
      "nav.mdv-toc",
      ".mdv-inspector",
      ".mdv-sheet",
      ".mdv-scrim",
      ".mdv-skip-link",
      ".preview-status",
      "[data-mdv-actions]",
      "[data-mdv-copy-link]",
    ]) {
      expect(occurrences(css, selector), selector).toBe(1);
    }

    const hidden = Arr.filter(Str.split(css, "\n"), (line) => Str.includes(line, "display: none"));
    // Many chrome hides are legitimate; hiding content is not.
    const CHROME = [
      ".mdv-toolbar",
      ".mdv-toc",
      ".mdv-inspector",
      ".mdv-sheet",
      ".mdv-scrim",
      ".mdv-skip-link",
      ".preview-status",
      "[data-mdv-actions]",
      "[data-mdv-copy-link]",
    ];
    expect(hidden.length).toBeGreaterThan(0);
    for (const line of hidden) {
      expect(
        Arr.some(CHROME, (selector) => Str.includes(line, selector)),
        line,
      ).toBe(true);
    }
  });

  it("keeps code, table, and figure blocks off a page boundary", () => {
    const css = printSurface(options);

    expect(css).toContain("@media print");
    for (const tag of ["pre", "table", "figure"]) {
      expect(css).toMatch(new RegExp(`\\b${tag} \\{ break-inside: avoid; \\}`, "u"));
    }
    // Paper has no scroll box: a scrollport would print only its visible part.
    // `visible` is the one allowed value, because it undoes the screen's box.
    expect(css).not.toMatch(/\boverflow(?:-[xy])?\s*:\s*(?:auto|scroll|hidden)/u);
    expect(css).not.toContain("max-height");
  });

  it("wraps a fence and gives the header row its own padding back", () => {
    const css = printSurface(options);

    expect(css).toContain("pre, pre code { white-space: pre-wrap; overflow-wrap: anywhere; }");
    expect(css).toContain(
      ".preview-body table tr:first-child > :last-child { padding-inline-end: var(--mdv-cell-pad-inline, 0.75em); }",
    );
  });

  it("undoes the scroll boxes and wraps a table's cells so every column prints", () => {
    const css = printSurface(options);

    // The selector is the client's own: a narrower one loses the cascade to it.
    expect(css).toContain(
      ".preview-body > [data-block-id]:has(> :is(table, figure, [data-mdv-diagram])) { overflow: visible; }",
    );
    expect(css).toContain(".preview-body th, .preview-body td { overflow-wrap: anywhere; }");
  });

  it("introduces no colour literal and no second root", () => {
    const css = printSurface(options);

    expect(css).not.toMatch(COLOUR_LITERAL);
    expect(css).not.toMatch(/\bodklch?\(/iu);
    expect(css).not.toContain(":root");
    for (const name of Str.matchAll(css, /var\((--[a-z0-9-]+)\)/giu)) {
      expect(name[1], name[0]).toMatch(/^--(?:color|mdv)-/u);
    }
  });

  it("writes the configured page box", () => {
    const css = printSurface({
      ...options,
      pageSize: { name: "A4", orientation: "landscape" },
      margins: "10mm 20mm",
    });

    expect(css).toContain("@page { size: A4 landscape; margin: 10mm 20mm; }");
  });
});
