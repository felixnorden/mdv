import { describe, expect, it } from "vitest";

import {
  additiveViolations,
  type WireAdditive,
  type WireBaseline,
  type WireShape,
} from "./protocol-baseline.ts";

const baseline: WireBaseline = {
  version: 1,
  tags: ["a"],
  fields: { a: ["_tag", "x"] },
  optionalFields: { a: ["y"] },
  stages: ["one"],
};

const additive: WireAdditive = {
  tags: ["b"],
  fields: { b: ["_tag", "z"] },
  optionalFields: { b: ["w"] },
  stages: ["two"],
};

const shapes: readonly WireShape[] = [
  { tag: "a", fields: ["_tag", "x"], optionalFields: ["y"] },
  { tag: "b", fields: ["_tag", "z"], optionalFields: ["w"] },
];

describe("additiveViolations", () => {
  it("accepts the baseline plus a matching additive entry", () => {
    expect(additiveViolations(baseline, additive, shapes, ["one", "two"])).toEqual([]);
  });

  it("names a baseline tag the schema dropped", () => {
    expect(additiveViolations(baseline, additive, [shapes[1]], ["one", "two"])).toEqual([
      "baseline tag a is missing from the schema",
    ]);
  });

  it("names a changed baseline field list", () => {
    const changed: readonly WireShape[] = [
      { tag: "a", fields: ["_tag", "x2"], optionalFields: ["y"] },
      shapes[1],
    ];

    expect(additiveViolations(baseline, additive, changed, ["one", "two"])).toEqual([
      "baseline tag a changed its fields",
    ]);
  });

  it("names a changed baseline optional field list", () => {
    const changed: readonly WireShape[] = [
      { tag: "a", fields: ["_tag", "x"], optionalFields: ["y2"] },
      shapes[1],
    ];

    expect(additiveViolations(baseline, additive, changed, ["one", "two"])).toEqual([
      "baseline tag a changed its optional fields",
    ]);
  });

  it("names a schema tag that is not listed as additive", () => {
    const extra: readonly WireShape[] = [
      ...shapes,
      { tag: "c", fields: ["_tag"], optionalFields: [] },
    ];

    expect(additiveViolations(baseline, additive, extra, ["one", "two"])).toEqual([
      "tag c is not listed as additive",
    ]);
  });

  it("names additive fields that differ from the schema", () => {
    const changed = { ...additive, fields: { b: ["_tag", "z2"] } };

    expect(additiveViolations(baseline, changed, shapes, ["one", "two"])).toEqual([
      "additive tag b fields differ from the additive list",
    ]);
  });

  it("names additive fields that the additive list omits", () => {
    const changed = { ...additive, fields: {} };

    expect(additiveViolations(baseline, changed, shapes, ["one", "two"])).toEqual([
      "additive tag b fields differ from the additive list",
    ]);
  });

  it("names additive optional fields that differ from the schema", () => {
    const changed = { ...additive, optionalFields: { b: ["w2"] } };

    expect(additiveViolations(baseline, changed, shapes, ["one", "two"])).toEqual([
      "additive tag b optional fields differ from the additive list",
    ]);
  });

  it("names an additive tag the schema dropped", () => {
    const changed = { ...additive, tags: ["b", "d"] };

    expect(additiveViolations(baseline, changed, shapes, ["one", "two"])).toEqual([
      "additive tag d is missing from the schema",
    ]);
  });

  it("names a stage set that differs from the two lists", () => {
    expect(additiveViolations(baseline, additive, shapes, ["one"])).toEqual([
      "stage set differs from the baseline plus the additive list",
    ]);
  });

  it("treats a missing optional-field table as empty", () => {
    const bare: WireBaseline = { ...baseline, fields: {}, optionalFields: {} };
    const bareShapes: readonly WireShape[] = [{ tag: "a", fields: [], optionalFields: [] }];

    expect(
      additiveViolations(bare, { ...additive, tags: [], stages: [] }, bareShapes, ["one"]),
    ).toEqual([]);
  });

  it("treats a missing additive optional-field table as empty", () => {
    const bareShapes: readonly WireShape[] = [
      shapes[0],
      { tag: "b", fields: ["_tag", "z"], optionalFields: [] },
    ];

    expect(
      additiveViolations(baseline, { ...additive, optionalFields: {} }, bareShapes, ["one", "two"]),
    ).toEqual([]);
  });
});
