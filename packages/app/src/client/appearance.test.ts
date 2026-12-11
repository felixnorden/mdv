import { Record as Rec } from "effect";
import { describe, expect, it } from "vitest";

import { resolveAppearance, type ConfiguredAppearance } from "./appearance.ts";
import {
  CODE_THEME_DARK_KEY,
  CODE_THEME_LIGHT_KEY,
  PAGE_THEME_DARK_KEY,
  PAGE_THEME_LIGHT_KEY,
} from "./appearance.ts";

const DARK_STAMP = `${PAGE_THEME_DARK_KEY}-stamp`;
const LIGHT_STAMP = `${PAGE_THEME_LIGHT_KEY}-stamp`;
const CODE_DARK_STAMP = `${CODE_THEME_DARK_KEY}-stamp`;

const fakeStorage = (values: Record<string, string> = {}) => {
  const data = new Map(Rec.toEntries(values));

  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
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

  return { storage, data };
};

const noConfigured: ConfiguredAppearance = { light: null, dark: null };

const resolve = (
  configured: {
    readonly page?: Partial<ConfiguredAppearance>;
    readonly code?: Partial<ConfiguredAppearance>;
  },
  storage: Storage,
) =>
  resolveAppearance({
    page: { ...noConfigured, ...configured.page },
    code: { ...noConfigured, ...configured.code },
    storage,
  }).page;

describe("resolveAppearance", () => {
  it("returns each slot's configured default when no pick is stored", () => {
    const { storage } = fakeStorage();

    expect(resolve({ page: { dark: "catppuccin-mocha" } }, storage)).toEqual({
      light: "mdv-light",
      dark: "catppuccin-mocha",
    });
  });

  it("a pick stamped under the current configured default wins", () => {
    const { storage } = fakeStorage({
      [PAGE_THEME_DARK_KEY]: "dracula",
      [DARK_STAMP]: "catppuccin-mocha",
    });

    const slots = resolve({ page: { dark: "catppuccin-mocha" } }, storage);

    expect(slots.dark).toBe("dracula");
    expect(slots.light).toBe("mdv-light");
  });

  it("a pick made while nothing was configured wins while nothing is configured", () => {
    const { storage } = fakeStorage({ [PAGE_THEME_DARK_KEY]: "dracula" });

    expect(resolve({}, storage).dark).toBe("dracula");
  });

  it("that pick loses to the first configured default and returns when it is removed", () => {
    const { storage, data } = fakeStorage({ [PAGE_THEME_DARK_KEY]: "dracula" });

    expect(resolve({ page: { dark: "catppuccin-mocha" } }, storage).dark).toBe("catppuccin-mocha");
    expect(resolve({}, storage).dark).toBe("dracula");
    expect(data.get(PAGE_THEME_DARK_KEY)).toBe("dracula");
  });

  it("a pick stamped under another default is inert and stays stored", () => {
    const { storage, data } = fakeStorage({
      [PAGE_THEME_DARK_KEY]: "dracula",
      [DARK_STAMP]: "catppuccin-mocha",
    });

    expect(resolve({ page: { dark: "mdv-dark" } }, storage).dark).toBe("mdv-dark");
    expect(data.get(PAGE_THEME_DARK_KEY)).toBe("dracula");
    expect(data.get(DARK_STAMP)).toBe("catppuccin-mocha");
  });

  it("a stored name the registry no longer admits is treated as absent", () => {
    const { storage, data } = fakeStorage({
      [PAGE_THEME_DARK_KEY]: "solarized",
      [DARK_STAMP]: "mdv-dark",
    });

    expect(resolve({ page: { dark: "mdv-dark" } }, storage).dark).toBe("mdv-dark");
    expect(data.get(PAGE_THEME_DARK_KEY)).toBe("solarized");
  });

  it("an unknown configured name from a newer editor degrades to the shipped default", () => {
    const { storage } = fakeStorage();

    expect(resolve({ page: { dark: "catppuccin-aurora" } }, storage).dark).toBe("mdv-dark");
  });

  it("a stale stamp matches nothing", () => {
    const { storage } = fakeStorage({
      [PAGE_THEME_DARK_KEY]: "dracula",
      [DARK_STAMP]: "solarized",
    });

    expect(resolve({}, storage).dark).toBe("mdv-dark");
  });

  it("resolves each slot from its own two keys", () => {
    const { storage } = fakeStorage({
      [PAGE_THEME_LIGHT_KEY]: "garden",
      [LIGHT_STAMP]: "corporate",
      [PAGE_THEME_DARK_KEY]: "dracula",
      [DARK_STAMP]: "catppuccin-mocha",
    });

    expect(resolve({ page: { light: "corporate", dark: "catppuccin-mocha" } }, storage)).toEqual({
      light: "garden",
      dark: "dracula",
    });
  });

  it("applies the same rule to the code slots, independently of the page slots", () => {
    const { storage, data } = fakeStorage({
      [CODE_THEME_DARK_KEY]: "dark-plus",
      [CODE_DARK_STAMP]: "catppuccin-mocha",
    });

    const appearance = resolveAppearance({
      page: noConfigured,
      code: { light: "github-light-high-contrast", dark: "catppuccin-mocha" },
      storage,
    });

    expect(appearance.code).toEqual({
      light: "github-light-high-contrast",
      dark: "dark-plus",
    });
    expect(appearance.page).toEqual({ light: "mdv-light", dark: "mdv-dark" });
    expect(data.get(CODE_THEME_DARK_KEY)).toBe("dark-plus");
  });

  it("keeps a code pick stamped under another default inert", () => {
    const { storage } = fakeStorage({
      [CODE_THEME_DARK_KEY]: "dark-plus",
      [CODE_DARK_STAMP]: "catppuccin-mocha",
    });

    const appearance = resolveAppearance({
      page: noConfigured,
      code: { light: null, dark: "github-dark-high-contrast" },
      storage,
    });

    expect(appearance.code.dark).toBe("github-dark-high-contrast");
  });

  it("resolves the code light slot from its own keys", () => {
    const { storage } = fakeStorage({ [CODE_THEME_LIGHT_KEY]: "light-plus" });

    const appearance = resolveAppearance({ page: noConfigured, code: noConfigured, storage });

    expect(appearance.code.light).toBe("light-plus");
    expect(appearance.code.dark).toBe("github-dark-high-contrast");
  });
});
