import { describe, expect, it } from "vitest";

import { INSPECTOR_KEY, readInspectorState, toggleInspectorState } from "./inspector-state.ts";

const fakeStorage = (values: Record<string, string> = {}) => {
  const data = new Map(Object.entries(values));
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

describe("readInspectorState", () => {
  it("takes the caller's default on a first visit", () => {
    expect(readInspectorState({ storage: fakeStorage().storage })).toBe("closed");
    expect(readInspectorState({ storage: fakeStorage().storage, defaultState: "open" })).toBe(
      "open",
    );
  });

  it("reads a stored choice and ignores the old rail name", () => {
    expect(readInspectorState({ storage: fakeStorage({ [INSPECTOR_KEY]: "open" }).storage })).toBe(
      "open",
    );
    expect(
      readInspectorState({ storage: fakeStorage({ [INSPECTOR_KEY]: "closed" }).storage }),
    ).toBe("closed");
    expect(
      readInspectorState({
        storage: fakeStorage({ [INSPECTOR_KEY]: "rail" }).storage,
        defaultState: "closed",
      }),
    ).toBe("closed");
  });
});

describe("toggleInspectorState", () => {
  it("flips the state and writes exactly that key", () => {
    const { storage, writes } = fakeStorage();
    const first = toggleInspectorState("closed", { storage });
    const second = toggleInspectorState(first, { storage });

    expect([first, second]).toEqual(["open", "closed"]);
    expect(writes).toEqual([
      [INSPECTOR_KEY, "open"],
      [INSPECTOR_KEY, "closed"],
    ]);
  });
});
