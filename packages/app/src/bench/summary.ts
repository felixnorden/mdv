// One run directory is one fixture measured under one schedule. The summary is
// what a reader re-derives the verdict from: identity, mode, samples, medians,
// MADs, the discarded warmups and which paths are comparable.
import type { MetricFamily } from "./mapping.ts";
import { mad, median, type Reading } from "./collectors.ts";
import type { Arm, ConditionName, Window } from "./schedule.ts";

export type Mode = "calibration" | "verdict";

export type RunIdentity = {
  readonly machine: string;
  readonly release: string;
  readonly cpu: string;
  readonly commit: string;
  readonly branch: string;
  readonly fixture: string;
  readonly fixtureFamily: string;
  readonly fixtureDigest: string;
  readonly mode: Mode;
};

export type WindowRun = {
  readonly window: Window;
  readonly readings: readonly Reading[];
};

export type RunDirectory = {
  readonly identity: RunIdentity;
  readonly windows: readonly WindowRun[];
};

export type Sample = {
  readonly arm: Arm;
  readonly condition: ConditionName;
  readonly repeat: number;
  readonly iteration: number;
  readonly fixtureFamily: string;
  readonly metricFamily: MetricFamily;
  readonly value: number;
  readonly unit: "ms" | "bytes";
};

export type MetricStat = {
  readonly fixtureFamily: string;
  readonly metricFamily: MetricFamily;
  readonly arm: Arm;
  readonly condition: ConditionName;
  readonly samples: number;
  readonly median: number;
  readonly mad: number;
  readonly comparable: boolean;
};

export type Summary = {
  readonly mode: Mode;
  readonly identity: RunIdentity;
  readonly counts: {
    readonly windows: number;
    readonly discarded: number;
    readonly measured: number;
  };
  readonly metrics: readonly MetricStat[];
  readonly discarded: readonly Sample[];
};

export const summarise = (
  run: RunDirectory,
  options: { readonly comparable?: ReadonlySet<MetricFamily> } = {},
): Summary => {
  const measured: Sample[] = [];
  const discarded: Sample[] = [];
  for (const windowRun of run.windows) {
    const { window } = windowRun;
    if (window.arm === null) continue;
    for (const reading of windowRun.readings) {
      const sample: Sample = {
        arm: window.arm,
        condition: window.condition,
        repeat: window.repeat,
        iteration: window.iteration,
        fixtureFamily: reading.fixtureFamily,
        metricFamily: reading.metricFamily,
        value: reading.value,
        unit: reading.unit,
      };
      if (window.kind === "warmup") discarded.push(sample);
      if (window.kind === "measure") measured.push(sample);
    }
  }

  const groups = new Map<string, Sample[]>();
  for (const sample of measured) {
    const key = `${sample.fixtureFamily}|${sample.metricFamily}|${sample.arm}|${sample.condition}`;
    const list = groups.get(key) ?? [];
    list.push(sample);
    groups.set(key, list);
  }

  const metrics: MetricStat[] = [];
  for (const samples of groups.values()) {
    const first = samples[0]!;
    const values = samples.map((sample) => sample.value);
    metrics.push({
      fixtureFamily: first.fixtureFamily,
      metricFamily: first.metricFamily,
      arm: first.arm,
      condition: first.condition,
      samples: values.length,
      median: median(values),
      mad: mad(values),
      comparable: options.comparable === undefined || options.comparable.has(first.metricFamily),
    });
  }

  return {
    mode: run.identity.mode,
    identity: run.identity,
    counts: {
      windows: run.windows.length,
      discarded: discarded.length,
      measured: measured.length,
    },
    metrics,
    discarded,
  };
};

/** Median and MAD for one metric, arm and condition, or null when unmeasured. */
export const statOf = (
  summary: Summary,
  metricFamily: MetricFamily,
  arm: Arm,
  condition: ConditionName,
): MetricStat | null =>
  summary.metrics.find(
    (stat) =>
      stat.metricFamily === metricFamily && stat.arm === arm && stat.condition === condition,
  ) ?? null;
