import { describe, expect, it } from "vitest";

import { GATE_NOTICE, bootPorted, portedArmRequested, specimenRequested } from "./gate.ts";

/** The gate never touches the DOM itself, so a counter is enough. */
const fakeContainer = (): HTMLElement => ({ childElementCount: 0 }) as unknown as HTMLElement;

describe("bootPorted", () => {
  it("mounts nothing without its condition", () => {
    const container = fakeContainer();
    const mounts: HTMLElement[] = [];
    const notices: string[] = [];

    const result = bootPorted({
      location: { search: "" },
      container,
      mount: (target) => {
        mounts.push(target);
      },
      notice: (text) => {
        notices.push(text);
      },
    });

    expect(result).toBe("gated");
    expect(mounts).toHaveLength(0);
    expect(container.childElementCount).toBe(0);
    expect(notices).toEqual([GATE_NOTICE]);
    expect(GATE_NOTICE).toContain("arm=effect");
  });

  it("mounts once with its condition", () => {
    const container = fakeContainer();
    const mounts: HTMLElement[] = [];
    const notices: string[] = [];

    const result = bootPorted({
      location: { search: "?arm=effect" },
      container,
      mount: (target) => {
        mounts.push(target);
      },
      notice: (text) => {
        notices.push(text);
      },
    });

    expect(result).toBe("mounted");
    expect(mounts).toEqual([container]);
    expect(notices).toHaveLength(0);
  });
});

describe("specimenRequested", () => {
  it("names the review surface beside any other parameter", () => {
    // The design-system page is not the experiment: its own flag is enough,
    // with or without the arm's, because that is the address today's page has.
    expect(specimenRequested({ search: "?specimen" })).toBe(true);
    expect(specimenRequested({ search: "?specimen&arm=effect" })).toBe(true);
    expect(specimenRequested({ search: "?arm=effect" })).toBe(false);
    expect(specimenRequested({ search: "?specimens" })).toBe(false);
  });
});

describe("portedArmRequested", () => {
  it("opens on the exact flag, beside other parameters", () => {
    expect(portedArmRequested({ search: "?arm=effect" })).toBe(true);
    expect(portedArmRequested({ search: "?fixture=kitchen-sink&arm=effect" })).toBe(true);
  });

  it("fails closed on a near match", () => {
    for (const search of [
      "",
      "?",
      "?arm=",
      "?arm=Effect",
      "?arm=effectx",
      "?other=arm=effect",
      "?arm=react",
    ]) {
      expect(portedArmRequested({ search })).toBe(false);
    }
  });
});
