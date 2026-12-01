import type { ElementContent } from "hast";
import { describe, expect, it } from "vitest";

import type { Block, DocumentModel } from "../render/document.ts";
import { buildExportDocument, wrapExportBlock, type ExportParts } from "./document.ts";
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

const block = (kind: Block["kind"], hast: readonly ElementContent[]): Block => ({
  kind,
  range: { startLine: 1, endLine: 1 },
  hash: "0",
  hast,
});

const model: DocumentModel = {
  title: "Notes",
  optionsHash: "0",
  headings: [{ sourceLevel: 2, id: "second", text: "Second", topLevel: true }],
  blocks: [
    block("heading", [element("h2", [{ type: "text", value: "Second" }], { id: "second" })]),
    block("paragraph", [element("p", [{ type: "text", value: "Body text" }])]),
    block("code", [element("pre", [{ type: "text", value: "const x = 1;" }])]),
  ],
};

const parts: ExportParts = {
  clientCss: "/*client*/",
  tokenCss: "/*tokens*/",
  userCss: [],
  scripts: {},
};

const htmlOf = (input: {
  readonly model?: DocumentModel;
  readonly parts?: ExportParts;
}): string => {
  const built = buildExportDocument({
    model: input.model ?? model,
    options,
    parts: input.parts ?? parts,
  });
  if (!built.ok) throw new Error(`expected a document, got ${built.reason}`);
  return built.html;
};

const occurrences = (text: string, needle: string): number => text.split(needle).length - 1;

describe("export document", () => {
  it("puts the model's blocks under one main landmark in model order", () => {
    const html = htmlOf({});

    expect(occurrences(html, `<main class="${EXPORT_BODY_CLASS}">`)).toBe(1);
    expect(html.indexOf("<!doctype html>")).toBe(0);
    expect(html.trimEnd().endsWith("</html>")).toBe(true);

    const heading = /<h1[^>]*>(.*?)<\/h1>/u.exec(html);
    expect(heading?.[1]).toBe("Notes");
    expect(occurrences(html, "<h1")).toBe(1);

    const order = ["Second", "Body text", "const x = 1;"].map((text) => html.indexOf(text));
    expect(order).toEqual([...order].toSorted((left, right) => left - right));
    expect(order.every((index) => index > 0)).toBe(true);
  });

  it("authors the status attribute as pending before any script", () => {
    const html = htmlOf({ parts: { ...parts, scripts: { readiness: "/*r*/" } } });

    expect(html).toContain('data-mdv-export-status="pending"');
    expect(html.indexOf('data-mdv-export-status="pending"')).toBeLessThan(html.indexOf("<script"));
  });

  it("marks every inlined stylesheet with its slot", () => {
    const html = htmlOf({
      parts: {
        ...parts,
        userCss: [{ slot: "user-markdown", css: "/*user*/" }],
      },
    });

    const slots = [...html.matchAll(/<style data-mdv-export-css="([^"]+)">/gu)].map(
      (match) => match[1],
    );

    expect(slots).toEqual(["client", "tokens", "user-markdown"]);
    expect(html).not.toContain('<link rel="stylesheet"');
  });

  it("refuses a body that contains a script element", () => {
    const built = buildExportDocument({
      model,
      options,
      parts: { ...parts, bodyHtml: "<p>a</p><script>alert(1)</script>" },
    });

    expect(built).toEqual({ ok: false, reason: "document-script" });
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
    expect(html.indexOf('data-mdv-family="flowchart"')).toBeLessThan(
      html.indexOf('data-mdv-export-script="draw"'),
    );
    expect(html.indexOf('data-mdv-export-script="draw"')).toBeLessThan(
      html.indexOf('data-mdv-export-script="readiness"'),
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
