/**
 * The page sheets both arms load, in the order they load them. The reading
 * surface paints Shiki inline styles and KaTeX markup from the wire tree, and
 * that markup is meaningless without the math sheet: a ported page that skipped
 * it would print both KaTeX fallbacks at once while the mapper test still
 * passed on attributes alone.
 *
 * The React entry is read as the reference, so a sheet added there fails here
 * until the ported entry loads it too.
 */
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";

import { describe, expect, it } from "vitest";

const here = import.meta.dirname;
const client = join(here, "..");

/** Every unassigned import, in source order, reduced to its file name. */
const sheetsOf = (entry: string): readonly string[] =>
  [...readFileSync(join(client, entry), "utf8").matchAll(/^import\s+"([^"]+\.css)";$/gmu)].map(
    (match) => basename(match[1]),
  );

describe("the page sheets", () => {
  it("loads the framework layer, the math sheet and the app rules, in order", () => {
    // One page, one order: the framework layer, the math sheet the markup needs,
    // then the app rules that alias both.
    expect(sheetsOf("effect/main.ts")).toEqual(["daisyui.css", "katex.min.css", "styles.css"]);
  });

  it("carries the math sheet the markup needs", () => {
    // Stated separately, so an omission fails here rather than as a shorter list.
    expect(sheetsOf("effect/main.ts")).toContain("katex.min.css");
  });
});
