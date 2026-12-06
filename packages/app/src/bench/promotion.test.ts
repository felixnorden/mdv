import { describe, expect, it } from "vitest";

import { promote } from "./promotion.ts";

const clean = { purity: 2 as const, commands: 2 as const };

describe("promotion", () => {
  it("promotes a runtime win with clean hard dimensions", () => {
    expect(
      promote({ runtime: "win", rubrics: [{ slice: 13, hard: clean }], bundle: "ok" }),
    ).toEqual({ promotion: "promote" });
  });

  it("blocks promotion on a hard rubric zero despite a runtime win", () => {
    expect(
      promote({
        runtime: "win",
        rubrics: [{ slice: 13, hard: { purity: 0, commands: 2 } }],
        bundle: "ok",
      }),
    ).toEqual({
      promotion: "blocked-by-idiom",
      detail: "slice 13 hard dimension 1 = 0",
      escalateToDesign: false,
    });
  });

  it("escalates a hard-zero trend on the same dimension", () => {
    const promotion = promote({
      runtime: "win",
      rubrics: [
        { slice: 10, hard: { purity: 0, commands: 2 } },
        { slice: 13, hard: { purity: 0, commands: 1 } },
      ],
      bundle: "ok",
    });
    expect(promotion.promotion).toBe("blocked-by-idiom");
    if (promotion.promotion !== "blocked-by-idiom") return;
    expect(promotion.escalateToDesign).toBe(true);
  });

  it("leaves React standing on an inconclusive runtime, whatever the rubric says", () => {
    expect(
      promote({ runtime: "inconclusive", rubrics: [{ slice: 13, hard: clean }], bundle: "ok" }),
    ).toMatchObject({ promotion: "react-stands" });
  });

  it("blocks a win whose bundle guard fails", () => {
    expect(
      promote({ runtime: "win", rubrics: [{ slice: 13, hard: clean }], bundle: "fail" }),
    ).toMatchObject({ promotion: "blocked-by-bundle" });
  });
});
