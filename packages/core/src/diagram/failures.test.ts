import { describe, expect, it } from "vitest";

import { DIAGRAM_FAILURES, sentenceFor } from "./failures.ts";

describe("DIAGRAM_FAILURES", () => {
  it("holds exactly five sentences when the class list is read", () => {
    const entries = Object.entries(DIAGRAM_FAILURES);

    expect(entries.map(([failure]) => failure).toSorted()).toEqual([
      "rejected",
      "uncovered",
      "undrawn",
      "unregistered",
      "untranslatable",
    ]);
    expect(new Set(entries.map(([, sentence]) => sentence)).size).toBe(5);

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
