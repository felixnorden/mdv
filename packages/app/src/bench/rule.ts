// The pre-registered rule, fixed in code before any deciding run. Every verdict
// artefact quotes these constants, so a silent edit fails a test.
import type { FixtureFamily, Hotspot, MetricFamily } from "./mapping.ts";
import type { ConditionName } from "./schedule.ts";

export const RULE = {
  conditions: ["unthrottled", "throttled"],
  iterations: { unthrottled: 20, throttled: 10 },
  winPercent: 0.2,
  madFactor: 2,
  guards: { firstBlockPaint: 0.1, clickResponse: 0.1 },
  contextOnly: ["fcp", "lcp"],
  bundle: { guardPercent: 0.15, per: "entry" },
  repeats: 4,
  onInconclusive: "react-stays",
} as const;

export type Outcome = "win" | "loss" | "inconclusive" | "not-comparable";

export type ArmStat = { readonly median: number; readonly mad: number };

export type Comparison = {
  readonly fixtureFamily: FixtureFamily;
  readonly metricFamily: MetricFamily;
  readonly comparable: boolean;
  readonly conditions: Partial<
    Readonly<Record<ConditionName, { react: ArmStat; effect: ArmStat }>>
  >;
};

export type ContextComparison = {
  readonly react: number;
  readonly effect: number;
};

export type RuleInput = {
  // Absent when the run judged no path at all: the verdict is then
  // `not-comparable`, and no pair is named as the hotspot.
  readonly hotspot: Hotspot | null;
  readonly comparisons: readonly Comparison[];
  readonly context?: Partial<Readonly<Record<"fcp" | "lcp", ContextComparison>>>;
  readonly bundle: { readonly reactKb: number; readonly effectKb: number };
  readonly repeatOutcomes?: readonly Outcome[];
};

export type Verdict = {
  readonly outcome: Outcome;
  readonly hotspot: Hotspot | null;
  readonly reasons: readonly string[];
  readonly compared: readonly string[];
  readonly notComparable: readonly string[];
  readonly context: Readonly<Record<string, ContextComparison & { readonly breach: boolean }>>;
  readonly repeats: readonly Outcome[];
  readonly rule: typeof RULE;
};

const label = (comparison: { fixtureFamily: string; metricFamily: string }): string =>
  `${comparison.fixtureFamily}/${comparison.metricFamily}`;

/**
 * The hotspot's win test in one condition: the ported median must be at or below
 * 80 % of React's, and clear 2 x MAD. One function, because the pooled verdict
 * and the four-repeat stability input must apply the same rule.
 */
export type ArmPair = { readonly react: ArmStat; readonly effect: ArmStat };

export const winIn = (stats: ArmPair): "win" | "shortfall" | "margin" => {
  const floor = stats.react.median * (1 - RULE.winPercent);
  if (stats.effect.median > floor) return "shortfall";
  return stats.react.median - stats.effect.median <=
    RULE.madFactor * Math.max(stats.react.mad, stats.effect.mad)
    ? "margin"
    : "win";
};

/** One repeat's readings for the deciding pair; both conditions are required. */
export type RepeatReading = {
  readonly repeat: number;
  readonly conditions: Partial<
    Readonly<Record<ConditionName, { react: ArmStat; effect: ArmStat }>>
  >;
};

/** The stability input: the same win test, applied to each repeat on its own. */
export const repeatOutcomesOf = (readings: readonly RepeatReading[]): readonly Outcome[] =>
  readings.map((reading) => {
    for (const condition of RULE.conditions) {
      const stats = reading.conditions[condition];
      if (stats === undefined || winIn(stats) !== "win") return "inconclusive";
    }
    return "win";
  });

const guardLimit = (
  metricFamily: "first-block-paint" | "gesture-latency",
  reactMedian: number,
): number =>
  reactMedian *
  (1 +
    (metricFamily === "first-block-paint"
      ? RULE.guards.firstBlockPaint
      : RULE.guards.clickResponse));

export const applyRule = (input: RuleInput): Verdict => {
  const compared = input.comparisons.filter((comparison) => comparison.comparable);
  const notComparable = input.comparisons.filter((comparison) => !comparison.comparable).map(label);
  const reasons: string[] = [];

  const context: Record<string, ContextComparison & { breach: boolean }> = {};
  for (const [name, value] of Object.entries(input.context ?? {})) {
    if (value === undefined) continue;
    const breach = value.effect > value.react * (1 + RULE.guards.firstBlockPaint);
    context[name] = { ...value, breach };
  }

  const hotspot = input.hotspot;
  const deciding =
    hotspot === null
      ? undefined
      : compared.find(
          (comparison) =>
            comparison.fixtureFamily === hotspot.fixtureFamily &&
            comparison.metricFamily === hotspot.metricFamily,
        );
  if (deciding === undefined) {
    return {
      outcome: "not-comparable",
      hotspot,
      reasons: [
        hotspot === null
          ? "no judged path in this run"
          : `the hotspot's own path is not comparable: ${hotspot.fixtureFamily}/${hotspot.metricFamily}`,
        ...(notComparable.length === 0 ? [] : [`not comparable: ${notComparable.join(", ")}`]),
      ],
      compared: compared.map(label),
      notComparable,
      context,
      repeats: input.repeatOutcomes ?? [],
      rule: RULE,
    };
  }

  const guards = [
    { name: "first-block-paint", reason: "guard:firstBlockPaint" },
    { name: "gesture-latency", reason: "guard:clickResponse" },
  ] as const;
  for (const guard of guards) {
    const comparison = compared.find((candidate) => candidate.metricFamily === guard.name);
    if (comparison === undefined) continue;
    for (const condition of RULE.conditions) {
      const stats = comparison.conditions[condition];
      if (stats === undefined) {
        reasons.push(`${guard.name} has no ${condition} reading`);
        continue;
      }
      const limit = guardLimit(guard.name, stats.react.median);
      if (stats.effect.median > limit) {
        return {
          outcome: "loss",
          hotspot: input.hotspot,
          reasons: [
            `${guard.reason}: ${condition} ${stats.effect.median.toFixed(1)} exceeds ${limit.toFixed(1)}`,
          ],
          compared: compared.map(label),
          notComparable,
          context,
          repeats: input.repeatOutcomes ?? [],
          rule: RULE,
        };
      }
    }
  }

  const bundleLimit = input.bundle.reactKb * (1 + RULE.bundle.guardPercent);
  if (input.bundle.effectKb > bundleLimit) {
    return {
      outcome: "loss",
      hotspot: input.hotspot,
      reasons: [
        `bundle: ${input.bundle.effectKb.toFixed(1)} KB exceeds ${bundleLimit.toFixed(1)} KB (1.15 x ${input.bundle.reactKb.toFixed(1)})`,
      ],
      compared: compared.map(label),
      notComparable,
      context,
      repeats: input.repeatOutcomes ?? [],
      rule: RULE,
    };
  }

  let won = true;
  for (const condition of RULE.conditions) {
    const stats = deciding.conditions[condition];
    if (stats === undefined) {
      return {
        outcome: "inconclusive",
        hotspot: input.hotspot,
        reasons: [`no ${condition} reading for the deciding metric`],
        compared: compared.map(label),
        notComparable,
        context,
        repeats: input.repeatOutcomes ?? [],
        rule: RULE,
      };
    }
    const floor = stats.react.median * (1 - RULE.winPercent);
    const delta = stats.react.median - stats.effect.median;
    const margin = RULE.madFactor * Math.max(stats.react.mad, stats.effect.mad);
    const test = winIn(stats);
    if (test === "shortfall") {
      won = false;
      reasons.push(
        `shortfall:${condition} ${stats.effect.median.toFixed(1)} is not at or below ${floor.toFixed(1)} (20% win required)`,
      );
    } else if (test === "margin") {
      won = false;
      reasons.push(
        `shortfall:${condition} delta ${delta.toFixed(1)} does not clear 2 x MAD ${margin.toFixed(1)}`,
      );
    }
  }

  let outcome: Outcome = won ? "win" : "inconclusive";
  if (input.repeatOutcomes !== undefined) {
    if (input.repeatOutcomes.some((repeat) => repeat === "loss")) outcome = "loss";
    else if (input.repeatOutcomes.some((repeat) => repeat !== "win")) outcome = "inconclusive";
  }
  if (outcome !== "win") reasons.push("stability: the verdict did not hold");

  return {
    outcome,
    hotspot: input.hotspot,
    reasons,
    compared: compared.map(label),
    notComparable,
    context,
    repeats: input.repeatOutcomes ?? [],
    rule: RULE,
  };
};
