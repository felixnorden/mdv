import { Array as Arr, Order } from "effect";
import { describe, expect, it } from "vitest";

import {
  DEADLINE_LARGE_MS,
  DEADLINE_SMALL_MS,
  LARGE_BYTES,
  REMOTE_ALLOWANCE_MS,
  SMALL_BYTES,
  deadlineMsFor,
  fractionFor,
  stageCeilingsMs,
} from "./stages.ts";

describe("export stages", () => {
  it("anchors the deadline at 2 700 ms and 13 500 ms on source bytes", () => {
    expect(deadlineMsFor(SMALL_BYTES, false)).toBe(DEADLINE_SMALL_MS);
    expect(deadlineMsFor(LARGE_BYTES, false)).toBe(DEADLINE_LARGE_MS);
  });

  it("clamps below 100 KB and above 1 MB", () => {
    expect(deadlineMsFor(0, false)).toBe(DEADLINE_SMALL_MS);
    expect(deadlineMsFor(LARGE_BYTES * 8, false)).toBe(DEADLINE_LARGE_MS);
  });

  it("interpolates linearly between the two anchors", () => {
    const middle = (SMALL_BYTES + LARGE_BYTES) / 2;
    const expected = Math.round((DEADLINE_SMALL_MS + DEADLINE_LARGE_MS) / 2);

    expect(deadlineMsFor(middle, false)).toBe(expected);
  });

  it("adds the remote allowance once, only when a remote image was fetched", () => {
    expect(deadlineMsFor(SMALL_BYTES, true)).toBe(DEADLINE_SMALL_MS + REMOTE_ALLOWANCE_MS);
    expect(deadlineMsFor(LARGE_BYTES, true)).toBe(DEADLINE_LARGE_MS + REMOTE_ALLOWANCE_MS);
  });

  it("gives each stage a rising fraction and the plan's ceiling", () => {
    const fractions = [
      fractionFor("discover"),
      fractionFor("launch"),
      fractionFor("build"),
      fractionFor("load"),
      fractionFor("print"),
      fractionFor("write"),
      fractionFor("teardown"),
    ];

    expect(fractions).toEqual(Arr.sort(fractions, Order.Number));
    expect(fractions.at(-1)).toBe(1);
    expect(stageCeilingsMs.build).toBe(1_000);
    expect(stageCeilingsMs.launch).toBe(1_250);
  });
});
