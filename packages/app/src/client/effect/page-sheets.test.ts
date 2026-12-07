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
    (match) => basename(match[1] as string),
  );

describe("the page sheets", () => {
  it("loads the same sheets in the same order as today's page", () => {
    expect(sheetsOf("effect/main.ts")).toEqual(sheetsOf("main.tsx"));
  });

  it("carries the math sheet the markup needs", () => {
    // Stated separately, so a shared omission fails here rather than as two
    // equal, incomplete lists.
    expect(sheetsOf("effect/main.ts")).toContain("katex.min.css");
  });
});
