// The hotspot is computed, never supplied. A family is a candidate when its
// median clears twice its own MAD; the hotspot is the candidate with the largest
// such room. No candidate is a decision (no room), not an error.
import type { FixtureFamily, Hotspot, MetricFamily } from "./mapping.ts";

export type FamilyReading = {
  readonly fixtureFamily: FixtureFamily;
  readonly metricFamily: MetricFamily;
  readonly median: number;
  readonly mad: number;
};

export type HotspotResult =
  | {
      readonly room: true;
      readonly hotspot: Hotspot;
      readonly roomValue: number;
      readonly rejected: readonly string[];
      readonly candidates: readonly (FamilyReading & { readonly roomValue: number })[];
    }
  | {
      readonly room: false;
      readonly hotspot: null;
      readonly reason: "no-detectable-margin";
      readonly rejected: readonly string[];
      readonly candidates: readonly (FamilyReading & { readonly roomValue: number })[];
    };

export class HotspotUndecidable extends Error {
  constructor(detail: string) {
    super(`hotspot is undecidable: ${detail}`);
    this.name = "HotspotUndecidable";
  }
}

const label = (reading: FamilyReading): string =>
  `${reading.fixtureFamily}/${reading.metricFamily}`;

export const selectHotspot = (
  readings: readonly FamilyReading[],
  expected: readonly {
    readonly fixtureFamily: FixtureFamily;
    readonly metricFamily: MetricFamily;
  }[] = [],
): HotspotResult => {
  const seen = new Set(readings.map(label));
  const missing = expected.filter(
    (pair) => !seen.has(`${pair.fixtureFamily}/${pair.metricFamily}`),
  );
  if (missing.length > 0) {
    throw new HotspotUndecidable(
      `no reading for ${missing.map((pair) => `${pair.fixtureFamily}/${pair.metricFamily}`).join(", ")}`,
    );
  }

  const rejected: string[] = [];
  const candidates: (FamilyReading & { roomValue: number })[] = [];
  for (const reading of readings) {
    if (!Number.isFinite(reading.median) || !Number.isFinite(reading.mad)) {
      rejected.push(`${label(reading)}: unmeasured`);
      continue;
    }
    const roomValue = reading.median - 2 * reading.mad;
    if (roomValue <= 0) {
      rejected.push(`${label(reading)}: dispersion`);
      continue;
    }
    candidates.push({ ...reading, roomValue });
  }

  if (candidates.length === 0) {
    return { room: false, hotspot: null, reason: "no-detectable-margin", rejected, candidates };
  }

  const best = candidates.reduce((left, right) =>
    right.roomValue > left.roomValue ? right : left,
  );
  return {
    room: true,
    hotspot: { fixtureFamily: best.fixtureFamily, metricFamily: best.metricFamily },
    roomValue: best.roomValue,
    rejected,
    candidates,
  };
};
