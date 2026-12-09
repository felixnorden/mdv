import { describe, expect, it } from "vitest";

import { PAGE_ARMS, type PageArm } from "../page-arms.ts";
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
  arm: "react",
  context: 0,
  ...overrides,
});

describe("schedule", () => {
  it("puts each condition's capture before every other window of that condition", () => {
    for (const condition of ["unthrottled", "throttled"] as const) {
      const capture = windows.find(
        (window) => window.kind === "capture" && window.condition === condition,
      );
      const others = windows.filter(
        (window) => window.kind !== "capture" && window.condition === condition,
      );
      expect(capture).toBeDefined();
      expect(capture!.index).toBeLessThan(Math.min(...others.map((window) => window.index)));
    }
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

  it("alternates arm order every iteration and starts each repeat with its registered arm", () => {
    for (const repeat of REPEATS) {
      for (const condition of ["unthrottled", "throttled"] as const) {
        const measured = windows.filter(
          (window) =>
            window.kind === "measure" &&
            window.repeat === repeat.repeat &&
            window.condition === condition,
        );
        expect(measured[0]?.arm).toBe(repeat.first);
        for (let index = 0; index < measured.length; index += 2) {
          const firstOfIteration = measured[index];
          const secondOfIteration = measured[index + 1];
          expect(firstOfIteration?.arm).not.toBe(secondOfIteration?.arm);
          if (index >= 2) {
            expect(firstOfIteration?.arm).not.toBe(measured[index - 2]?.arm);
          }
        }
        const perArm = measured.filter((window) => window.arm === "react");
        expect(perArm).toHaveLength(condition === "unthrottled" ? 20 : 10);
      }
    }
  });

  it("fixes the counts the plan states", () => {
    expect(scheduleCounts(windows)).toEqual({
      capture: 2,
      warmup: 16,
      measure: 240,
      unthrottled: 160,
      throttled: 80,
      total: 258,
    });
  });

  it("measures the throttled condition at 4x and the unthrottled at 1x", () => {
    const throttled = windows.filter(
      (window) => window.kind === "measure" && window.condition === "throttled",
    );
    const unthrottled = windows.filter(
      (window) => window.kind === "measure" && window.condition === "unthrottled",
    );
    expect(throttled.every((window) => window.cpuRate === 4)).toBe(true);
    expect(unthrottled.every((window) => window.cpuRate === 1)).toBe(true);
  });

  it("is deterministic", () => {
    expect(schedule()).toEqual(schedule());
  });

  it("names the arm effect, and the bench label is a page arm", () => {
    // The typed map proves the bench label is a page arm name at compile time;
    // the runtime read proves no record kept the old label.
    const labels: readonly PageArm[] = [
      ...REPEATS.map((repeat) => repeat.first),
      ...windows.flatMap((window) => (window.arm === null ? [] : [window.arm])),
    ].map((arm) => arm);
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) expect(PAGE_ARMS).toContain(label);
    // The closed union is the proof: every label is a page arm and nothing else.
    expect(new Set(labels)).toEqual(new Set(PAGE_ARMS));
  });
});
