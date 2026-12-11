import { Array as Arr, Record as Rec, String as Str } from "effect";
import { describe, expect, it } from "vitest";

import { pageSlotOf } from "./appearance.ts";
import {
  COLOR_MODE_KEY,
  defaultPageTheme,
  isPageTheme,
  PAGE_THEME_DARK_KEY,
  PAGE_THEME_LIGHT_KEY,
  PAGE_THEMES,
  pageThemeOf,
  pageThemesFor,
  readColorMode,
  readPageTheme,
  setPageTheme,
  toggleColorMode,
  type PageThemeScheme,
} from "./page-theme.ts";

const SCHEMES: readonly PageThemeScheme[] = ["light", "dark"];

const fakeStorage = (values: Record<string, string> = {}) => {
  const data = new Map(Rec.toEntries(values));
  const writes: Array<readonly [string, string]> = [];
  const removals: string[] = [];

  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
      writes.push([key, value]);
    },
    removeItem: (key: string) => {
      data.delete(key);
      removals.push(key);
    },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  } as Storage;

  return { storage, writes, removals, data };
};

const darkSystem = (query: string) => ({ matches: Str.includes(query, "dark") });
const lightSystem = (query: string) => ({ matches: !Str.includes(query, "dark") });

describe("PAGE_THEMES", () => {
  it("offers ten page themes in a pinned catalogue order", () => {
    expect(Arr.map(PAGE_THEMES, (theme) => theme.name)).toEqual([
      "mdv-light",
      "catppuccin-latte",
      "corporate",
      "garden",
      "mdv-dark",
      "catppuccin-frappe",
      "catppuccin-macchiato",
      "catppuccin-mocha",
      "dim",
      "dracula",
    ]);
    expect(new Set(Arr.map(PAGE_THEMES, (theme) => theme.name)).size).toBe(PAGE_THEMES.length);
    for (const scheme of SCHEMES) {
      expect(Arr.every(pageThemesFor(scheme), (theme) => theme.scheme === scheme)).toBe(true);
    }
  });

  it("names each scheme's themes in catalogue order", () => {
    expect(Arr.map(pageThemesFor("light"), (theme) => theme.name)).toEqual([
      "mdv-light",
      "catppuccin-latte",
      "corporate",
      "garden",
    ]);
    expect(Arr.map(pageThemesFor("dark"), (theme) => theme.name)).toEqual([
      "mdv-dark",
      "catppuccin-frappe",
      "catppuccin-macchiato",
      "catppuccin-mocha",
      "dim",
      "dracula",
    ]);
  });

  it("carries every generated label, including the spelt flavours", () => {
    expect(Arr.map(PAGE_THEMES, (theme) => theme.label)).toEqual([
      "Light",
      "Catppuccin Latte",
      "Corporate",
      "Garden",
      "Dark",
      "Catppuccin Frappé",
      "Catppuccin Macchiato",
      "Catppuccin Mocha",
      "Dim",
      "Dracula",
    ]);
    expect(Arr.every(PAGE_THEMES, (theme) => theme.label.length > 0)).toBe(true);
  });
});

describe("defaultPageTheme", () => {
  it("returns the project's default pair", () => {
    expect(defaultPageTheme("light")).toBe("mdv-light");
    expect(defaultPageTheme("dark")).toBe("mdv-dark");
  });
});

describe("isPageTheme", () => {
  it("rejects a name that declares the other scheme", () => {
    expect(isPageTheme("garden", "dark")).toBe(false);
    expect(isPageTheme("garden", "light")).toBe(true);
    expect(isPageTheme("solarized", "light")).toBe(false);
  });

  it("keeps every Catppuccin flavor out of the other scheme's slot", () => {
    for (const name of ["catppuccin-frappe", "catppuccin-macchiato", "catppuccin-mocha"]) {
      expect(isPageTheme(name, "light"), name).toBe(false);
      expect(isPageTheme(name, "dark"), name).toBe(true);
    }
    expect(isPageTheme("catppuccin-latte", "dark")).toBe(false);
    expect(isPageTheme("catppuccin-latte", "light")).toBe(true);
  });
});

describe("readPageTheme", () => {
  it("reads the stored slots, else each slot's default", () => {
    const { storage } = fakeStorage({ [PAGE_THEME_LIGHT_KEY]: "corporate" });

    expect(readPageTheme({ storage })).toEqual({
      light: "corporate",
      dark: defaultPageTheme("dark"),
    });
  });

  it("rejects a stored name that declares the other scheme or is no longer shipped", () => {
    const { storage } = fakeStorage({
      [PAGE_THEME_LIGHT_KEY]: "dracula",
      [PAGE_THEME_DARK_KEY]: "solarized",
    });

    expect(readPageTheme({ storage })).toEqual({ light: "mdv-light", dark: "mdv-dark" });
  });
});

describe("readColorMode", () => {
  it("follows the system preference when no choice is stored", () => {
    const { storage } = fakeStorage();

    expect(readColorMode({ storage, matchMedia: darkSystem })).toBe("dark");
    expect(readColorMode({ storage, matchMedia: lightSystem })).toBe("light");
  });

  it("prefers the stored choice over the system preference", () => {
    const { storage } = fakeStorage({ [COLOR_MODE_KEY]: "light" });

    expect(readColorMode({ storage, matchMedia: darkSystem })).toBe("light");
  });
});

describe("setPageTheme", () => {
  it("revises exactly one slot key", () => {
    const { storage, writes } = fakeStorage();

    const next = setPageTheme({ light: "mdv-light", dark: "mdv-dark" }, "dark", "dracula", {
      storage,
      configured: null,
    });

    expect(next).toEqual({ light: "mdv-light", dark: "dracula" });
    expect(writes).toEqual([[PAGE_THEME_DARK_KEY, "dracula"]]);
  });

  it("ignores a name that declares the other scheme", () => {
    const { storage, writes } = fakeStorage();
    const slots = { light: "mdv-light", dark: "mdv-dark" };

    expect(setPageTheme(slots, "dark", "garden", { storage, configured: null })).toBe(slots);
    expect(writes).toEqual([]);
  });

  it("stores the configured default as the pick's stamp", () => {
    const { storage, data } = fakeStorage();

    setPageTheme({ light: "mdv-light", dark: "catppuccin-mocha" }, "dark", "dracula", {
      storage,
      configured: "catppuccin-mocha",
    });

    expect(data.get(PAGE_THEME_DARK_KEY)).toBe("dracula");
    expect(data.get(pageSlotOf("dark").stamp)).toBe("catppuccin-mocha");
    expect(data.get(PAGE_THEME_LIGHT_KEY)).toBeUndefined();
    expect(data.get(pageSlotOf("light").stamp)).toBeUndefined();
  });

  it("clears the stamp when no configured default exists", () => {
    const { storage, data } = fakeStorage({
      [pageSlotOf("dark").stamp]: "catppuccin-mocha",
    });

    setPageTheme({ light: "mdv-light", dark: "mdv-dark" }, "dark", "dracula", {
      storage,
      configured: null,
    });

    expect(data.get(PAGE_THEME_DARK_KEY)).toBe("dracula");
    expect(data.get(pageSlotOf("dark").stamp)).toBeUndefined();
  });
});

describe("toggleColorMode", () => {
  it("moves to the other slot and rewrites neither name", () => {
    const { storage, writes } = fakeStorage({
      [PAGE_THEME_LIGHT_KEY]: "corporate",
      [PAGE_THEME_DARK_KEY]: "dim",
    });

    const first = toggleColorMode("light", { storage });
    const second = toggleColorMode(first, { storage });

    expect([first, second]).toEqual(["dark", "light"]);
    expect(writes).toEqual([
      [COLOR_MODE_KEY, "dark"],
      [COLOR_MODE_KEY, "light"],
    ]);
    expect(readPageTheme({ storage })).toEqual({ light: "corporate", dark: "dim" });
  });
});

describe("pageThemeOf", () => {
  it("selects the name of the active slot", () => {
    expect(pageThemeOf({ light: "garden", dark: "dim" }, "dark")).toBe("dim");
  });
});
