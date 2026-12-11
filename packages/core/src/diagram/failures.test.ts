import { Array as Arr, Order, Record as Rec } from "effect";
import { describe, expect, it } from "vitest";

import { DIAGRAM_FAILURES, sentenceFor } from "./failures.ts";

describe("DIAGRAM_FAILURES", () => {
  it("holds exactly five sentences when the class list is read", () => {
    const entries = Rec.toEntries(DIAGRAM_FAILURES);

    expect(
      Arr.sort(
        Arr.map(entries, ([failure]) => failure),
        Order.String,
      ),
    ).toEqual(["rejected", "uncovered", "undrawn", "unregistered", "untranslatable"]);
    expect(new Set(Arr.map(entries, ([, sentence]) => sentence)).size).toBe(5);

    for (const [, sentence] of entries) {
      expect(sentence, sentence).not.toContain(".");
      expect(sentence, sentence).not.toContain("Pele");
    }
  });
});

describe("sentenceFor", () => {
  it("appends a stable line note when a position is supplied", () => {
    expect(sentenceFor("rejected", 12)).toBe(`${DIAGRAM_FAILURES.rejected} (line 12).`);
  });
});
