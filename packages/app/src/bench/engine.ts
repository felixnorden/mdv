// One engine, two modes. Calibration admits one arm and emits a summary with no
// outcome; verdict admits both arms fresh and emits an outcome.
import type { FixtureFamily, Hotspot, MetricFamily } from "./mapping.ts";
import { selectHotspot, type FamilyReading, type HotspotResult } from "./hotspot.ts";
import { applyRule, RULE, type Comparison, type Verdict } from "./rule.ts";
import type { ConditionName } from "./schedule.ts";
import { statOf, summarise, type RunDirectory, type Summary } from "./summary.ts";

export const CONDITIONS = ["unthrottled", "throttled"] as const;

export class ModeViolation extends Error {
  constructor(detail: string) {
    super(`engine mode refused: ${detail}`);
    this.name = "ModeViolation";
  }
}

export type BundleFigures = { readonly reactKb: number; readonly flexKb: number };

export type CalibrationReport = {
  readonly mode: "calibration";
  readonly summaries: readonly Summary[];
  readonly families: readonly FamilyReading[];
  readonly hotspot: HotspotResult;
  readonly room: boolean;
  readonly target: {
    readonly fixtureFamily: FixtureFamily;
    readonly metricFamily: MetricFamily;
    readonly value: number;
  } | null;
  readonly noOutcome: true;
};

export type VerdictReport = {
  readonly mode: "verdict";
  readonly summaries: readonly Summary[];
  readonly verdict: Verdict;
  readonly promotionInputs: {
    readonly runtime: Verdict["outcome"];
    readonly bundle: "ok" | "fail";
  };
  readonly nextRun: null;
};

export type EngineInput =
  | {
      readonly mode: "calibration";
      readonly runs: readonly RunDirectory[];
      readonly portable?: (pair: Hotspot) => boolean;
    }
  | {
      readonly mode: "verdict";
      readonly runs: readonly RunDirectory[];
      readonly bundle?: BundleFigures;
      readonly portable?: (pair: Hotspot) => boolean;
    };

const armsIn = (runs: readonly RunDirectory[]): ReadonlySet<string> =>
  new Set(
    runs.flatMap((run) =>
      run.windows.flatMap((window) => (window.window.arm === null ? [] : [window.window.arm])),
    ),
  );

const familyReadings = (summaries: readonly Summary[]): readonly FamilyReading[] =>
  summaries.flatMap((summary) =>
    summary.metrics
      // One reading per family: the unthrottled condition sets the target.
      .filter((stat) => stat.arm === "react" && stat.condition === "unthrottled")
      .map((stat) => ({
        fixtureFamily: stat.fixtureFamily as FixtureFamily,
        metricFamily: stat.metricFamily,
        median: stat.median,
        mad: stat.mad,
      })),
  );

const portableOnly = (
  readings: readonly FamilyReading[],
  portable: ((pair: Hotspot) => boolean) | undefined,
): readonly FamilyReading[] =>
  portable === undefined
    ? readings
    : readings.filter((reading) =>
        portable({
          fixtureFamily: reading.fixtureFamily,
          metricFamily: reading.metricFamily,
        }),
      );

const candidateFor = (hotspot: HotspotResult): { readonly median: number } | null => {
  if (!hotspot.room) return null;
  return (
    hotspot.candidates.find(
      (candidate) =>
        candidate.fixtureFamily === hotspot.hotspot.fixtureFamily &&
        candidate.metricFamily === hotspot.hotspot.metricFamily,
    ) ?? null
  );
};

export const engine = (input: EngineInput): CalibrationReport | VerdictReport => {
  const arms = armsIn(input.runs);

  if (input.mode === "calibration") {
    if (arms.size > 1) {
      throw new ModeViolation(
        `calibration admits one arm; the runs contain ${[...arms].join(", ")}`,
      );
    }
    const summaries = input.runs.map((run) => summarise(run));
    const families = portableOnly(familyReadings(summaries), input.portable);
    const hotspot = selectHotspot(families);
    const best = candidateFor(hotspot);
    return {
      mode: "calibration",
      summaries,
      families,
      hotspot,
      room: hotspot.room,
      target:
        hotspot.room && best !== null
          ? {
              fixtureFamily: hotspot.hotspot.fixtureFamily,
              metricFamily: hotspot.hotspot.metricFamily,
              value: best.median * (1 - RULE.winPercent),
            }
          : null,
      noOutcome: true,
    };
  }

  if (arms.size !== 2) {
    throw new ModeViolation(
      `verdict mode needs both arms fresh in one session; found ${[...arms].join(", ") || "none"}`,
    );
  }
  const summaries = input.runs.map((run) => summarise(run));
  const pairs = new Set(
    summaries.flatMap((summary) =>
      summary.metrics.map((stat) => `${stat.fixtureFamily}|${stat.metricFamily}`),
    ),
  );
  const comparisons: Comparison[] = [];
  for (const pair of pairs) {
    const [fixtureFamily, metricFamily] = pair.split("|") as [FixtureFamily, MetricFamily];
    const conditions: Partial<
      Record<
        ConditionName,
        { react: { median: number; mad: number }; flex: { median: number; mad: number } }
      >
    > = {};
    let comparable = true;
    for (const condition of CONDITIONS) {
      const react = summaryStat(summaries, fixtureFamily, metricFamily, "react", condition);
      const flex = summaryStat(summaries, fixtureFamily, metricFamily, "flex", condition);
      if (react === null || flex === null) continue;
      comparable &&= react.comparable && flex.comparable;
      conditions[condition] = {
        react: { median: react.median, mad: react.mad },
        flex: { median: flex.median, mad: flex.mad },
      };
    }
    comparisons.push({ fixtureFamily, metricFamily, comparable, conditions });
  }

  const families: readonly FamilyReading[] = portableOnly(
    comparisons
      .filter((comparison) => comparison.comparable)
      .map((comparison) => ({
        fixtureFamily: comparison.fixtureFamily,
        metricFamily: comparison.metricFamily,
        median: comparison.conditions.unthrottled?.react.median ?? Number.NaN,
        mad: comparison.conditions.unthrottled?.react.mad ?? Number.NaN,
      })),
    input.portable,
  );
  const hotspot = selectHotspot(families);
  if (!hotspot.room) throw new ModeViolation("verdict mode has no comparable hotspot");

  const bundle = input.bundle ?? { reactKb: 0, flexKb: 0 };
  const verdict = applyRule({ hotspot: hotspot.hotspot, comparisons, bundle });
  const bundleOk =
    bundle.reactKb === 0 || bundle.flexKb <= bundle.reactKb * (1 + RULE.bundle.guardPercent);
  return {
    mode: "verdict",
    summaries,
    verdict,
    promotionInputs: { runtime: verdict.outcome, bundle: bundleOk ? "ok" : "fail" },
    nextRun: null,
  };
};

const summaryStat = (
  summaries: readonly Summary[],
  fixtureFamily: string,
  metricFamily: MetricFamily,
  arm: "react" | "flex",
  condition: ConditionName,
) => {
  for (const summary of summaries) {
    const stat = statOf(summary, metricFamily, arm, condition);
    if (stat !== null && stat.fixtureFamily === fixtureFamily) return stat;
  }
  return null;
};
