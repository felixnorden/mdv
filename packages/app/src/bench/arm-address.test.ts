/**
 * A measured window loads the page its arm label names. The mapping is one
 * table, because a query string or a fallback would decide the page by accident
 * — the defect this file proves fixed.
 */
import { describe, expect, it } from "vitest";

import { portedArmRequested } from "../client/effect/gate.ts";
import { armAddress } from "./arm-address.ts";
import type { Arm } from "./schedule.ts";

const BASE = "http://127.0.0.1:4317/";

describe("armAddress", () => {
  it("opens the ported entry behind the gate's flag for the effect arm", () => {
    const address = armAddress(BASE, "effect");
    expect(address.endsWith("effect/index.html?arm=effect")).toBe(true);
    expect(portedArmRequested(new URL(address))).toBe(true);
  });

  it("leaves the React arm at the server's own URL", () => {
    expect(armAddress(BASE, "react")).toBe(BASE);
    expect(portedArmRequested(new URL(armAddress(BASE, "react")))).toBe(false);
  });

  it("refuses a wrong arm label rather than guess a page", () => {
    expect(() => armAddress(BASE, "chrome" as unknown as Arm)).toThrow(/unknown arm/u);
  });
});
