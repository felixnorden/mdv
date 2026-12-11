import { Array as Arr, Order, Result, Struct } from "effect";
import { describe, expect, it } from "vitest";

import { diagramState, initialState, type DiagramState } from "./state.ts";

describe("diagramState", () => {
  it("moves to drawn when the module resolves", () => {
    const pending = initialState("h1");
    const outcome = Result.succeed("<svg></svg>");

    const next = diagramState(pending, { _tag: "resolved", generation: "h1", outcome });

    expect(next).toEqual({ _tag: "drawn", generation: "h1" });
  });

  it("discards a result whose generation is stale", () => {
    const pending = initialState("A");
    const outcome = Result.succeed("<svg></svg>");

    const next = diagramState(pending, { _tag: "resolved", generation: "B", outcome });

    expect(next).toBe(pending);
  });

  it("moves to failed with the rejection class when the renderer throws", () => {
    const pending = initialState("h1");

    const next = diagramState(pending, {
      _tag: "unavailable",
      generation: "h1",
      failure: "rejected",
      line: 4,
    });

    expect(next).toEqual({ _tag: "failed", generation: "h1", failure: "rejected", line: 4 });
  });

  it("keeps the failure class opaque when the renderer's message is prose", () => {
    const pending = initialState("h1");

    const next = diagramState(pending, {
      _tag: "unavailable",
      generation: "h1",
      failure: "rejected",
      line: 4,
    });

    expect(Arr.sort(Struct.keys(next), Order.String)).toEqual([
      "_tag",
      "failure",
      "generation",
      "line",
    ]);
  });

  it("ignores a repeated resolution when the generation is settled", () => {
    const drawn: DiagramState = { _tag: "drawn", generation: "h1" };
    const outcome = Result.succeed("<svg></svg>");

    const next = diagramState(drawn, { _tag: "resolved", generation: "h1", outcome });

    expect(next).toBe(drawn);
  });

  it("keeps the failure when the family fails to arrive", () => {
    const pending = initialState("h1");

    const next = diagramState(pending, {
      _tag: "unavailable",
      generation: "h1",
      failure: "unregistered",
    });

    expect(next).toEqual({ _tag: "failed", generation: "h1", failure: "unregistered" });
  });
});
