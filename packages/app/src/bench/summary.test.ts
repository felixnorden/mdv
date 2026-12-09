import { describe, expect, it } from "vitest";

import type { Reading } from "./collectors.ts";
import type { Window } from "./schedule.ts";
import { statOf, summarise, type RunDirectory } from "./summary.ts";

const reading = (metricFamily: Reading["metricFamily"], value: number): Reading => ({
  fixtureFamily: "render-1mb",
  metricFamily,
  value,
  unit: metricFamily === "heap" ? "bytes" : "ms",
});

const window = (overrides: Partial<Window>): Window => ({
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

const run = (windows: RunDirectory["windows"], mode: "calibration" | "verdict"): RunDirectory => ({
  identity: {
    machine: "test",
    release: "test",
    cpu: "test",
    commit: "test",
    branch: "test",
    fixture: "render-1mb",
    fixtureFamily: "render-1mb",
    fixtureDigest: "digest",
    mode,
  },
  windows,
});

describe("summary", () => {
  it("discards warmups and keeps the measured sample count", () => {
    const summary = summarise(
      run(
        [
          { window: window({ kind: "warmup" }), readings: [reading("patch-latency", 999)] },
          { window: window({ iteration: 0 }), readings: [reading("patch-latency", 10)] },
          { window: window({ iteration: 1 }), readings: [reading("patch-latency", 20)] },
        ],
        "calibration",
      ),
    );
    expect(summary.counts.discarded).toBe(1);
    expect(summary.counts.measured).toBe(2);
    expect(statOf(summary, "patch-latency", "react", "unthrottled")?.median).toBe(15);
    expect(summary.discarded[0]?.value).toBe(999);
  });

  it("stamps the mode it was given", () => {
    const summary = summarise(run([], "calibration"));
    expect(summary.mode).toBe("calibration");
  });

  it("marks a metric not in the comparable set", () => {
    const summary = summarise(
      run(
        [
          { window: window({ arm: "react" }), readings: [reading("patch-latency", 10)] },
          { window: window({ arm: "effect" }), readings: [reading("patch-latency", 20)] },
        ],
        "verdict",
      ),
      { comparable: new Set(["gesture-latency"] as const) },
    );
    expect(statOf(summary, "patch-latency", "effect", "unthrottled")?.comparable).toBe(false);
  });

  it("computes MAD per arm and condition", () => {
    const summary = summarise(
      run(
        [
          { window: window({ iteration: 0 }), readings: [reading("scroll-p95", 10)] },
          { window: window({ iteration: 1 }), readings: [reading("scroll-p95", 10)] },
          { window: window({ iteration: 2 }), readings: [reading("scroll-p95", 50)] },
        ],
        "calibration",
      ),
    );
    expect(statOf(summary, "scroll-p95", "react", "unthrottled")?.mad).toBe(0);
  });
});
