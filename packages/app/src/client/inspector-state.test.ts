import { Record as Rec } from "effect";
import { describe, expect, it } from "vitest";

import {
  CHROME_KEY,
  LEGACY_INSPECTOR_KEY,
  closeChromeState,
  readChromeState,
  toggleChromeState,
} from "./inspector-state.ts";

const fakeStorage = (values: Record<string, string> = {}) => {
  const data = new Map(Rec.toEntries(values));
  const writes: Array<readonly [string, string]> = [];

  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
      writes.push([key, value]);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  } as Storage;

  return { storage, writes };
};

describe("readChromeState", () => {
  it("takes the caller's default on a first visit", () => {
    expect(readChromeState({ storage: fakeStorage().storage })).toBe("nothing");
    expect(readChromeState({ storage: fakeStorage().storage, defaultState: "settings" })).toBe(
      "settings",
    );
  });

  it("reads the widened value and every card", () => {
    for (const value of ["nothing", "settings", "issues"] as const) {
      expect(readChromeState({ storage: fakeStorage({ [CHROME_KEY]: value }).storage })).toBe(
        value,
      );
    }
  });

  it("reads an old inspector value so a preference survives the rename", () => {
    expect(
      readChromeState({ storage: fakeStorage({ [LEGACY_INSPECTOR_KEY]: "open" }).storage }),
    ).toBe("settings");
    expect(
      readChromeState({ storage: fakeStorage({ [LEGACY_INSPECTOR_KEY]: "closed" }).storage }),
    ).toBe("nothing");
  });

  it("treats an unknown value as nothing open", () => {
    expect(readChromeState({ storage: fakeStorage({ [CHROME_KEY]: "garbage" }).storage })).toBe(
      "nothing",
    );
    expect(
      readChromeState({
        storage: fakeStorage({ [CHROME_KEY]: "garbage" }).storage,
        defaultState: "issues",
      }),
    ).toBe("issues");
  });
});

describe("toggleChromeState", () => {
  it("opens one card and closes the other", () => {
    const { storage, writes } = fakeStorage();
    const settings = toggleChromeState("nothing", "settings", { storage });
    const issues = toggleChromeState(settings, "issues", { storage });

    expect([settings, issues]).toEqual(["settings", "issues"]);
    expect(writes).toEqual([
      [CHROME_KEY, "settings"],
      [CHROME_KEY, "issues"],
    ]);
  });

  it("closes the card its own button owns", () => {
    expect(toggleChromeState("issues", "issues", { storage: fakeStorage().storage })).toBe(
      "nothing",
    );
  });
});

describe("closeChromeState", () => {
  it("writes nothing open", () => {
    const { storage, writes } = fakeStorage({ [CHROME_KEY]: "issues" });

    expect(closeChromeState({ storage })).toBe("nothing");
    expect(writes).toEqual([[CHROME_KEY, "nothing"]]);
  });
});
