import { Array as Arr, Record as Rec, String as Str } from "effect";
import { describe, expect, it } from "vitest";

import { bootView } from "./boot.ts";
import { CODE_THEME_DARK_KEY, CODE_THEME_LIGHT_KEY, codeSlotOf, pageSlotOf } from "./appearance.ts";
import { readDisplay } from "./display.ts";
import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from "./theme-defaults.ts";

import { COLOR_MODE_KEY, PAGE_THEME_DARK_KEY, PAGE_THEME_LIGHT_KEY } from "./page-theme.ts";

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

const recordingRoot = () => {
  const calls: Array<readonly [string, string]> = [];
  return {
    calls,
    root: {
      setAttribute: (name: string, value: string) => {
        calls.push([name, value]);
      },
    },
  };
};

const darkSystem = (query: string) => ({ matches: Str.includes(query, "dark") });
const lightSystem = (query: string) => ({ matches: !Str.includes(query, "dark") });

describe("bootView", () => {
  it("resolves and applies the validated view before the root renders", () => {
    const { storage } = fakeStorage({
      [PAGE_THEME_LIGHT_KEY]: "dracula",
      [PAGE_THEME_DARK_KEY]: "solarized",
      [CODE_THEME_LIGHT_KEY]: "no-such-theme",
      "preview-width": "wide",
    });
    const { calls, root } = recordingRoot();

    const booted = bootView({
      storage,
      matchMedia: darkSystem,
      display: readDisplay({ storage }),
      root,
    });

    expect(booted.slots).toEqual({ light: "mdv-light", dark: "mdv-dark" });
    expect(booted.mode).toBe("dark");
    expect(booted.presets).toEqual({ width: "wide", scale: "normal" });
    expect(calls).toEqual([
      ["data-theme", "mdv-dark"],
      ["data-color-mode", "dark"],
      ["data-width", "wide"],
      ["data-scale", "normal"],
    ]);
    expect(booted.display.light.id).toBe(DEFAULT_LIGHT_THEME);
    expect(booted.display.dark.id).toBe(DEFAULT_DARK_THEME);
  });

  it("uses the stored slot for the active mode", () => {
    const { storage } = fakeStorage({
      [PAGE_THEME_LIGHT_KEY]: "garden",
      [COLOR_MODE_KEY]: "light",
    });
    const { calls, root } = recordingRoot();

    const booted = bootView({
      storage,
      matchMedia: darkSystem,
      display: readDisplay({ storage }),
      root,
    });

    expect(booted.view).toEqual({
      pageTheme: "garden",
      colorMode: "light",
      width: "normal",
      scale: "normal",
    });
    expect(calls[0]).toEqual(["data-theme", "garden"]);
  });

  it("boots the appearance the served page carried", () => {
    // The server writes the configured pair into the page, so the first frame is
    // the reader's theme even though no session frame has arrived yet.
    const { storage } = fakeStorage();
    const { calls, root } = recordingRoot();
    const seed = {
      mode: "dark" as const,
      page: { light: null, dark: "catppuccin-mocha" },
      code: { light: null, dark: "dark-plus" },
    };

    const booted = bootView({
      storage,
      matchMedia: lightSystem,
      display: readDisplay({ storage, configured: seed.code }),
      root,
      seed,
    });

    expect(booted.view).toEqual({
      pageTheme: "catppuccin-mocha",
      colorMode: "dark",
      width: "normal",
      scale: "normal",
    });
    expect(calls[0]).toEqual(["data-theme", "catppuccin-mocha"]);
    expect(booted.display.dark.id).toBe("dark-plus");
  });

  it("retires a pick the seed's stamp disagrees with", () => {
    const { storage } = fakeStorage({
      [PAGE_THEME_DARK_KEY]: "dracula",
      [pageSlotOf("dark").stamp]: "dim",
    });
    const { calls, root } = recordingRoot();

    bootView({
      storage,
      matchMedia: darkSystem,
      display: readDisplay({ storage }),
      root,
      seed: {
        mode: "dark",
        page: { light: null, dark: "catppuccin-mocha" },
        code: { light: null, dark: null },
      },
    });

    expect(calls[0]).toEqual(["data-theme", "catppuccin-mocha"]);
  });

  it("a page with no session paints a stamped pick, not the shipped default", () => {
    // A pick made under a configured default carries that default as its stamp.
    // No session means no default is known, so the stamp cannot retire the pick:
    // the first paint is the pick, and no shipped default is painted first.
    const { storage } = fakeStorage({
      [PAGE_THEME_DARK_KEY]: "dracula",
      [pageSlotOf("dark").stamp]: "catppuccin-mocha",
      [CODE_THEME_DARK_KEY]: "catppuccin-mocha",
      [codeSlotOf("dark").stamp]: "dark-plus",
      [COLOR_MODE_KEY]: "dark",
    });
    const { calls, root } = recordingRoot();

    const booted = bootView({
      storage,
      matchMedia: darkSystem,
      display: readDisplay({ storage }),
      root,
    });

    expect(booted.slots.dark).toBe("dracula");
    expect(booted.view.pageTheme).toBe("dracula");
    expect(calls[0]).toEqual(["data-theme", "dracula"]);
    expect(Arr.filter(calls, ([name]) => name === "data-theme")).toEqual([
      ["data-theme", "dracula"],
    ]);
    expect(booted.display.dark.id).toBe("catppuccin-mocha");
  });
});
