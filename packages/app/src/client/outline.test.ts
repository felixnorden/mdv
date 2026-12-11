import type { BlockId, WireBlock } from "@mdv/core/protocol";
import { Array as Arr } from "effect";
import { describe, expect, it } from "vitest";

import type { HastNode } from "./hast-tree.ts";
import { activeOutlineId, outlineOf } from "./outline-derive.ts";

const block = (
  id: string,
  hast: readonly HastNode[],
  kind: WireBlock["kind"] = "heading",
): WireBlock => ({
  id: id as BlockId,
  hash: id,
  kind,
  range: { startLine: 1, endLine: 1 },
  hast,
});

const heading = (id: string, tagName: string, text: string, blockId = id): WireBlock =>
  block(blockId, [
    {
      type: "element",
      tagName,
      properties: id === "" ? {} : { id },
      children: [{ type: "text", value: text }],
    },
  ]);

const outlineOfBlocks = (...blocks: readonly WireBlock[]) =>
  outlineOf(
    Arr.map(blocks, (wireBlock) => wireBlock.id),
    new Map(Arr.map(blocks, (wireBlock) => [wireBlock.id, wireBlock])),
  );

describe("outlineOf", () => {
  it("lists section and subsection headings in block order", () => {
    const outline = outlineOfBlocks(
      heading("intro", "h2", "Introduction"),
      heading("setup", "h3", "Setup"),
      heading("detail", "h4", "Detail"),
      heading("usage", "h2", "Usage"),
    );

    expect(outline).toEqual([
      { id: "intro", text: "Introduction", level: 2 },
      { id: "setup", text: "Setup", level: 3 },
      { id: "usage", text: "Usage", level: 2 },
    ]);
  });

  it("renders a document h1 at level 2, because the toolbar owns the h1", () => {
    expect(outlineOfBlocks(heading("title", "h1", "Kitchen Sink"))).toEqual([
      { id: "title", text: "Kitchen Sink", level: 2 },
    ]);
  });

  it("reads inline children and collapses runs of space", () => {
    const inline = block("mixed", [
      {
        type: "element",
        tagName: "h2",
        properties: { id: "mixed" },
        children: [
          { type: "text", value: "  Read   the " },
          {
            type: "element",
            tagName: "code",
            children: [{ type: "text", value: "document" }],
          },
          { type: "text", value: " now  " },
        ],
      },
    ]);

    expect(outlineOfBlocks(inline)).toEqual([
      { id: "mixed", text: "Read the document now", level: 2 },
    ]);
  });

  it("finds a heading nested in another block", () => {
    const quote = block("quote", [
      {
        type: "element",
        tagName: "blockquote",
        children: [
          {
            type: "element",
            tagName: "h3",
            properties: { id: "quoted" },
            children: [{ type: "text", value: "Quoted" }],
          },
        ],
      },
    ]);

    expect(outlineOfBlocks(quote)).toEqual([{ id: "quoted", text: "Quoted", level: 3 }]);
  });

  it("skips a heading with no id, an empty one, or a duplicate id", () => {
    const outline = outlineOfBlocks(
      heading("", "h2", "No id"),
      heading("blank", "h2", "   "),
      heading("dup", "h2", "First", "first"),
      heading("dup", "h2", "Second", "second"),
    );

    expect(outline).toEqual([{ id: "dup", text: "First", level: 2 }]);
  });

  it("ignores an unknown hast shape and a block missing from the map", () => {
    const broken = { ...block("broken", []), hast: "not-a-tree" };
    const outline = outlineOf(["missing" as BlockId, broken.id], new Map([[broken.id, broken]]));

    expect(outline).toEqual([]);
  });
});

describe("activeOutlineId", () => {
  const positions = [
    { id: "one", top: 100 },
    { id: "two", top: 400 },
    { id: "three", top: 900 },
  ];

  it("picks the last heading at or above the reading line", () => {
    expect(activeOutlineId(positions, 80)).toBe("one");
    expect(activeOutlineId(positions, 400)).toBe("two");
    expect(activeOutlineId(positions, 1200)).toBe("three");
  });

  it("keeps the first heading before any section is read", () => {
    expect(activeOutlineId(positions, 0)).toBe("one");
  });

  it("returns null with no headings", () => {
    expect(activeOutlineId([], 0)).toBeNull();
  });
});
