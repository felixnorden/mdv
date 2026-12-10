// One run directory is one fixture measured under the schedule. The summary is
// what a reader re-derives a regression from: identity, samples, medians, MADs
// and the discarded warmups.
import { mad, median, type FixtureFamily, type MetricFamily, type Reading } from "./collectors.ts";
import type { ConditionName, Window } from "./schedule.ts";

export type RunIdentity = {
  readonly machine: string;
  readonly release: string;
  readonly cpu: string;
  readonly commit: string;
  readonly branch: string;
  readonly fixture: string;
  readonly fixtureFamily: FixtureFamily;
  readonly fixtureDigest: string;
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
  readonly condition: ConditionName;
  readonly repeat: number;
  readonly iteration: number;
  readonly fixtureFamily: FixtureFamily;
  readonly metricFamily: MetricFamily;
  readonly value: number;
  readonly unit: "ms" | "bytes";
};

export type MetricStat = {
  readonly fixtureFamily: FixtureFamily;
  readonly metricFamily: MetricFamily;
  readonly condition: ConditionName;
  readonly samples: number;
  readonly median: number;
  readonly mad: number;
};

export type Summary = {
  readonly identity: RunIdentity;
  readonly counts: {
    readonly windows: number;
    readonly discarded: number;
    readonly measured: number;
  };
  readonly metrics: readonly MetricStat[];
  readonly discarded: readonly Sample[];
};

export const summarise = (run: RunDirectory): Summary => {
  const measured: Sample[] = [];
  const discarded: Sample[] = [];
  for (const windowRun of run.windows) {
    const { window } = windowRun;
    for (const reading of windowRun.readings) {
      const sample: Sample = {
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
    const key = `${sample.fixtureFamily}|${sample.metricFamily}|${sample.condition}`;
    const list = groups.get(key) ?? [];
    list.push(sample);
    groups.set(key, list);
  }

  const metrics: MetricStat[] = [];
  for (const samples of groups.values()) {
    const first = samples[0];
    // The loop above created every group with its first sample.
    if (first === undefined) continue;
    const values = samples.map((sample) => sample.value);
    metrics.push({
      fixtureFamily: first.fixtureFamily,
      metricFamily: first.metricFamily,
      condition: first.condition,
      samples: values.length,
      median: median(values),
      mad: mad(values),
    });
  }

  return {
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

/** Median and MAD for one metric and condition, or null when unmeasured. */
export const statOf = (
  summary: Summary,
  metricFamily: MetricFamily,
  condition: ConditionName,
): MetricStat | null =>
  summary.metrics.find(
    (stat) => stat.metricFamily === metricFamily && stat.condition === condition,
  ) ?? null;
