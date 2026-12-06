import { describe, expect, it } from "vitest";

import { GATE_NOTICE, bootPorted, mountEmptyRegion, portedArmRequested } from "./gate.ts";

/** A container and the document it would create the region from, nothing more. */
const fakeDom = () => {
  const created: Array<{
    readonly tagName: string;
    readonly dataset: Record<string, string>;
    readonly children: readonly unknown[];
  }> = [];
  const appended: unknown[] = [];
  const container = {
    ownerDocument: {
      createElement: (tagName: string) => {
        const element = {
          tagName,
          dataset: {} as Record<string, string>,
          children: [] as unknown[],
        };
        created.push(element);
        return element;
      },
    },
    append: (element: unknown) => {
      appended.push(element);
    },
    get childElementCount() {
      return appended.length;
    },
  } as unknown as HTMLElement;
  return { container, created, appended };
};

describe("bootPorted", () => {
  it("mounts nothing without its condition", () => {
    const { container } = fakeDom();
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

  it("mounts an empty region with its condition", () => {
    const { container, created, appended } = fakeDom();
    const notices: string[] = [];

    const result = bootPorted({
      location: { search: "?arm=effect" },
      container,
      mount: mountEmptyRegion,
      notice: (text) => {
        notices.push(text);
      },
    });

    expect(result).toBe("mounted");
    expect(notices).toHaveLength(0);
    expect(created.map((element) => element.tagName)).toEqual(["main"]);
    expect(created[0]?.dataset).toEqual({ effectRoot: "" });
    expect(created[0]?.children).toEqual([]);
    expect(appended).toEqual(created);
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
