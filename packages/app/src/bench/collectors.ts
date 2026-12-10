// The readings, reduced from browser observations. Everything here is pure so the
// statistics are tested without a browser; the browser half only feeds numbers.

export const FIXTURE_FAMILIES = [
  "render-1mb",
  "render-100kb",
  "kitchen-sink",
  "pinned-document",
] as const;
export type FixtureFamily = (typeof FIXTURE_FAMILIES)[number];

export const METRIC_FAMILIES = [
  // The first frame after the first block attached, not the attach itself: the
  // attach callback runs at the end of the inserting task, so unrelated work in
  // that task would otherwise move the reading without moving the paint.
  "first-block-paint",
  "gesture-latency",
  "patch-latency",
  "scroll-p95",
  "heap",
] as const;
export type MetricFamily = (typeof METRIC_FAMILIES)[number];

export type Unit = "ms" | "bytes";

export type Reading = {
  readonly fixtureFamily: FixtureFamily;
  readonly metricFamily: MetricFamily;
  readonly value: number;
  readonly unit: Unit;
  readonly context?: Readonly<Record<string, number>>;
};

export type GestureSamples = Readonly<Record<string, number | Error>>;

export type InteractivityReading = {
  readonly value: number;
  readonly decidedBy: string;
  readonly failed: readonly string[];
};

const sorted = (values: readonly number[]): readonly number[] =>
  [...values].sort((left, right) => left - right);

export const median = (values: readonly number[]): number => {
  if (values.length === 0) return Number.NaN;
  const ordered = sorted(values);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 0
    ? ((ordered[middle - 1] ?? 0) + (ordered[middle] ?? 0)) / 2
    : (ordered[middle] ?? 0);
};

/** Median absolute deviation: spread that a single outlier cannot inflate. */
export const mad = (values: readonly number[]): number => {
  const centre = median(values);
  return median(values.map((value) => Math.abs(value - centre)));
};

/** Nearest-rank percentile over (n + 1), so a 20-sample p95 is the worst frame. */
export const percentile = (values: readonly number[], p: number): number => {
  if (values.length === 0) return Number.NaN;
  const ordered = sorted(values);
  const rank = Math.ceil((p / 100) * (ordered.length + 1)) - 1;
  return ordered[Math.min(Math.max(rank, 0), ordered.length - 1)] ?? Number.NaN;
};

/** The worst registered gesture decides, and a failure is recorded, not dropped. */
export const interactivityReading = (samples: GestureSamples): InteractivityReading => {
  const failed: string[] = [];
  let best: { name: string; value: number } | null = null;
  for (const [name, sample] of Object.entries(samples)) {
    if (sample instanceof Error) {
      failed.push(name);
      continue;
    }
    if (best === null || sample > best.value) best = { name, value: sample };
  }
  return {
    value: best?.value ?? Number.NaN,
    decidedBy: best?.name ?? "none",
    failed,
  };
};

/** Delta from the last patch mark to the next paint, never from the first. */
export const patchLatency = (marks: readonly number[], paintedAt: number): number => {
  const last = marks.at(-1);
  return last === undefined ? Number.NaN : paintedAt - last;
};

export type ScrollReading = {
  readonly p95: number;
  readonly median: number;
  readonly worst: number;
};

export const scrollReading = (frames: readonly number[]): ScrollReading => ({
  p95: percentile(frames, 95),
  median: median(frames),
  worst: frames.length === 0 ? Number.NaN : Math.max(...frames),
});

/**
 * Heap after a forced collection, as a delta from the post-first-block snapshot.
 *
 * A negative delta is not a reading. It means the two snapshots are not
 * comparable — the page released a buffer between them, which the ported page
 * did with one inbound frame's text — so the window is unmeasurable rather than
 * a small win.
 */
export const heapDelta = (input: {
  readonly snapshot: number;
  readonly after: number;
  readonly collections: number;
}): { readonly deltaBytes: number; readonly collections: number } => ({
  deltaBytes: input.after < input.snapshot ? Number.NaN : input.after - input.snapshot,
  collections: input.collections,
});
