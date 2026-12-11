import { Array as Arr, Option, Order, Result, String as Str } from "effect";
import type { ElementContent } from "hast";
import { describe, expect, it } from "vitest";

import type { Block, DocumentModel } from "../render/document.ts";
import { blockBodyHtml } from "../render/to-html.ts";
import {
  buildExportDocument,
  wrapExportBlock,
  type ExportBlock,
  type ExportParts,
} from "./document.ts";
import { EXPORT_BODY_CLASS } from "./names.ts";
import type { ExportOptions } from "./options.ts";

const options: ExportOptions = {
  pageSize: { name: "A4", orientation: null },
  margins: "20mm",
  header: true,
  footer: false,
  toc: false,
  printTheme: "light",
  codeSheets: { light: null, dark: null },
};

const element = (
  tagName: string,
  children: ElementContent[],
  properties: Record<string, string> = {},
): ElementContent => ({ type: "element", tagName, properties, children });

const block = (kind: Block["kind"], hash: string, hast: readonly ElementContent[]): Block => ({
  kind,
  range: { startLine: 1, endLine: 1 },
  hash,
  hast,
});

const model: DocumentModel = {
  title: "Notes",
  optionsHash: "0",
  headings: [{ sourceLevel: 2, id: "second", text: "Second", topLevel: true }],
  blocks: [
    block("heading", "a1", [element("h2", [{ type: "text", value: "Second" }], { id: "second" })]),
    block("paragraph", "b2", [element("p", [{ type: "text", value: "Body text" }])]),
    block("code", "c3", [element("pre", [{ type: "text", value: "const x = 1;" }])]),
  ],
};

const parts: ExportParts = {
  clientCss: "/*client*/",
  tokenCss: "/*tokens*/",
  userCss: [],
  scripts: {},
};

/** The model's blocks, wrapped exactly as the builder wraps them. */
const blocksOf = (source: DocumentModel): readonly ExportBlock[] =>
  Arr.filter(
    Arr.map(source.blocks, (entry) => ({ id: entry.hash, html: blockBodyHtml(entry) })),
    (entry) => entry.html !== "",
  );

const htmlOf = (input: {
  readonly model?: DocumentModel;
  readonly blocks?: readonly ExportBlock[];
  readonly parts?: ExportParts;
}): string => {
  const source = input.model ?? model;
  const built = buildExportDocument({
    model: source,
    options,
    blocks: input.blocks ?? blocksOf(source),
    parts: input.parts ?? parts,
  });
  if (Result.isFailure(built)) throw new Error(`expected a document, got ${built.failure.reason}`);
  return built.success;
};

const occurrences = (text: string, needle: string): number => Str.split(text, needle).length - 1;

/** A needle's offset in the page, or `-1` when the page does not carry it. */
const positionOf = (html: string, needle: string): number =>
  Option.getOrElse(Str.indexOf(html, needle), () => -1);

describe("export document", () => {
  it("puts the model's blocks under one main landmark in model order", () => {
    const html = htmlOf({});

    expect(occurrences(html, `<main class="${EXPORT_BODY_CLASS}">`)).toBe(1);
    // One wrapper per block, in the same order, each carrying its own id.
    expect(occurrences(html, '<div data-block-id="')).toBe(3);
    expect(positionOf(html, 'data-block-id="a1"')).toBeLessThan(
      positionOf(html, 'data-block-id="b2"'),
    );
    expect(positionOf(html, 'data-block-id="b2"')).toBeLessThan(
      positionOf(html, 'data-block-id="c3"'),
    );
    expect(positionOf(html, "<!doctype html>")).toBe(0);
    expect(Str.endsWith(Str.trimEnd(html), "</html>")).toBe(true);

    const heading = /<h1[^>]*>(.*?)<\/h1>/u.exec(html);
    expect(heading?.[1]).toBe("Notes");
    expect(occurrences(html, "<h1")).toBe(1);

    const order = Arr.map(["Second", "Body text", "const x = 1;"], (text) =>
      positionOf(html, text),
    );
    expect(order).toEqual(Arr.sort(order, Order.Number));
    expect(Arr.every(order, (index) => index > 0)).toBe(true);
  });

  it("authors the status attribute as pending before any script", () => {
    const html = htmlOf({ parts: { ...parts, scripts: { readiness: "/*r*/" } } });

    expect(html).toContain('data-mdv-export-status="pending"');
    expect(positionOf(html, 'data-mdv-export-status="pending"')).toBeLessThan(
      positionOf(html, "<script"),
    );
  });

  it("marks every inlined stylesheet with its slot", () => {
    const html = htmlOf({
      parts: {
        ...parts,
        userCss: [{ slot: "user-markdown", css: "/*user*/" }],
      },
    });

    const slots = Arr.map(
      [...Str.matchAll(html, /<style data-mdv-export-css="([^"]+)">/gu)],
      (match) => match[1],
    );

    expect(slots).toEqual(["client", "tokens", "user-markdown"]);
    expect(html).not.toContain('<link rel="stylesheet"');
  });

  it("refuses a body that contains a script element", () => {
    const built = buildExportDocument({
      model,
      options,
      blocks: [{ id: "x", html: "<p>a</p><script>alert(1)</script>" }],
      parts,
    });

    expect(built).toEqual(Result.fail({ reason: "document-script" }));
  });

  it("inlines one bundle per family the model names", () => {
    const withDiagram: DocumentModel = {
      ...model,
      blocks: [
        ...model.blocks,
        {
          kind: "diagram",
          range: { startLine: 4, endLine: 4 },
          hash: "d",
          hast: [],
          diagram: {
            family: "flowchart",
            syntax: "flowchart",
            coverage: "covered",
            source: "a",
            translated: "a",
          },
        },
      ],
    };
    const html = htmlOf({
      model: withDiagram,
      parts: {
        ...parts,
        families: [
          { name: "flowchart", bundle: "/*flow*/" },
          { name: "sequence", bundle: "/*seq*/" },
        ],
        scripts: { draw: "/*draw*/", readiness: "/*ready*/" },
      },
    });

    expect(occurrences(html, 'data-mdv-family="flowchart"')).toBe(1);
    expect(occurrences(html, 'data-mdv-family="sequence"')).toBe(0);
    expect(positionOf(html, 'data-mdv-family="flowchart"')).toBeLessThan(
      positionOf(html, 'data-mdv-export-script="draw"'),
    );
    expect(positionOf(html, 'data-mdv-export-script="draw"')).toBeLessThan(
      positionOf(html, 'data-mdv-export-script="readiness"'),
    );
  });

  it("emits no family script when the model names no diagram", () => {
    const html = htmlOf({
      parts: {
        ...parts,
        families: [{ name: "flowchart", bundle: "/*flow*/" }],
        scripts: { draw: "/*draw*/", readiness: "/*ready*/" },
      },
    });

    expect(occurrences(html, "data-mdv-family=")).toBe(0);
  });
});

describe("export block wrapper", () => {
  it("wraps one block in the reading surface's attribute and escapes the id", () => {
    expect(wrapExportBlock({ id: 'a"b', html: "<p>x</p>" })).toBe(
      '<div data-block-id="a&quot;b"><p>x</p></div>',
    );
  });
});
