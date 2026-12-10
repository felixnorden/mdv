import type { DiagramFailure } from "@mdv/core/protocol";
import { Result } from "effect";

import type { RenderOutcome } from "./engine.ts";

/**
 * The four states as values, so every rule is provable without a DOM. State
 * holds no height: CSS sizes the region and the drawing (D12).
 */
export type DiagramState =
  | { readonly _tag: "pending"; readonly generation: string }
  | { readonly _tag: "drawn"; readonly generation: string }
  | {
      readonly _tag: "failed";
      readonly generation: string;
      readonly failure: DiagramFailure;
      readonly line?: number;
    };

export type DiagramEvent =
  | { readonly _tag: "resolved"; readonly generation: string; readonly outcome: RenderOutcome }
  | {
      readonly _tag: "unavailable";
      readonly generation: string;
      readonly failure: DiagramFailure;
      readonly line?: number;
    };

export const initialState = (generation: string): DiagramState => ({
  _tag: "pending",
  generation,
});

const failed = (
  generation: string,
  failure: DiagramFailure,
  line: number | undefined,
): DiagramState => ({
  _tag: "failed",
  generation,
  failure,
  ...(line === undefined ? {} : { line }),
});

/**
 * A settled state is inert, and an event whose generation differs from the
 * state's is discarded. Staleness is decided here, never in the loader.
 */
export const diagramState = (state: DiagramState, event: DiagramEvent): DiagramState => {
  if (state._tag !== "pending") return state;
  if (event.generation !== state.generation) return state;

  if (event._tag === "unavailable") {
    return failed(event.generation, event.failure, event.line);
  }
  return Result.isSuccess(event.outcome)
    ? { _tag: "drawn", generation: event.generation }
    : failed(event.generation, event.outcome.failure.reason, event.outcome.failure.line);
};
