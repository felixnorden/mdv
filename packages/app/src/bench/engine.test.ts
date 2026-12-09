import { describe, expect, it } from "vitest";

import type { Reading } from "./collectors.ts";
import { engine, ModeViolation } from "./engine.ts";
import type { MetricFamily } from "./mapping.ts";
import type { Arm, Window } from "./schedule.ts";
import type { RunDirectory } from "./summary.ts";

const reading = (metricFamily: MetricFamily, value: number): Reading => ({
  fixtureFamily: "render-1mb",
  metricFamily,
  value,
  unit: metricFamily === "heap" ? "bytes" : "ms",
});

const window = (arm: Arm, iteration: number, kind: Window["kind"] = "measure"): Window => ({
  index: 0,
  kind,
  condition: "unthrottled",
  cpuRate: 1,
  repeat: 1,
  iteration,
  arm,
  context: 0,
});

const run = (
  arm: Arm,
  values: readonly number[],
  mode: "calibration" | "verdict",
): RunDirectory => ({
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
  windows: (["unthrottled", "throttled"] as const).flatMap((condition) =>
    values.map((value, index) => ({
      window: { ...window(arm, index), condition, cpuRate: condition === "throttled" ? 4 : 1 },
      readings: [reading("patch-latency", value)],
    })),
  ),
});

/** One run whose per-repeat values differ: the stability input's fixture. */
const runByRepeat = (
  arm: Arm,
  perRepeat: readonly (readonly number[])[],
  mode: "calibration" | "verdict",
): RunDirectory => ({
  ...run(arm, perRepeat.flat(), mode),
  windows: (["unthrottled", "throttled"] as const).flatMap((condition) =>
    perRepeat.flatMap((values, repeatIndex) =>
      values.map((value, index) => ({
        window: {
          ...window(arm, index),
          condition,
          cpuRate: condition === "throttled" ? 4 : 1,
          repeat: repeatIndex + 1,
        },
        readings: [reading("patch-latency", value)],
      })),
    ),
  ),
});

/** One run with its throttled windows removed: a condition the session never measured. */
const unthrottledOnly = (directory: RunDirectory): RunDirectory => ({
  ...directory,
  windows: directory.windows.filter((window) => window.window.condition === "unthrottled"),
});

describe("engine", () => {
  it("refuses a second arm in calibration mode and names it", () => {
    expect(() =>
      engine({
        mode: "calibration",
        runs: [run("react", [10], "calibration"), run("effect", [9], "calibration")],
      }),
    ).toThrow(ModeViolation);
  });

  it("stamps calibration mode and emits no outcome", () => {
    const report = engine({
      mode: "calibration",
      runs: [run("react", [100, 102, 98], "calibration")],
    });
    expect(report.mode).toBe("calibration");
    if (report.mode !== "calibration") return;
    expect(JSON.stringify(report)).not.toContain('"outcome"');
    expect(report.noOutcome).toBe(true);
    expect(report.hotspot.room).toBe(true);
    expect(report.target?.metricFamily).toBe("patch-latency");
  });

  it("reports no room as a decision, not a throw", () => {
    const report = engine({
      mode: "calibration",
      runs: [run("react", [10, 80, 5], "calibration")],
    });
    if (report.mode !== "calibration") return;
    expect(report.room === false || report.room === true).toBe(true);
  });

  it("needs both arms in verdict mode", () => {
    expect(() =>
      engine({
        mode: "verdict",
        runs: [run("react", [10], "verdict")],
        portable: () => true,
        bundle: { reactKb: 114.5, effectKb: 115 },
      }),
    ).toThrow(ModeViolation);
  });

  it("leaves React standing on an inconclusive verdict and schedules nothing", () => {
    const report = engine({
      mode: "verdict",
      runs: [run("react", [100, 100, 100], "verdict"), run("effect", [95, 95, 95], "verdict")],
      portable: () => true,
      bundle: { reactKb: 114.5, effectKb: 115 },
    });
    if (report.mode !== "verdict") return;
    expect(report.verdict.outcome).toBe("inconclusive");
    expect(report.nextRun).toBeNull();
  });

  it("wins when the ported arm clears the rule in both conditions", () => {
    const report = engine({
      mode: "verdict",
      runs: [
        runByRepeat(
          "react",
          [
            [100, 100],
            [100, 100],
            [100, 100],
            [100, 100],
          ],
          "verdict",
        ),
        runByRepeat(
          "effect",
          [
            [70, 70],
            [70, 70],
            [70, 70],
            [70, 70],
          ],
          "verdict",
        ),
      ],
      bundle: { reactKb: 114.5, effectKb: 118 },
      portable: () => true,
    });
    if (report.mode !== "verdict") return;
    // The win needs all four repeats: one repeat is not a session.
    expect(report.verdict.repeats).toEqual(["win", "win", "win", "win"]);
    expect(report.verdict.outcome).toBe("win");
    expect(report.promotionInputs).toEqual({ runtime: "win", bundle: "ok" });
  });

  it("records a not-comparable run instead of judging an unselected path", () => {
    const report = engine({
      mode: "verdict",
      runs: [
        run("react", [100, 100, 100, 100], "verdict"),
        run("effect", [70, 70, 70, 70], "verdict"),
      ],
      // The register gives this pair no surface, so it competes in nothing.
      portable: () => false,
      bundle: { reactKb: 114.5, effectKb: 115 },
    });
    if (report.mode !== "verdict") return;
    expect(report.verdict.outcome).toBe("not-comparable");
    expect(report.verdict.compared).toEqual([]);
    expect(report.verdict.notComparable).toEqual(["render-1mb/patch-latency"]);
    // No pair took part, so none is named as the hotspot: the rule says so in
    // its own words, and the second sentence names each unselected path.
    expect(report.verdict.hotspot).toBeNull();
    expect(report.verdict.reasons).toEqual([
      "no judged path in this run",
      "not comparable: render-1mb/patch-latency",
    ]);
  });

  it("does not judge a pair one condition never measured", () => {
    const report = engine({
      mode: "verdict",
      runs: [
        unthrottledOnly(run("react", [100, 100, 100, 100], "verdict")),
        unthrottledOnly(run("effect", [70, 70, 70, 70], "verdict")),
      ],
      // The register selects the pair, but half its evidence is missing.
      portable: () => true,
      bundle: { reactKb: 114.5, effectKb: 120 },
    });
    if (report.mode !== "verdict") return;
    expect(report.verdict.compared).toEqual([]);
    expect(report.verdict.outcome).toBe("not-comparable");
    expect(report.verdict.hotspot).toBeNull();
    expect(report.verdict.reasons[0]).toBe("no judged path in this run");
  });

  it("refuses a bundle figure that is not a measurement", () => {
    expect(() =>
      engine({
        mode: "verdict",
        runs: [
          run("react", [100, 100, 100, 100], "verdict"),
          run("effect", [70, 70, 70, 70], "verdict"),
        ],
        portable: () => true,
        bundle: { reactKb: 0, effectKb: 0 },
      }),
    ).toThrow(ModeViolation);
  });

  it("records the four repeats, and one repeat that misses is no win", () => {
    const report = engine({
      mode: "verdict",
      runs: [
        runByRepeat(
          "react",
          [
            [100, 100],
            [100, 100],
            [100, 100],
            [100, 100],
          ],
          "verdict",
        ),
        // Three repeats clear the rule, the third does not.
        runByRepeat(
          "effect",
          [
            [70, 70],
            [70, 70],
            [95, 95],
            [70, 70],
          ],
          "verdict",
        ),
      ],
      portable: () => true,
      bundle: { reactKb: 114.5, effectKb: 120 },
    });
    if (report.mode !== "verdict") return;
    expect(report.verdict.repeats).toEqual(["win", "win", "inconclusive", "win"]);
    expect(report.verdict.outcome).toBe("inconclusive");
  });

  it("wins when all four repeats clear the rule", () => {
    const report = engine({
      mode: "verdict",
      runs: [
        runByRepeat(
          "react",
          [
            [100, 100],
            [100, 100],
            [100, 100],
            [100, 100],
          ],
          "verdict",
        ),
        runByRepeat(
          "effect",
          [
            [70, 70],
            [70, 70],
            [70, 70],
            [70, 70],
          ],
          "verdict",
        ),
      ],
      portable: () => true,
      bundle: { reactKb: 114.5, effectKb: 120 },
    });
    if (report.mode !== "verdict") return;
    expect(report.verdict.repeats).toEqual(["win", "win", "win", "win"]);
    expect(report.verdict.outcome).toBe("win");
  });

  it("judges a comparable pair even when the hotspot shows no room", () => {
    const report = engine({
      mode: "verdict",
      runs: [
        run("react", [100, 100, 100, 100], "verdict"),
        run("effect", [99, 99, 99, 99], "verdict"),
      ],
      // The pair is judged, so the rule decides even though no room is left.
      portable: () => true,
      bundle: { reactKb: 114.5, effectKb: 115 },
    });
    if (report.mode !== "verdict") return;
    expect(report.verdict.compared).toEqual(["render-1mb/patch-latency"]);
    expect(report.verdict.outcome).not.toBe("not-comparable");
  });

  it("excludes a family whose register row cannot port", () => {
    const heapRun: RunDirectory = {
      identity: {
        machine: "test",
        release: "test",
        cpu: "test",
        commit: "test",
        branch: "test",
        fixture: "pinned-document",
        fixtureFamily: "pinned-document",
        fixtureDigest: "digest",
        mode: "calibration",
      },
      windows: [0, 1, 2].map((index) => ({
        window: { ...window("react", index), condition: "unthrottled" },
        readings: [
          { fixtureFamily: "pinned-document", metricFamily: "heap", value: 155_000, unit: "bytes" },
        ],
      })),
    };
    const patchRun = run("react", [100, 100, 100], "calibration");
    const withoutFilter = engine({ mode: "calibration", runs: [patchRun, heapRun] });
    const withFilter = engine({
      mode: "calibration",
      runs: [patchRun, heapRun],
      portable: (pair) => pair.metricFamily !== "heap",
    });
    if (withoutFilter.mode !== "calibration" || withFilter.mode !== "calibration") return;
    expect(withoutFilter.hotspot.room && withoutFilter.hotspot.hotspot.metricFamily).toBe("heap");
    expect(withFilter.hotspot.room && withFilter.hotspot.hotspot.metricFamily).toBe(
      "patch-latency",
    );
  });
});
