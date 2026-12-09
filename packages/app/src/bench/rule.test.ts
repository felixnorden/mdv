import { describe, expect, it } from "vitest";

import type { FixtureFamily, MetricFamily } from "./mapping.ts";
import { applyRule, RULE, type Comparison } from "./rule.ts";

const HOTSPOT = {
  fixtureFamily: "render-1mb" as FixtureFamily,
  metricFamily: "patch-latency" as MetricFamily,
};

const comparison = (
  metricFamily: MetricFamily,
  react: { median: number; mad: number },
  effect: { median: number; mad: number },
  options: {
    fixtureFamily?: FixtureFamily;
    comparable?: boolean;
    throttled?: { react: { median: number; mad: number }; effect: { median: number; mad: number } };
  } = {},
): Comparison => ({
  fixtureFamily: options.fixtureFamily ?? "render-1mb",
  metricFamily,
  comparable: options.comparable ?? true,
  conditions: {
    unthrottled: { react, effect },
    throttled: options.throttled ?? { react, effect },
  },
});

const base = {
  hotspot: HOTSPOT,
  comparisons: [comparison("patch-latency", { median: 100, mad: 3 }, { median: 79, mad: 3 })],
  bundle: { reactKb: 114.5, effectKb: 118 },
};

describe("rule", () => {
  it("wins on a 20% win in both conditions with 2x MAD", () => {
    expect(applyRule(base).outcome).toBe("win");
  });

  it("does not win when the throttled condition falls short", () => {
    const verdict = applyRule({
      ...base,
      comparisons: [
        comparison(
          "patch-latency",
          { median: 100, mad: 3 },
          { median: 79, mad: 3 },
          { throttled: { react: { median: 100, mad: 3 }, effect: { median: 81, mad: 3 } } },
        ),
      ],
    });
    expect(verdict.outcome).toBe("inconclusive");
    expect(verdict.reasons.join(" ")).toContain("throttled");
  });

  it("treats the MAD boundary exactly", () => {
    const win = applyRule({
      ...base,
      comparisons: [comparison("patch-latency", { median: 100, mad: 12 }, { median: 75, mad: 12 })],
    });
    const short = applyRule({
      ...base,
      comparisons: [comparison("patch-latency", { median: 100, mad: 12 }, { median: 78, mad: 12 })],
    });
    expect(win.outcome).toBe("win");
    expect(short.outcome).toBe("inconclusive");
    expect(short.reasons.join(" ")).toContain("MAD 24.0");
  });

  it("loses on a first-block paint guard breach even with a large win", () => {
    const verdict = applyRule({
      ...base,
      comparisons: [
        comparison("patch-latency", { median: 100, mad: 3 }, { median: 70, mad: 3 }),
        comparison("first-block-paint", { median: 100, mad: 3 }, { median: 111, mad: 3 }),
      ],
    });
    expect(verdict.outcome).toBe("loss");
    expect(verdict.reasons.join(" ")).toContain("guard:firstBlockPaint");
  });

  it("loses on a click-response breach and lets FCP and LCP decide nothing", () => {
    const breached = applyRule({
      ...base,
      comparisons: [
        comparison("patch-latency", { median: 100, mad: 3 }, { median: 70, mad: 3 }),
        comparison("gesture-latency", { median: 100, mad: 3 }, { median: 112, mad: 3 }),
      ],
    });
    const contextOnly = applyRule({
      ...base,
      comparisons: [
        comparison("patch-latency", { median: 100, mad: 3 }, { median: 70, mad: 3 }),
        comparison("gesture-latency", { median: 100, mad: 3 }, { median: 100, mad: 3 }),
      ],
      context: { fcp: { react: 100, effect: 140 }, lcp: { react: 100, effect: 150 } },
    });
    expect(breached.outcome).toBe("loss");
    expect(breached.reasons.join(" ")).toContain("guard:clickResponse");
    expect(contextOnly.outcome).toBe("win");
    expect(contextOnly.context.fcp?.breach).toBe(true);
    expect(contextOnly.context.lcp?.breach).toBe(true);
  });

  it("guards the bundle at 15 percent", () => {
    expect(applyRule({ ...base, bundle: { reactKb: 114.5, effectKb: 130.5 } }).outcome).toBe("win");
    const over = applyRule({ ...base, bundle: { reactKb: 114.5, effectKb: 132.5 } });
    expect(over.outcome).toBe("loss");
    expect(over.reasons.join(" ")).toContain("bundle");
  });

  it("requires the verdict to hold in all four repeats", () => {
    const verdict = applyRule({
      ...base,
      repeatOutcomes: ["win", "win", "inconclusive", "win"],
    });
    expect(verdict.outcome).toBe("inconclusive");
    expect(verdict.repeats).toEqual(["win", "win", "inconclusive", "win"]);
  });

  it("judges only ported paths and records the rest", () => {
    const verdict = applyRule({
      ...base,
      hotspot: { fixtureFamily: "kitchen-sink" as FixtureFamily, metricFamily: "gesture-latency" },
      comparisons: [
        comparison(
          "patch-latency",
          { median: 100, mad: 3 },
          { median: 10, mad: 3 },
          {
            comparable: false,
          },
        ),
        comparison(
          "gesture-latency",
          { median: 100, mad: 3 },
          { median: 70, mad: 3 },
          { fixtureFamily: "kitchen-sink" },
        ),
      ],
    });
    expect(verdict.outcome).toBe("win");
    expect(verdict.notComparable).toEqual(["render-1mb/patch-latency"]);
    expect(verdict.compared).toEqual(["kitchen-sink/gesture-latency"]);
  });

  it("refuses a verdict when the hotspot's own path is not comparable", () => {
    const verdict = applyRule({
      ...base,
      comparisons: [
        comparison(
          "patch-latency",
          { median: 100, mad: 3 },
          { median: 10, mad: 3 },
          {
            comparable: false,
          },
        ),
      ],
    });
    expect(verdict.outcome).toBe("not-comparable");
    expect(verdict.reasons.join(" ")).toContain("hotspot");
  });

  it("quotes the registered constants", () => {
    expect(RULE).toEqual({
      conditions: ["unthrottled", "throttled"],
      iterations: { unthrottled: 20, throttled: 10 },
      winPercent: 0.2,
      madFactor: 2,
      guards: { firstBlockPaint: 0.1, clickResponse: 0.1 },
      contextOnly: ["fcp", "lcp"],
      bundle: { guardPercent: 0.15, per: "entry" },
      repeats: 4,
      onInconclusive: "react-stays",
    });
  });
});
