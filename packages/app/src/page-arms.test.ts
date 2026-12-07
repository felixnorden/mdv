/**
 * The address `preview --arm effect` opens is the address the ported page's gate
 * accepts. Both halves are pure, so the two can be read against each other here
 * rather than discovered in a browser: a CLI that opened a subtly different query
 * would show today's page to someone asking for the port.
 */
import { describe, expect, it } from "vitest";

import { portedArmRequested } from "./client/effect/gate.ts";
import { pageAddress, pagePath } from "./page-arms.ts";

const BASE = "http://127.0.0.1:4317/";

describe("pageAddress", () => {
  it("leaves today's page at the server's own URL", () => {
    expect(pageAddress(BASE, "react")).toBe(BASE);
  });

  it("opens the ported entry behind the gate's flag", () => {
    const address = pageAddress(BASE, "effect");
    expect(address).toBe(`${BASE}${pagePath("effect")}?arm=effect`);
    expect(portedArmRequested(new URL(address))).toBe(true);
  });

  it("gates the page it opens for today's arm", () => {
    // The consequence of the same predicate: today's URL carries no arm, so the
    // ported entry would refuse to mount there.
    expect(portedArmRequested(new URL(pageAddress(BASE, "react")))).toBe(false);
  });
});
