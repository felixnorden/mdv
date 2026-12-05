import { describe, expect, it } from "vitest";

import { formatInstant } from "./instant.ts";

/** 2026-12-03T15:04:57Z, the instant the pinned phrases describe. */
const INSTANT = Date.UTC(2026, 11, 3, 15, 4, 57) / 1000;
const NOW = INSTANT * 1000;

const format = (style: "t" | "T" | "d" | "D" | "f" | "F" | "R", nowMillis = NOW) =>
  formatInstant({ instant: INSTANT, style, nowMillis });

describe("formatInstant", () => {
  it("renders each absolute style in UTC with one English set", () => {
    expect(format("t")).toBe("3:04 PM");
    expect(format("T")).toBe("3:04:57 PM");
    expect(format("d")).toBe("12/03/2026");
    expect(format("D")).toBe("December 3, 2026");
    expect(format("f")).toBe("December 3, 2026 at 3:04 PM");
    expect(format("F")).toBe("Thursday, December 3, 2026 at 3:04:57 PM");
  });

  it("is a pure function of the instant and the style", () => {
    expect(format("F")).toBe(format("F", NOW + 3_600_000));
  });

  it("renders the relative style from the render's single clock reading", () => {
    expect(format("R", INSTANT * 1000 + 7_200_000)).toBe("2 hours ago");
    // Phrase granularity: a second inside the same bucket changes nothing.
    expect(format("R", INSTANT * 1000 + 7_200_000 + 1_000)).toBe("2 hours ago");
  });

  it("uses the four relative buckets with singular forms", () => {
    const cases: readonly (readonly [number, string])[] = [
      [0, "a few seconds ago"],
      [30_000, "a few seconds ago"],
      [60_000, "1 minute ago"],
      [120_000, "2 minutes ago"],
      [3_600_000, "an hour ago"],
      [7_200_000, "2 hours ago"],
      [86_400_000, "a day ago"],
      [259_200_000, "3 days ago"],
      [-30_000, "in a few seconds"],
      [-60_000, "in a minute"],
      [-120_000, "in 2 minutes"],
      [-3_600_000, "in an hour"],
      [-7_200_000, "in 2 hours"],
      [-86_400_000, "in a day"],
      [-259_200_000, "in 3 days"],
    ];

    for (const [delta, phrase] of cases) {
      expect(format("R", NOW + delta)).toBe(phrase);
    }
  });
});
