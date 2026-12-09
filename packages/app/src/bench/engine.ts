// One engine, two modes. Calibration admits one arm and emits a summary with no
// outcome; verdict admits both arms fresh and emits an outcome.
import type { FixtureFamily, Hotspot, MetricFamily } from "./mapping.ts";
import { selectHotspot, type FamilyReading, type HotspotResult } from "./hotspot.ts";
import { applyRule, RULE, type Comparison, type Verdict } from "./rule.ts";
import { REPEATS, type ConditionName } from "./schedule.ts";
import { mad, median } from "./collectors.ts";
import { statOf, summarise, type RunDirectory, type Summary } from "./summary.ts";
import { repeatOutcomesOf, type RepeatReading } from "./rule.ts";

export const CONDITIONS = ["unthrottled", "throttled"] as const;

export class ModeViolation extends Error {
  constructor(detail: string) {
    super(`engine mode refused: ${detail}`);
    this.name = "ModeViolation";
  }
}

import type { BundleFigures } from "./bundle-figures.ts";

export type { BundleFigures };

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
      // Required, like `portable`: a verdict without a bundle figure would
      // report a measurement nobody took.
      readonly bundle: BundleFigures;
      // Required: the register owns what competes, so a caller cannot forget
      // the filter and let every measured pair be judged.
      readonly portable: (pair: Hotspot) => boolean;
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
        { react: { median: number; mad: number }; effect: { median: number; mad: number } }
      >
    > = {};
    // A pair the register does not judge competes in nothing: the rule's
    // `compared` list is the register's decision, not every measured row.
    // Judged means the register selects the pair *and* both arms measured it in
    // both conditions: a pair with no reading is never labelled comparable.
    let judged = input.portable({ fixtureFamily, metricFamily });
    for (const condition of CONDITIONS) {
      const react = summaryStat(summaries, fixtureFamily, metricFamily, "react", condition);
      const effect = summaryStat(summaries, fixtureFamily, metricFamily, "effect", condition);
      if (react === null || effect === null) {
        // A judged pair with no reading in one condition has nothing to compare
        // in that condition, so it is not comparable at all.
        judged = false;
        continue;
      }
      conditions[condition] = {
        react: { median: react.median, mad: react.mad },
        effect: { median: effect.median, mad: effect.mad },
      };
    }
    comparisons.push({ fixtureFamily, metricFamily, comparable: judged, conditions });
  }

  const families: readonly FamilyReading[] = comparisons
    .filter((comparison) => comparison.comparable)
    .flatMap((comparison) => {
      // A family with no unthrottled reading has no median to offer; it is
      // left out rather than entered as NaN.
      const stats = comparison.conditions.unthrottled;
      return stats === undefined
        ? []
        : [
            {
              fixtureFamily: comparison.fixtureFamily,
              metricFamily: comparison.metricFamily,
              median: stats.react.median,
              mad: stats.react.mad,
            },
          ];
    });
  const hotspot = selectHotspot(families);
  // A bundle figure is a measurement. Absent, the gate reports that it was not
  // taken rather than calling a zero-byte bundle "ok".
  if (!(input.bundle.reactKb > 0) || !(input.bundle.effectKb > 0)) {
    throw new ModeViolation(
      `verdict mode needs two positive bundle figures; found ${String(input.bundle.reactKb)} and ${String(input.bundle.effectKb)}`,
    );
  }
  const bundleState =
    input.bundle.effectKb <= input.bundle.reactKb * (1 + RULE.bundle.guardPercent)
      ? ("ok" as const)
      : ("fail" as const);
  const compared = comparisons.filter((comparison) => comparison.comparable);
  if (comparisons.length === 0) throw new ModeViolation("verdict mode measured no pair at all");
  // The hotspot is the pair that decides: the selected one when it has room,
  // else the first judged pair. When nothing is judged the input carries no
  // hotspot, so the rule records `not-comparable` without naming a pair that
  // took no part in the contest.
  const decidingPair = hotspot.room ? hotspot.hotspot : (compared[0] ?? null);
  const repeats = repeatReadings(input.runs, decidingPair);
  const verdict = applyRule({
    hotspot:
      decidingPair === null
        ? null
        : { fixtureFamily: decidingPair.fixtureFamily, metricFamily: decidingPair.metricFamily },
    comparisons,
    bundle: input.bundle,
    // The rule must hold in all four repeats. Absent a deciding pair there is
    // nothing to hold, so the field stays undefined and the artefact says so.
    ...(repeats.length === 0 ? {} : { repeatOutcomes: repeatOutcomesOf(repeats) }),
  });
  return {
    mode: "verdict",
    summaries,
    verdict,
    promotionInputs: { runtime: verdict.outcome, bundle: bundleState },
    nextRun: null,
  };
};

/** The deciding pair's readings, one entry per repeat, both conditions each. */
const repeatReadings = (
  runs: readonly RunDirectory[],
  pair: Hotspot | null,
): readonly RepeatReading[] => {
  if (pair === null) return [];
  return REPEATS.map(({ repeat }) => {
    const conditions: {
      [K in ConditionName]?: {
        react: { median: number; mad: number };
        effect: { median: number; mad: number };
      };
    } = {};
    for (const condition of CONDITIONS) {
      const react = repeatStat(runs, pair, "react", condition, repeat);
      const effect = repeatStat(runs, pair, "effect", condition, repeat);
      if (react === null || effect === null) continue;
      conditions[condition] = { react: { median: react.median, mad: react.mad }, effect };
    }
    return { repeat, conditions };
  });
};

const repeatStat = (
  runs: readonly RunDirectory[],
  pair: Hotspot,
  arm: "react" | "effect",
  condition: ConditionName,
  repeat: number,
): { readonly median: number; readonly mad: number } | null => {
  const values: number[] = [];
  for (const run of runs) {
    for (const windowRun of run.windows) {
      if (windowRun.window.kind !== "measure") continue;
      if (windowRun.window.arm !== arm) continue;
      if (windowRun.window.condition !== condition) continue;
      if (windowRun.window.repeat !== repeat) continue;
      for (const reading of windowRun.readings) {
        if (reading.fixtureFamily !== pair.fixtureFamily) continue;
        if (reading.metricFamily !== pair.metricFamily) continue;
        values.push(reading.value);
      }
    }
  }
  return values.length === 0 ? null : { median: median(values), mad: mad(values) };
};

const summaryStat = (
  summaries: readonly Summary[],
  fixtureFamily: string,
  metricFamily: MetricFamily,
  arm: "react" | "effect",
  condition: ConditionName,
) => {
  for (const summary of summaries) {
    const stat = statOf(summary, metricFamily, arm, condition);
    if (stat !== null && stat.fixtureFamily === fixtureFamily) return stat;
  }
  return null;
};
