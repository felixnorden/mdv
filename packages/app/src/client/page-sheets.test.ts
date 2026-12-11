/**
 * The page sheets and the order they load in. The reading surface paints Shiki
 * inline styles and KaTeX markup from the wire tree, and that markup is
 * meaningless without the math sheet: a page that skipped it would print both
 * KaTeX fallbacks at once while the mapper test still passed on attributes.
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { Array as Arr, String as Str } from "effect";
import { describe, expect, it } from "vitest";

const client = import.meta.dirname;

/** Every unassigned import, in source order, reduced to its file name. */
const sheetsOf = (entry: string): readonly string[] =>
  Arr.map(
    [...Str.matchAll(readFileSync(join(client, entry), "utf8"), /^import\s+"([^"]+\.css)";$/gmu)],
    (match) => basename(match[1]),
  );

describe("the page sheets", () => {
  it("loads the framework layer, the math sheet and the app rules, in order", () => {
    // One page, one order: the framework layer, the math sheet the markup needs,
    // then the app rules that alias both.
    expect(sheetsOf("main.ts")).toEqual(["daisyui.css", "katex.min.css", "styles.css"]);
  });

  it("carries the math sheet the markup needs", () => {
    // Stated separately, so an omission fails here rather than as a shorter list.
    expect(sheetsOf("main.ts")).toContain("katex.min.css");
  });
});
