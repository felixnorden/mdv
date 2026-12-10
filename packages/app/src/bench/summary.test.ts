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
  context: 0,
  ...overrides,
});

const run = (windows: RunDirectory["windows"]): RunDirectory => ({
  identity: {
    machine: "test",
    release: "test",
    cpu: "test",
    commit: "test",
    branch: "test",
    fixture: "render-1mb",
    fixtureFamily: "render-1mb",
    fixtureDigest: "digest",
  },
  windows,
});

describe("summary", () => {
  it("discards warmups and keeps the measured sample count", () => {
    const summary = summarise(
      run([
        { window: window({ kind: "warmup" }), readings: [reading("patch-latency", 999)] },
        { window: window({ iteration: 0 }), readings: [reading("patch-latency", 10)] },
        { window: window({ iteration: 1 }), readings: [reading("patch-latency", 20)] },
      ]),
    );
    expect(summary.counts.discarded).toBe(1);
    expect(summary.counts.measured).toBe(2);
    expect(statOf(summary, "patch-latency", "unthrottled")?.median).toBe(15);
    expect(summary.discarded[0]?.value).toBe(999);
  });

  it("computes MAD over one page's samples", () => {
    const summary = summarise(
      run([
        { window: window({ iteration: 0 }), readings: [reading("scroll-p95", 10)] },
        { window: window({ iteration: 1 }), readings: [reading("scroll-p95", 10)] },
        { window: window({ iteration: 2 }), readings: [reading("scroll-p95", 50)] },
      ]),
    );
    expect(statOf(summary, "scroll-p95", "unthrottled")?.mad).toBe(0);
  });

  it("returns null for a metric no window measured", () => {
    const summary = summarise(run([{ window: window({}), readings: [reading("heap", 100)] }]));
    expect(statOf(summary, "patch-latency", "unthrottled")).toBeNull();
  });
});
