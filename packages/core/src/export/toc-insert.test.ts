import { describe, expect, it } from "vitest";

import type { Block, DocumentModel } from "../render/document.ts";
import type { ExportOptions } from "./options.ts";
import { insertDocumentToc } from "./toc-insert.ts";

const options: ExportOptions = {
  pageSize: { name: "A4", orientation: null },
  margins: "20mm",
  header: true,
  footer: false,
  toc: true,
  printTheme: "light",
  codeSheets: { light: null, dark: null },
};

const block = (kind: Block["kind"], hast: Block["hast"]): Block => ({
  kind,
  range: { startLine: 1, endLine: 1 },
  hash: "0",
  hast,
});

const heading = (id: string, text: string): Block =>
  block("heading", [
    {
      type: "element",
      tagName: "h2",
      properties: { id },
      children: [{ type: "text", value: text }],
    },
  ]);

const paragraph = (text: string): Block =>
  block("paragraph", [
    { type: "element", tagName: "p", properties: {}, children: [{ type: "text", value: text }] },
  ]);

const model = (blocks: readonly Block[]): DocumentModel => ({
  title: null,
  optionsHash: "0",
  headings: [
    { sourceLevel: 2, id: "first", text: "First", topLevel: true },
    { sourceLevel: 2, id: "second", text: "Second", topLevel: true },
    { sourceLevel: 3, id: "third", text: "Third", topLevel: true },
  ],
  blocks,
});

const body = '<h2 id="first">First</h2>\n<p>One</p>\n<h2 id="second">Second</h2>';

describe("toc insertion", () => {
  it("adds the built list once when the option is on", () => {
    const html = insertDocumentToc({
      model: model([heading("first", "First")]),
      bodyHtml: body,
      options,
    });

    expect(html.split("<nav").length - 1).toBe(1);
    expect(html.indexOf("<nav")).toBeGreaterThan(html.indexOf("</h2>"));
    expect(html.indexOf("<nav")).toBeLessThan(html.indexOf('id="second"'));
    expect(html).toContain('href="#third"');
  });

  it("adds nothing when the source already carried a marker", () => {
    const expanded = { ...model([heading("first", "First")]), blocks: [block("toc", [])] };
    const html = insertDocumentToc({
      model: expanded,
      bodyHtml: `${body}\n<nav class="table-of-contents"></nav>`,
      options,
    });

    expect(html.split("<nav").length - 1).toBe(1);
  });

  it("adds nothing when the document has no headings", () => {
    const html = insertDocumentToc({
      model: { ...model([paragraph("Only text")]), headings: [] },
      bodyHtml: "<p>Only text</p>",
      options,
    });

    expect(html).not.toContain("<nav");
  });

  it("adds nothing when the option is off", () => {
    const html = insertDocumentToc({
      model: model([heading("first", "First")]),
      bodyHtml: body,
      options: { ...options, toc: false },
    });

    expect(html).not.toContain("<nav");
  });
});
