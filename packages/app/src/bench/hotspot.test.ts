import { describe, expect, it } from "vitest";

import { HotspotUndecidable, selectHotspot, type FamilyReading } from "./hotspot.ts";

const family = (
  fixtureFamily: FamilyReading["fixtureFamily"],
  metricFamily: FamilyReading["metricFamily"],
  median: number,
  mad: number,
): FamilyReading => ({ fixtureFamily, metricFamily, median, mad });

describe("hotspot", () => {
  it("picks the family with the largest headroom over twice its MAD", () => {
    const result = selectHotspot([
      family("render-1mb", "patch-latency", 100, 5),
      family("render-1mb", "scroll-p95", 60, 4),
    ]);
    expect(result.room).toBe(true);
    if (!result.room) return;
    expect(result.hotspot).toEqual({ fixtureFamily: "render-1mb", metricFamily: "patch-latency" });
    expect(result.roomValue).toBe(90);
  });

  it("rejects a family whose MAD swamps its median", () => {
    const result = selectHotspot([
      family("render-1mb", "patch-latency", 40, 25),
      family("render-1mb", "scroll-p95", 60, 4),
    ]);
    expect(result.room).toBe(true);
    if (!result.room) return;
    expect(result.hotspot.metricFamily).toBe("scroll-p95");
    expect(result.rejected).toContain("render-1mb/patch-latency: dispersion");
  });

  it("refuses when an expected reading is missing", () => {
    expect(() =>
      selectHotspot(
        [family("render-1mb", "patch-latency", 100, 5)],
        [{ fixtureFamily: "render-1mb", metricFamily: "scroll-p95" }],
      ),
    ).toThrow(HotspotUndecidable);
  });

  it("treats no candidate as a decision, not an error", () => {
    const result = selectHotspot([
      family("render-1mb", "patch-latency", 40, 25),
      family("render-1mb", "scroll-p95", 20, 15),
    ]);
    expect(result).toEqual({
      room: false,
      hotspot: null,
      reason: "no-detectable-margin",
      rejected: ["render-1mb/patch-latency: dispersion", "render-1mb/scroll-p95: dispersion"],
      candidates: [],
    });
  });

  it("flips with the data, because no parameter can pin it", () => {
    const first = selectHotspot([
      family("render-1mb", "patch-latency", 100, 5),
      family("kitchen-sink", "gesture-latency", 60, 4),
    ]);
    const second = selectHotspot([
      family("render-1mb", "patch-latency", 50, 20),
      family("kitchen-sink", "gesture-latency", 60, 4),
    ]);
    expect(first.room && first.hotspot.metricFamily).toBe("patch-latency");
    expect(second.room && second.hotspot.metricFamily).toBe("gesture-latency");
  });
});
