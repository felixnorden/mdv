import { Result } from "effect";
import { describe, expect, it } from "vitest";

import type { FixtureFamily } from "./collectors.ts";
import { flagsOf, measureOptionsOf, type MeasureOptions } from "./flags.ts";

const FAMILIES: readonly FixtureFamily[] = [
  "render-1mb",
  "render-100kb",
  "kitchen-sink",
  "pinned-document",
];

/** The options of a run that must be accepted; a refusal stops the test. */
const accepted = (argv: readonly string[]): MeasureOptions => {
  const result = measureOptionsOf(argv, FAMILIES);
  if (Result.isFailure(result)) throw new Error(`refused: ${result.failure}`);
  return result.success;
};

/** The refusal line of a run that must be refused; an acceptance stops the test. */
const refusalOf = (argv: readonly string[]): string => {
  const result = measureOptionsOf(argv, FAMILIES);
  if (Result.isSuccess(result)) throw new Error(`accepted: ${JSON.stringify(result.success)}`);
  return result.failure;
};

describe("flagsOf", () => {
  it("reads the value after --name= and nothing else", () => {
    const argv = ["--fixtures=kitchen-sink", "--no-build", "--settle=0"];
    expect(flagsOf(argv)("fixtures")).toBe("kitchen-sink");
    expect(flagsOf(argv)("settle")).toBe("0");
    expect(flagsOf(argv)("iterations")).toBeUndefined();
    expect(flagsOf(argv)("build")).toBeUndefined();
  });
});

describe("measureOptionsOf", () => {
  it("measures every family unless --fixtures= narrows them", () => {
    expect(accepted([]).fixtures).toEqual(FAMILIES);
    expect(accepted(["--fixtures=render-100kb"]).fixtures).toEqual(["render-100kb"]);
    expect(accepted(["--fixtures=kitchen-sink,pinned-document"]).fixtures).toEqual([
      "kitchen-sink",
      "pinned-document",
    ]);
  });

  it("leaves the window count to the schedule unless --iterations= says otherwise", () => {
    expect(accepted([]).iterations).toBeNull();
    expect(accepted(["--iterations=1"]).iterations).toBe(1);
    // Zero asks for the capture and warmup windows alone, not for a refusal.
    expect(accepted(["--iterations=0"]).iterations).toBe(0);
    // The reading is `Number`'s, so an exponent is a number.
    expect(accepted(["--iterations=1e3"]).iterations).toBe(1000);
  });

  it("settles for 150 ms unless --settle= says otherwise", () => {
    expect(accepted([]).settleMs).toBe(150);
    expect(accepted(["--settle=0"]).settleMs).toBe(0);
    expect(accepted(["--settle=1200"]).settleMs).toBe(1200);
  });

  it("builds unless --no-build says to reuse the client", () => {
    expect(accepted([]).build).toBe(true);
    expect(accepted(["--no-build"]).build).toBe(false);
  });

  it("refuses a fixture no family answers to", () => {
    const refusal = refusalOf(["--fixtures=designn"]);
    expect(refusal).toContain("--fixtures=designn");
    expect(refusal).toContain("render-1mb, render-100kb, kitchen-sink, pinned-document");
    // A trailing or doubled comma names the empty family.
    expect(refusalOf(["--fixtures=render-1mb,"])).toContain("--fixtures=");
    expect(refusalOf(["--fixtures="])).toContain("--fixtures=");
    expect(refusalOf(["--fixtures=a,,b"])).toContain("--fixtures=");
  });

  it("refuses a count or a settle the schema cannot read", () => {
    for (const value of ["abc", "-1", "8.5", "Infinity"]) {
      expect(refusalOf([`--iterations=${value}`]), value).toBe(
        `--iterations=${value} is not a whole number of at least 0`,
      );
    }
    for (const value of ["abc", "-1", "150.5"]) {
      expect(refusalOf([`--settle=${value}`]), value).toBe(
        `--settle=${value} is not a whole number of at least 0`,
      );
    }
  });

  it("refuses a flag given no value rather than reading it as zero", () => {
    // `FiniteFromString` reads `""` as `0`, the way `Number("")` does.
    expect(refusalOf(["--iterations="])).toBe("--iterations needs a value");
    expect(refusalOf(["--settle="])).toBe("--settle needs a value");
  });

  it("refuses the families before the counts", () => {
    expect(refusalOf(["--iterations=abc", "--fixtures=designn"])).toContain("--fixtures=designn");
    expect(refusalOf(["--fixtures=designn", "--settle=x"])).toContain("--fixtures=designn");
  });
});
