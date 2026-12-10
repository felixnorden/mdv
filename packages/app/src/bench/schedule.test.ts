import { describe, expect, it } from "vitest";

import {
  REPEATS,
  schedule,
  scheduleCounts,
  WindowLease,
  WindowOverlap,
  type Window,
} from "./schedule.ts";

const windows = schedule();

const fake = (overrides: Partial<Window>): Window => ({
  index: 0,
  kind: "measure",
  condition: "unthrottled",
  cpuRate: 1,
  repeat: 1,
  iteration: 0,
  context: 0,
  ...overrides,
});

describe("schedule", () => {
  it("puts the capture before every other window", () => {
    const capture = windows.find((window) => window.kind === "capture");
    const others = windows.filter((window) => window.kind !== "capture");
    expect(capture).toBeDefined();
    expect(capture!.index).toBeLessThan(Math.min(...others.map((window) => window.index)));
  });

  it("refuses to open a measured window while a warmup is open", () => {
    const lease = new WindowLease();
    lease.openWindow(fake({ kind: "warmup" }));
    expect(() => lease.openWindow(fake({ kind: "measure" }))).toThrow(WindowOverlap);
    lease.close();
    expect(() => lease.openWindow(fake({ kind: "measure" }))).not.toThrow();
  });

  it("gives every window its own context and reuses none", () => {
    expect(new Set(windows.map((window) => window.context)).size).toBe(windows.length);
    expect(windows.map((window) => window.context)).toEqual(windows.map((_, index) => index));
  });

  it("runs one warmup and the measured windows per repeat, in order", () => {
    for (let repeat = 1; repeat <= REPEATS; repeat += 1) {
      const ofRepeat = windows.filter(
        (window) => window.repeat === repeat && window.kind !== "capture",
      );
      expect(ofRepeat[0]?.kind).toBe("warmup");
      expect(ofRepeat.filter((window) => window.kind === "measure")).toHaveLength(20);
    }
  });

  it("fixes the counts one page and one condition make", () => {
    expect(scheduleCounts(windows)).toEqual({
      capture: 1,
      warmup: 4,
      measure: 80,
      total: 85,
    });
  });

  it("measures the one condition at 1x", () => {
    expect(windows.every((window) => window.cpuRate === 1)).toBe(true);
    expect(windows.every((window) => window.condition === "unthrottled")).toBe(true);
  });

  it("takes the iteration count from the caller, and defaults to the plan's", () => {
    expect(scheduleCounts(schedule({ iterations: 2 })).measure).toBe(2 * REPEATS);
    expect(scheduleCounts(schedule()).measure).toBe(20 * REPEATS);
  });

  it("is deterministic", () => {
    expect(schedule()).toEqual(schedule());
  });
});
