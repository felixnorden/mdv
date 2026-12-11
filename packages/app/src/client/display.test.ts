import { Array as Arr, Record as Rec } from "effect";

import { describe, expect, it } from "vitest";

import { codeSlotOf } from "./appearance.ts";
import {
  DARK_THEME_KEY,
  defaultDisplay,
  LIGHT_THEME_KEY,
  optionsForMode,
  readDisplay,
  sheetUrl,
  toggleLineNumbers,
  withTheme,
} from "./display.ts";
import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from "./theme-defaults.ts";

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

  return { storage, writes, data };
};

const noConfigured = { light: null, dark: null } as const;

describe("readDisplay", () => {
  it("resolves the stored pair, else the defaults", () => {
    const stored = fakeStorage({
      [LIGHT_THEME_KEY]: "light-plus",
      [DARK_THEME_KEY]: "dark-plus",
    });
    expect(readDisplay({ storage: stored.storage, configured: noConfigured }).light.id).toBe(
      "light-plus",
    );
    expect(readDisplay({ storage: stored.storage, configured: noConfigured }).dark.id).toBe(
      "dark-plus",
    );

    const empty = fakeStorage();
    expect(readDisplay({ storage: empty.storage, configured: noConfigured }).light.id).toBe(
      DEFAULT_LIGHT_THEME,
    );
    expect(readDisplay({ storage: empty.storage, configured: noConfigured }).dark.id).toBe(
      DEFAULT_DARK_THEME,
    );
  });

  it("ignores a stored id that is not offered, or that belongs to the other mode", () => {
    const removed = fakeStorage({ [LIGHT_THEME_KEY]: "not-a-theme" });
    expect(readDisplay({ storage: removed.storage, configured: noConfigured }).light.id).toBe(
      DEFAULT_LIGHT_THEME,
    );

    const wrongMode = fakeStorage({
      [LIGHT_THEME_KEY]: DEFAULT_DARK_THEME,
      [DARK_THEME_KEY]: "dark-plus",
    });
    const display = readDisplay({ storage: wrongMode.storage, configured: noConfigured });
    expect(display.light.id).toBe(DEFAULT_LIGHT_THEME);
    expect(display.dark.id).toBe("dark-plus");
  });

  it("applies a configured code default over an unstamped pick", () => {
    const { storage } = fakeStorage({ [DARK_THEME_KEY]: "dark-plus" });

    const display = readDisplay({
      storage,
      configured: { light: null, dark: DEFAULT_DARK_THEME },
    });

    expect(display.dark.id).toBe(DEFAULT_DARK_THEME);
    expect(storage.getItem(DARK_THEME_KEY)).toBe("dark-plus");
  });

  it("paints a stamped pick before the first session member arrives", () => {
    // The boot read has no configured default, so the stamp decides nothing and
    // the stored sheet joins the head looking exactly as it did last time.
    const { storage } = fakeStorage({
      [DARK_THEME_KEY]: "catppuccin-mocha",
      [codeSlotOf("dark").stamp]: "dark-plus",
    });

    expect(readDisplay({ storage }).dark.id).toBe("catppuccin-mocha");

    // The same pick under a session that names another default stays inert.
    expect(
      readDisplay({ storage, configured: { light: null, dark: DEFAULT_DARK_THEME } }).dark.id,
    ).toBe(DEFAULT_DARK_THEME);
  });
});

describe("withTheme", () => {
  it("writes only the touched key", () => {
    const { storage, writes } = fakeStorage();

    const next = withTheme(defaultDisplay(), "light", "light-plus", {
      storage,
      configured: null,
    });

    expect(next.light.id).toBe("light-plus");
    expect(next.dark.id).toBe(DEFAULT_DARK_THEME);
    expect(writes).toEqual([[LIGHT_THEME_KEY, "light-plus"]]);
  });

  it("stores the configured default as the pick's stamp in the same call", () => {
    const { storage, data } = fakeStorage();

    withTheme(defaultDisplay(), "dark", "catppuccin-mocha", {
      storage,
      configured: "dark-plus",
    });

    expect(data.get(DARK_THEME_KEY)).toBe("catppuccin-mocha");
    expect(data.get(`${DARK_THEME_KEY}-stamp`)).toBe("dark-plus");
    expect(data.get(LIGHT_THEME_KEY)).toBeUndefined();
    expect(data.get(`${LIGHT_THEME_KEY}-stamp`)).toBeUndefined();

    const cleared = fakeStorage({ [`${DARK_THEME_KEY}-stamp`]: "dark-plus" });
    withTheme(defaultDisplay(), "dark", "catppuccin-mocha", {
      storage: cleared.storage,
      configured: null,
    });
    expect(cleared.data.get(`${DARK_THEME_KEY}-stamp`)).toBeUndefined();
  });

  it("leaves the display alone for an id of the other mode", () => {
    const { storage, writes } = fakeStorage();
    const display = defaultDisplay();

    expect(withTheme(display, "light", DEFAULT_DARK_THEME, { storage, configured: null })).toBe(
      display,
    );
    expect(writes).toEqual([]);
  });
});

describe("line numbers", () => {
  it("defaults to off and reads the stored choice", () => {
    expect(
      readDisplay({ storage: fakeStorage().storage, configured: noConfigured }).lineNumbers,
    ).toBe(false);
    expect(
      readDisplay({
        storage: fakeStorage({ "preview-line-numbers": "on" }).storage,
        configured: noConfigured,
      }).lineNumbers,
    ).toBe(true);
  });

  it("treats an unknown stored value as off", () => {
    expect(
      readDisplay({
        storage: fakeStorage({ "preview-line-numbers": "yes" }).storage,
        configured: noConfigured,
      }).lineNumbers,
    ).toBe(false);
  });

  it("toggles and persists as a new object", () => {
    const { storage, writes } = fakeStorage();
    const display = defaultDisplay();

    const next = toggleLineNumbers(display, { storage });

    expect(next).not.toBe(display);
    expect(next.lineNumbers).toBe(true);
    expect(writes).toEqual([["preview-line-numbers", "on"]]);
  });
});

describe("optionsForMode", () => {
  it("offers each slot only its own mode", () => {
    for (const mode of ["light", "dark"] as const) {
      const options = optionsForMode(mode);
      expect(options.length).toBeGreaterThan(0);
      for (const option of options) expect(option.type).toBe(mode);
      expect(
        Arr.some(
          options,
          (option) => option.id === (mode === "light" ? DEFAULT_LIGHT_THEME : DEFAULT_DARK_THEME),
        ),
      ).toBe(true);
    }
  });
});

describe("sheetUrl", () => {
  it("maps a theme id to one sheet URL spelling", () => {
    expect(sheetUrl("some-theme")).toBe("/theme-sheets/some-theme.css");
  });
});
