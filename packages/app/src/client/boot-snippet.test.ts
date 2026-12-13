import { Array as Arr, Order, Record as Rec, String as Str } from "effect";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import { prePaintScript } from "./boot-snippet.ts";
import { jsonValueOf } from "@mdv/core/json-text";
import { PAGE_THEMES } from "./page-theme.ts";

type SnippetOptions = {
  readonly values?: Record<string, string>;
  readonly throws?: boolean;
  readonly prefersDark?: boolean;
  readonly seed?: unknown;
};

/** Execute the snippet in a bare context: no runner globals, only the browser's. */
const runSnippet = (options: SnippetOptions = {}): Map<string, string> => {
  const data = new Map(Rec.toEntries(options.values ?? {}));
  const attributes = new Map<string, string>();

  runInNewContext(prePaintScript, {
    window: {
      __mdvAppearance: options.seed,
      sessionStorage: {
        getItem: (key: string) => {
          if (options.throws === true) throw new Error("storage denied");
          return data.get(key) ?? null;
        },
      },
      matchMedia: (query: string) => ({
        matches: options.prefersDark === true && Str.includes(query, "dark"),
      }),
    },
    document: {
      documentElement: {
        setAttribute: (name: string, value: string) => {
          attributes.set(name, value);
        },
      },
    },
  });

  return attributes;
};

describe("prePaintScript", () => {
  it("validates and applies all four axes", () => {
    const attributes = runSnippet({
      values: {
        "preview-page-theme-light": "corporate",
        "preview-page-theme-dark": "dracula",
        "preview-color-mode": "dark",
        "preview-width": "wide",
        "preview-scale": "large",
      },
    });

    expect(Rec.fromEntries(attributes)).toEqual({
      "data-theme": "dracula",
      "data-color-mode": "dark",
      "data-width": "wide",
      "data-scale": "large",
    });
  });

  it("falls back per axis for corrupt values", () => {
    const attributes = runSnippet({
      values: {
        "preview-page-theme-light": "dracula",
        "preview-page-theme-dark": "solarized",
        "preview-color-mode": "purple",
        "preview-width": "huge",
        "preview-scale": "small",
      },
    });

    expect(Rec.fromEntries(attributes)).toEqual({
      "data-theme": "mdv-light",
      "data-color-mode": "light",
      "data-width": "normal",
      "data-scale": "small",
    });
  });

  it("follows the system preference when no mode is stored", () => {
    expect(runSnippet({ prefersDark: true }).get("data-color-mode")).toBe("dark");
    expect(runSnippet().get("data-color-mode")).toBe("light");
  });

  it("leaves the page on the defaults when storage throws", () => {
    const attributes = runSnippet({ throws: true });

    expect(Rec.fromEntries(attributes)).toEqual({
      "data-theme": "mdv-light",
      "data-color-mode": "light",
      "data-width": "normal",
      "data-scale": "normal",
    });
  });

  it("bakes exactly the catalogue's names, one ordered list per scheme", () => {
    const literal = /var themes = (\{[^;]*\});/u.exec(prePaintScript)?.[1];
    if (literal === undefined) throw new Error("the snippet bakes no theme list");

    const baked = jsonValueOf(literal) as Record<string, readonly string[]>;

    expect(baked).toEqual({
      light: Arr.map(
        Arr.filter(PAGE_THEMES, (theme) => theme.scheme === "light"),
        (theme) => theme.name,
      ),
      dark: Arr.map(
        Arr.filter(PAGE_THEMES, (theme) => theme.scheme === "dark"),
        (theme) => theme.name,
      ),
    });
    expect(Arr.sort(Rec.values(baked).flat(), Order.String)).toEqual(
      Arr.sort(
        Arr.map(PAGE_THEMES, (theme) => theme.name),
        Order.String,
      ),
    );
  });

  it("paints the configured pair the served page carries", () => {
    const attributes = runSnippet({
      seed: {
        mode: "dark",
        page: { light: null, dark: "catppuccin-mocha" },
        code: { light: null, dark: null },
      },
    });

    expect(attributes.get("data-theme")).toBe("catppuccin-mocha");
    expect(attributes.get("data-color-mode")).toBe("dark");
  });

  it("keeps a stamped pick when the stamp is the configured default", () => {
    const attributes = runSnippet({
      values: {
        "preview-page-theme-dark": "dracula",
        "preview-page-theme-dark-stamp": "catppuccin-mocha",
      },
      seed: {
        mode: "dark",
        page: { light: null, dark: "catppuccin-mocha" },
        code: { light: null, dark: null },
      },
    });

    expect(attributes.get("data-theme")).toBe("dracula");
  });

  it("retires a pick stamped under another default", () => {
    const attributes = runSnippet({
      values: {
        "preview-page-theme-dark": "dracula",
        "preview-page-theme-dark-stamp": "dim",
      },
      seed: {
        mode: "dark",
        page: { light: null, dark: "catppuccin-mocha" },
        code: { light: null, dark: null },
      },
    });

    expect(attributes.get("data-theme")).toBe("catppuccin-mocha");
  });

  it("treats a placeholder seed as no seed", () => {
    // The dev server leaves the token in place; a string must not remove the stamp.
    const attributes = runSnippet({
      values: {
        "preview-page-theme-dark": "dracula",
        "preview-page-theme-dark-stamp": "catppuccin-mocha",
        "preview-color-mode": "dark",
      },
      seed: "__MDV_APPEARANCE__",
    });

    expect(attributes.get("data-theme")).toBe("dracula");
  });

  it("keeps a stamped pick painting when the page carries no seed", () => {
    const attributes = runSnippet({
      values: {
        "preview-page-theme-dark": "dracula",
        "preview-page-theme-dark-stamp": "catppuccin-mocha",
        "preview-color-mode": "dark",
      },
    });

    expect(attributes.get("data-theme")).toBe("dracula");
  });

  it("lets a stored mode beat the configured mode", () => {
    const attributes = runSnippet({
      values: { "preview-color-mode": "light" },
      seed: {
        mode: "dark",
        page: { light: "garden", dark: "dracula" },
        code: { light: null, dark: null },
      },
    });

    expect(attributes.get("data-color-mode")).toBe("light");
    expect(attributes.get("data-theme")).toBe("garden");
  });

  it("falls back to the system preference for a configured system mode", () => {
    expect(
      runSnippet({
        prefersDark: true,
        seed: {
          mode: "system",
          page: { light: "garden", dark: "dracula" },
          code: { light: null, dark: null },
        },
      }).get("data-theme"),
    ).toBe("dracula");
  });
});
