import { describe, expect, it } from "vitest";

import {
  CalibrationNotCleared,
  calibrationDecision,
  portPrecondition,
  type CalibrationInput,
} from "./calibration.ts";

const input = (overrides: Partial<CalibrationInput> = {}): CalibrationInput => ({
  estimateHours: 80,
  signedCapHours: 96,
  agreedExceptions: 2,
  actualExceptions: 1,
  room: true,
  scope: { kind: "port", surfaces: ["block-list"] },
  slices: [13, 14],
  ...overrides,
});

describe("calibration decision", () => {
  it("refuses a port without a signed cap", () => {
    expect(calibrationDecision(input({ signedCapHours: null }))).toEqual({
      decision: "return-to-design",
      reason: "cap-unsigned",
      ending: "the engineer has not signed the effort cap",
    });
  });

  it("returns to design when the estimate is over the cap, keeping both numbers", () => {
    const decision = calibrationDecision(input({ estimateHours: 120, signedCapHours: 96 }));
    expect(decision.decision).toBe("return-to-design");
    if (decision.decision !== "return-to-design") return;
    expect(decision.reason).toBe("over-cap");
    expect(decision.ending).toContain("120");
    expect(decision.ending).toContain("96");
  });

  it("lets the no-port row end the work and name where the cost lives", () => {
    const decision = calibrationDecision(
      input({
        scope: { kind: "no-port", reason: "row-no-port", detail: "markup production upstream" },
        slices: [],
      }),
    );
    expect(decision.decision).toBe("return-to-design");
    if (decision.decision !== "return-to-design") return;
    expect(decision.reason).toBe("no-port");
    expect(decision.ending).toContain("markup production upstream");
  });

  it("ends the work on each stop rule alone", () => {
    expect(calibrationDecision(input({ stopRules: { secondAdapterModule: true } })).decision).toBe(
      "return-to-design",
    );
    expect(calibrationDecision(input({ actualExceptions: 4, agreedExceptions: 2 })).decision).toBe(
      "return-to-design",
    );
    expect(calibrationDecision(input({ room: false })).decision).toBe("return-to-design");
  });

  it("ports with a signed cap and names the selected surface", () => {
    expect(calibrationDecision(input())).toEqual({
      decision: "port",
      selected: ["block-list"],
      slices: [13, 14],
    });
  });

  it("reads the exception count from the signature, never from the plan", () => {
    const strict = calibrationDecision(input({ agreedExceptions: 2, actualExceptions: 4 }));
    const loose = calibrationDecision(input({ agreedExceptions: 5, actualExceptions: 4 }));
    expect(strict.decision).toBe("return-to-design");
    expect(loose.decision).toBe("port");
  });

  it("refuses a port slice without a port decision on record", () => {
    const decision = calibrationDecision(input({ room: false }));
    expect(() => portPrecondition(decision, "render-1mb × patch-latency")).toThrow(
      CalibrationNotCleared,
    );
  });
});
