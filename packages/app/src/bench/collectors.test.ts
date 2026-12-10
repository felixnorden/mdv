import { describe, expect, it } from "vitest";

import {
  heapDelta,
  interactivityReading,
  mad,
  median,
  patchLatency,
  percentile,
  scrollReading,
} from "./collectors.ts";

describe("collectors", () => {
  it("takes the worst of the three gestures", () => {
    const reading = interactivityReading({ inspector: 30, toc: 90, export: 55 });
    expect(reading).toEqual({ value: 90, decidedBy: "toc", failed: [] });
  });

  it("records a failed gesture instead of dropping it", () => {
    const reading = interactivityReading({
      inspector: 30,
      toc: new Error("no row"),
      export: new Error("no trigger"),
    });
    expect(reading.value).toBe(30);
    expect(reading.decidedBy).toBe("inspector");
    expect(reading.failed).toEqual(["toc", "export"]);
  });

  it("reads patch latency from the last mark to the next paint", () => {
    expect(patchLatency([100, 300], 315)).toBe(15);
  });

  it("uses the 95th percentile of frame durations, not the mean", () => {
    const frames = [...Array.from({ length: 17 }, () => 8), 40, 50, 60];
    const reading = scrollReading(frames);
    expect(reading.p95).toBe(60);
    expect(reading.median).toBe(8);
    expect(reading.worst).toBe(60);
  });

  it("reports the heap delta after forced collections", () => {
    expect(heapDelta({ snapshot: 1000, after: 1400, collections: 2 })).toEqual({
      deltaBytes: 400,
      collections: 2,
    });
  });

  it("makes a negative heap delta unmeasurable, not a small win", () => {
    // The ported page released one inbound frame's text between the snapshots:
    // −356,740 B with MAD 0 on every sample of the deciding run.
    expect(heapDelta({ snapshot: 1400, after: 1000, collections: 2 }).deltaBytes).toBeNaN();
    expect(heapDelta({ snapshot: 1000, after: 1000, collections: 2 }).deltaBytes).toBe(0);
  });

  it("computes median, MAD and the nearest-rank percentile", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(mad([1, 2, 3, 4, 100])).toBe(1);
    expect(percentile([1, 2, 3, 4], 95)).toBe(4);
    expect(percentile([], 95)).toBeNaN();
  });
});
