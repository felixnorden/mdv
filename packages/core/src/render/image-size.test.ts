import { it } from "@effect/vitest";
import { Array as Arr, Schema, String as Str } from "effect";
import MarkdownIt from "markdown-it";
import { describe, expect } from "vitest";

import { createMarkdownIt } from "./blocks.ts";
import { parseImageSize } from "./image-size.ts";
import { defaultRenderOptions } from "./options.ts";

const markdownIt = createMarkdownIt(defaultRenderOptions);

describe("parseImageSize", () => {
  it("parses both dimensions", () => {
    expect(parseImageSize("=120x80")).toEqual({ width: 120, height: 80 });
  });

  it("parses a width alone and a height alone", () => {
    expect(parseImageSize("=120x")).toEqual({ width: 120, height: null });
    expect(parseImageSize("=x80")).toEqual({ width: null, height: 80 });
  });

  it("parses a bare number as the width", () => {
    expect(parseImageSize("=120")).toEqual({ width: 120, height: null });
  });

  it("allows spaces around the equals sign and around x", () => {
    expect(parseImageSize("= 120x80")).toEqual({ width: 120, height: 80 });
    expect(parseImageSize("=120 x 80")).toEqual({ width: 120, height: 80 });
  });

  it("ignores a zero or negative side", () => {
    expect(parseImageSize("=0x80")).toEqual({ width: null, height: 80 });
    expect(parseImageSize("=-1x80")).toEqual({ width: null, height: 80 });
  });

  it("ignores a count too large for the attribute to carry", () => {
    // The digits are unbounded, so this reads as `Infinity`; a plain `> 0`
    // would have written `width="Infinity"`.
    expect(parseImageSize(`=${Str.repeat("9", 400)}x80`)).toEqual({ width: null, height: 80 });
    expect(parseImageSize("=9007199254740992x80")).toEqual({ width: null, height: 80 });
    expect(parseImageSize("=9007199254740991x80")).toEqual({
      width: 9007199254740991,
      height: 80,
    });
  });

  it("returns null for anything else", () => {
    expect(parseImageSize("")).toBeNull();
    expect(parseImageSize("=abc")).toBeNull();
    expect(parseImageSize("120")).toBeNull();
    expect(parseImageSize("=0")).toBeNull();
  });

  const GeneratedSpec = Schema.Struct({
    width: Schema.Int,
    height: Schema.Int,
    shape: Schema.Literals(["width", "both", "height"]),
  });

  it.prop(
    "normalizes every generated spec to a positive side or null",
    [GeneratedSpec],
    ([input]) => {
      const spec =
        input.shape === "width"
          ? `=${input.width}`
          : input.shape === "both"
            ? `=${input.width}x${input.height}`
            : `=x${input.height}`;
      const expectedWidth = input.shape === "height" ? null : input.width > 0 ? input.width : null;
      const expectedHeight =
        input.shape === "width" ? null : input.height > 0 ? input.height : null;

      expect(parseImageSize(spec)).toEqual(
        expectedWidth === null && expectedHeight === null
          ? null
          : { width: expectedWidth, height: expectedHeight },
      );
    },
  );
});

describe("the image-size rule", () => {
  /** The part of a parser this differential test reads. */
  type ShapeParser = {
    parse: (
      source: string,
      env: Record<string, unknown>,
    ) => readonly {
      readonly type: string;
      readonly tag: string;
      readonly attrs: readonly unknown[] | null;
      readonly content: string;
      readonly children: readonly { readonly type: string; readonly content: string }[] | null;
    }[];
  };

  /** The token shape, so two parser instances can be compared. */
  const shapeOf = (source: string, parser: ShapeParser = markdownIt) =>
    Arr.map(parser.parse(source, {}), (token) => ({
      type: token.type,
      tag: token.tag,
      attrs: token.attrs,
      content: token.content,
      children: Arr.map(token.children ?? [], (child) => [child.type, child.content]),
    }));

  it("produces exactly markdown-it's tokens when no size spec is present", () => {
    const bare = new MarkdownIt({ html: true, linkify: true, breaks: false });
    const source = '![alt *text*](image.png "title")';

    expect(shapeOf(source)).toEqual(shapeOf(source, bare));
  });
});
