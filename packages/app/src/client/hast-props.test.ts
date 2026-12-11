/**
 * The two case rewrites and the property projection: every input here is a name
 * a sanitised tree can carry, and the expected string is what the DOM and React
 * each have to receive. The mapper has no other test, so this one states the
 * equivalence the `Str` helpers stand in for.
 */
import { describe, expect, it } from "vitest";

import { domAttributes, parseStyle, toHyphenated, toReactProperties } from "./hast-props.ts";

describe("toHyphenated", () => {
  const cases: readonly (readonly [string, string])[] = [
    ["dataFootnotes", "data-footnotes"],
    ["ariaHidden", "aria-hidden"],
    ["ariaDescribedBy", "aria-described-by"],
    ["colorScheme", "color-scheme"],
    ["backgroundColor", "background-color"],
    ["gridTemplateColumns", "grid-template-columns"],
    // A vendor prefix keeps its leading dash: CSS spells it, so the reader does too.
    ["WebkitTransform", "-webkit-transform"],
    ["WebkitFontSmoothing", "-webkit-font-smoothing"],
    ["MozOsxFontSmoothing", "-moz-osx-font-smoothing"],
    ["msOverflowStyle", "ms-overflow-style"],
    // The property as it already arrived, and the shape a custom property has.
    ["aria-label", "aria-label"],
    ["plain", "plain"],
  ];

  for (const [input, expected] of cases) {
    it(`rewrites ${input}`, () => {
      expect(toHyphenated(input)).toBe(expected);
    });
  }
});

describe("parseStyle", () => {
  it("camel-cases the property and keeps a custom property as written", () => {
    expect(parseStyle("background-color:red;--colour-x: 2px")).toEqual({
      backgroundColor: "red",
      "--colour-x": "2px",
    });
  });

  it("gives a vendor prefix its capital", () => {
    expect(parseStyle("-webkit-transform: rotate(1deg)")).toEqual({
      WebkitTransform: "rotate(1deg)",
    });
  });

  it("skips a declaration with no colon or no value", () => {
    expect(parseStyle("width;height:;:3")).toEqual({});
  });
});

describe("domAttributes", () => {
  it("writes the style back as the CSS the DOM carries", () => {
    expect(domAttributes({ style: { backgroundColor: "red", WebkitTransform: "none" } })).toEqual({
      style: "background-color:red;-webkit-transform:none",
    });
  });

  it("turns a class array into the attribute's text", () => {
    expect(domAttributes({ className: ["a", "b"] })).toEqual({ class: "a b" });
  });
});

describe("toReactProperties", () => {
  it("keeps the camelCase spelling React wants", () => {
    expect(toReactProperties({ style: "background-color:red" })).toEqual({
      style: { backgroundColor: "red" },
    });
  });
});
