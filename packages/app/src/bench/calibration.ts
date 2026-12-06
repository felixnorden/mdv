// The calibration gate: the plan's only decision point, expressed as code so
// "the plan ended" is reproducible and the cap can never be inferred.
import type { Surface } from "./mapping.ts";

export type CalibrationEndReason =
  | "cap-unsigned"
  | "over-cap"
  | "no-port"
  | "second-adapter-module"
  | "divergence-exceptions"
  | "no-room";

export type CalibrationInput = {
  readonly estimateHours: number;
  readonly signedCapHours: number | null;
  readonly agreedExceptions: number | null;
  readonly actualExceptions: number;
  readonly room: boolean;
  readonly scope:
    | { readonly kind: "port"; readonly surfaces: readonly [Surface] }
    | { readonly kind: "no-port"; readonly reason: string; readonly detail: string };
  readonly stopRules?: {
    readonly secondAdapterModule?: boolean;
    readonly noRoom?: boolean;
  };
  readonly slices: readonly number[];
};

export type CalibrationDecision =
  | {
      readonly decision: "port";
      readonly selected: readonly Surface[];
      readonly slices: readonly number[];
    }
  | {
      readonly decision: "return-to-design";
      readonly reason: CalibrationEndReason;
      readonly ending: string;
    };

export class CalibrationNotCleared extends Error {
  constructor(detail: string) {
    super(`calibration not cleared: ${detail}`);
    this.name = "CalibrationNotCleared";
  }
}

const end = (reason: CalibrationEndReason, ending: string): CalibrationDecision => ({
  decision: "return-to-design",
  reason,
  ending,
});

export const calibrationDecision = (input: CalibrationInput): CalibrationDecision => {
  if (input.signedCapHours === null) {
    return end("cap-unsigned", "the engineer has not signed the effort cap");
  }
  if (input.estimateHours > input.signedCapHours) {
    return end(
      "over-cap",
      `the estimate ${String(input.estimateHours)} h exceeds the signed cap ${String(input.signedCapHours)} h`,
    );
  }
  if (input.agreedExceptions === null) {
    return end(
      "divergence-exceptions",
      "the divergence-exception count was not agreed at the checkpoint",
    );
  }
  if (input.actualExceptions > input.agreedExceptions) {
    return end(
      "divergence-exceptions",
      `${String(input.actualExceptions)} divergence exceptions exceed the agreed ${String(input.agreedExceptions)}`,
    );
  }
  if (input.stopRules?.secondAdapterModule === true) {
    return end(
      "second-adapter-module",
      "a second module appeared for a concern the adapter boundary already owns",
    );
  }
  if (input.scope.kind === "no-port") {
    return end("no-port", `the register selected no-port: ${input.scope.detail}`);
  }
  if (!input.room || input.stopRules?.noRoom === true) {
    return end("no-room", "calibration showed no detectable room to win");
  }
  return { decision: "port", selected: [...input.scope.surfaces], slices: [...input.slices] };
};

/** A port slice may not run without a `port` decision on record. */
export const portPrecondition = (decision: CalibrationDecision, row: string): void => {
  if (decision.decision !== "port") {
    throw new CalibrationNotCleared(
      `the recorded decision is ${decision.decision} (${decision.reason}); row ${row} cannot run`,
    );
  }
};
