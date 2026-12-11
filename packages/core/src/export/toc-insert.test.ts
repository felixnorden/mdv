import { Array as Arr, String as Str } from "effect";
import { describe, expect, it } from "vitest";

import type { Block, DocumentModel } from "../render/document.ts";
import type { ExportBlock } from "./document.ts";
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

const blocks: readonly ExportBlock[] = [
  { id: "a", html: '<h2 id="first">First</h2>' },
  { id: "b", html: "<p>One</p>" },
  { id: "c", html: '<h2 id="second">Second</h2>' },
];

const navCount = (list: readonly ExportBlock[]): number =>
  Arr.filter(list, (entry) => Str.includes(entry.html, "<nav")).length;

describe("toc insertion", () => {
  it("adds the built list once, as its own block after the first heading block", () => {
    const list = insertDocumentToc({
      model: model([heading("first", "First")]),
      blocks,
      options,
    });

    expect(navCount(list)).toBe(1);
    expect(list).toHaveLength(blocks.length + 1);
    expect(list[0]?.id).toBe("a");
    expect(list[0]?.html).toContain('<h2 id="first">First</h2>');
    expect(list[1]?.id).toBe("mdv-toc");
    expect(list[1]?.html).toContain("<nav");
    expect(list[1]?.html).toContain('href="#third"');
    expect(list[2]?.id).toBe("b");
  });

  it("adds nothing when the source already carried a marker", () => {
    const expanded = { ...model([heading("first", "First")]), blocks: [block("toc", [])] };
    const list = insertDocumentToc({ model: expanded, blocks, options });

    expect(navCount(list)).toBe(0);
    expect(list).toEqual(blocks);
  });

  it("adds nothing when the document has no headings", () => {
    const list = insertDocumentToc({
      model: { ...model([paragraph("Only text")]), headings: [] },
      blocks: [{ id: "a", html: "<p>Only text</p>" }],
      options,
    });

    expect(navCount(list)).toBe(0);
  });

  it("adds nothing when the option is off", () => {
    const list = insertDocumentToc({
      model: model([heading("first", "First")]),
      blocks,
      options: { ...options, toc: false },
    });

    expect(list).toEqual(blocks);
  });
});
