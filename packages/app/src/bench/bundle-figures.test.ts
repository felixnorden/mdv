import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { bundleFigures } from "./bundle-figures.ts";

const repo = resolve(import.meta.dirname, "../../../..");

describe("the bundle figures a verdict reads", () => {
  it("reads the committed record's two entries", () => {
    const recorded: unknown = JSON.parse(
      readFileSync(resolve(repo, "packages/app/bench/entry-closures.json"), "utf8"),
    );
    const figures = bundleFigures(recorded);

    expect(figures).toBeDefined();
    // The record is the one `check-bundle --record` writes: one entry per arm.
    expect(figures?.reactKb).toBeGreaterThan(0);
    expect(figures?.effectKb).toBeGreaterThan(0);
  });

  it("treats a missing, null, zero or string figure as no measurement", () => {
    expect(bundleFigures(undefined)).toBeUndefined();
    expect(bundleFigures(null)).toBeUndefined();
    expect(bundleFigures({})).toBeUndefined();
    expect(
      bundleFigures({ index: { recordedKb: null }, effect: { recordedKb: 70 } }),
    ).toBeUndefined();
    expect(bundleFigures({ index: { recordedKb: 0 }, effect: { recordedKb: 70 } })).toBeUndefined();
    expect(
      bundleFigures({ index: { recordedKb: "114" }, effect: { recordedKb: 70 } }),
    ).toBeUndefined();
    expect(bundleFigures({ index: { recordedKb: 115.6 }, effect: { recordedKb: 70 } })).toEqual({
      reactKb: 115.6,
      effectKb: 70,
    });
  });
});
