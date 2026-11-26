import { describe, expect, it } from "vitest";

import { reservationPx } from "./reservation.ts";

describe("reservationPx", () => {
  it("grows with the fence's line count when the family is flowchart", () => {
    const short = reservationPx("flowchart", 2);
    const long = reservationPx("flowchart", 9);

    expect(long).toBeGreaterThan(short);
    for (const value of [short, long]) {
      expect(Number.isInteger(value)).toBe(true);
      expect(value).toBeGreaterThanOrEqual(180);
      expect(value).toBeLessThanOrEqual(560);
    }
  });

  it("clamps to the documented number when the fence is long or empty", () => {
    expect(reservationPx("flowchart", 400)).toBe(560);
    expect(reservationPx("flowchart", 1)).toBe(180);
  });
});
