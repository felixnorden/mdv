import { describe, expect, it } from "vitest";

import { pageBoxCss } from "./page-box.ts";

describe("page box", () => {
  it("writes the size and no orientation word when none is given", () => {
    expect(pageBoxCss({ pageSize: { name: "A4", orientation: null }, margins: "20mm" })).toBe(
      "@page { size: A4; margin: 20mm; }",
    );
  });

  it("appends the orientation word when the value carried one", () => {
    expect(
      pageBoxCss({ pageSize: { name: "A4", orientation: "landscape" }, margins: "20mm" }),
    ).toBe("@page { size: A4 landscape; margin: 20mm; }");
  });

  it("passes a four-side margin shorthand through unchanged", () => {
    expect(
      pageBoxCss({ pageSize: { name: "Letter", orientation: null }, margins: "10mm 20mm" }),
    ).toContain("margin: 10mm 20mm;");
  });
});
