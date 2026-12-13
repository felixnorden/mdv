// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Order, Record as Rec, String as Str, pipe } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import {
  admitsTheme,
  pageProvenanceOf,
  shippedTheme,
  type ThemeEntry,
  themeNames,
  THEMES,
} from "@mdv/core/theme";

import {
  DEFAULT_DARK_PAGE_THEME,
  DEFAULT_LIGHT_PAGE_THEME,
  PAGE_THEMES,
} from "./client/page-theme.ts";
import { THEME_OPTIONS } from "./client/theme-options.ts";
import { PlatformTestLayer } from "./test-platform.ts";

/** The committed daisyUI entry sheet, which declares the page themes. */
const entryCssOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem
    .readFileString(`${import.meta.dirname}/client/daisyui.css`)
    .pipe(Effect.orDie);
});

/** The committed code sheets, named the way an option names its id. */
const shippedSheetsOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly string[],
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const entries = yield* fileSystem
    .readDirectory(`${import.meta.dirname}/client/public/theme-sheets`)
    .pipe(Effect.orDie);
  return Arr.sort(
    Arr.map(
      Arr.filter(entries, (file) => Str.endsWith(file, ".css")),
      (file) => Str.slice(file, 0, -".css".length),
    ),
    Order.String,
  );
});

const byName = Order.mapInput(Order.String, (entry: ThemeEntry) => entry.name);

const THEME_BLOCK = /@plugin\s+"daisyui\/theme"\s*\{([\s\S]*?)\}/gu;
const PLUGIN_BLOCK = /@plugin\s+"daisyui"\s*\{([\s\S]*?)\}/u;
const OPTION_STATEMENT = /([a-z-]+)\s*:\s*([\s\S]*?);/gu;

const optionsOf = (block: string): Record<string, string> =>
  Rec.fromEntries(
    Arr.map([...Str.matchAll(block, OPTION_STATEMENT)], (match): readonly [string, string] => [
      match[1] ?? "",
      pipe(match[2] ?? "", Str.replace(/\s+/gu, " "), Str.trim, Str.replace(/^"|"$/gu, "")),
    ]),
  );

type Block = { readonly name: string; readonly scheme: string };

const blocksOf = (entryCss: string): readonly Block[] =>
  Arr.map([...Str.matchAll(entryCss, THEME_BLOCK)], (match) => {
    const options = optionsOf(match[1] ?? "");
    return { name: options["name"] ?? "", scheme: options["color-scheme"] ?? "" };
  });

const pluginPresetsOf = (entryCss: string): readonly string[] => {
  const block = PLUGIN_BLOCK.exec(entryCss)?.[1] ?? "";
  return pipe(
    optionsOf(block)["themes"] ?? "",
    Str.split(","),
    Arr.map(Str.trim),
    Arr.filter((part) => part.length > 0),
  );
};

/** The documented page label rule and its four spelt overrides. */
const LABEL_OVERRIDES: Readonly<Record<string, string>> = {
  "catppuccin-latte": "Catppuccin Latte",
  "catppuccin-frappe": "Catppuccin Frappé",
  "catppuccin-macchiato": "Catppuccin Macchiato",
  "catppuccin-mocha": "Catppuccin Mocha",
};

const labelOf = (name: string): string =>
  LABEL_OVERRIDES[name] ??
  pipe(
    name,
    Str.replace(/^mdv-/u, ""),
    Str.split("-"),
    Arr.filter((word) => word.length > 0),
    Arr.map((word) => Str.capitalize(word)),
    Arr.join(" "),
  );

const pageEntries = Arr.filter(THEMES, (entry) => entry.axes.includes("page"));
const codeEntries = Arr.filter(THEMES, (entry) => entry.axes.includes("code"));

describe("the theme registry", () => {
  it.effect("states every declared page block, with its scheme, label, and provenance", () =>
    Effect.gen(function* () {
      const entryCss = yield* entryCssOf();
      const declared = blocksOf(entryCss);
      const entries = Arr.filter(pageEntries, (entry) => entry.pageProvenance === "declared");

      expect(
        Arr.sort(
          Arr.map(entries, (entry) => entry.name),
          Order.String,
        ),
      ).toEqual(
        Arr.sort(
          Arr.map(declared, (block) => block.name),
          Order.String,
        ),
      );

      for (const block of declared) {
        const entry = Option.getOrUndefined(
          Arr.findFirst(entries, (candidate) => candidate.name === block.name),
        );

        expect(entry, block.name).toBeDefined();
        expect(entry?.axes, block.name).toContain("page");
        expect(entry?.schemes, block.name).toEqual([block.scheme]);
        expect(entry?.label, block.name).toBe(labelOf(block.name));
        expect(pageProvenanceOf(block.name), block.name).toBe("declared");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("states every bundled preset the plugin lists, with preset provenance", () =>
    Effect.gen(function* () {
      const entryCss = yield* entryCssOf();
      const declared = Arr.map(blocksOf(entryCss), (block) => block.name);
      const presets = Arr.map(
        Arr.filter(pageEntries, (entry) => entry.pageProvenance === "preset"),
        (entry) => entry.name,
      );

      expect(presets).toEqual(pluginPresetsOf(entryCss));
      expect(Arr.filter(presets, (name) => declared.includes(name))).toEqual([]);
      expect(Arr.sort([...declared, ...presets], Order.String)).toEqual(
        Arr.sort(
          Arr.map(pageEntries, (entry) => entry.name),
          Order.String,
        ),
      );
      for (const name of presets) expect(pageProvenanceOf(name), name).toBe("preset");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("ships the page catalogue as a projection of the registry", () => {
    expect(PAGE_THEMES).toEqual(
      Arr.map(pageEntries, (entry) => ({
        name: entry.name,
        label: entry.label,
        scheme: entry.schemes[0] === "dark" ? "dark" : "light",
      })),
    );
  });

  it("ships the page default pair, each legal for its scheme", () => {
    expect(shippedTheme("page", "light")).toBe(DEFAULT_LIGHT_PAGE_THEME);
    expect(shippedTheme("page", "dark")).toBe(DEFAULT_DARK_PAGE_THEME);
    expect(DEFAULT_LIGHT_PAGE_THEME).toBe("mdv-light");
    expect(DEFAULT_DARK_PAGE_THEME).toBe("mdv-dark");
    expect(admitsTheme(DEFAULT_LIGHT_PAGE_THEME, "page", "light")).toBe(true);
    expect(admitsTheme(DEFAULT_DARK_PAGE_THEME, "page", "dark")).toBe(true);
  });

  it.effect("states every committed code sheet with the sheet's own mode", () =>
    Effect.gen(function* () {
      const shippedSheets = yield* shippedSheetsOf();

      expect(
        Arr.sort(
          Arr.map(codeEntries, (entry) => entry.name),
          Order.String,
        ),
      ).toEqual(shippedSheets);

      for (const entry of codeEntries) {
        const option = Option.getOrUndefined(
          Arr.findFirst(THEME_OPTIONS, (candidate) => candidate.id === entry.name),
        );

        expect(option, entry.name).toBeDefined();
        expect(entry.axes, entry.name).toContain("code");
        expect(entry.schemes, entry.name).toEqual([option?.type]);
        // A code-only sheet has no page duty; a shared name keeps its page record.
        expect(entry.pageProvenance === null, entry.name).toBe(!entry.axes.includes("page"));
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("names each theme once, with every axis it admits", () => {
    const names = Arr.map(THEMES, (entry) => entry.name);

    expect(new Set(names).size).toBe(names.length);
    for (const name of ["catppuccin-frappe", "catppuccin-macchiato", "catppuccin-mocha"]) {
      const entry = Option.getOrUndefined(
        Arr.findFirst(THEMES, (candidate) => candidate.name === name),
      );
      expect(entry?.axes, name).toEqual(["page", "code"]);
    }
    expect(
      Option.getOrUndefined(Arr.findFirst(THEMES, (entry) => entry.name === "mdv-dark"))?.axes,
    ).toEqual(["page"]);
    expect(
      Option.getOrUndefined(Arr.findFirst(THEMES, (entry) => entry.name === "slack-dark"))?.axes,
    ).toEqual(["code"]);
  });

  it("ships the generated code catalogue as a projection of the registry", () => {
    expect(THEME_OPTIONS).toEqual(
      Arr.map(Arr.sort(codeEntries, byName), (entry) => ({
        id: entry.name,
        label: entry.label,
        type: entry.schemes[0] === "dark" ? "dark" : "light",
      })),
    );
  });

  it("states Latte as page-legal and not code-legal", () => {
    const latte = Option.getOrUndefined(
      Arr.findFirst(THEMES, (entry) => entry.name === "catppuccin-latte"),
    );

    expect(latte).toBeDefined();
    expect(latte?.axes).toEqual(["page"]);
    expect(latte?.schemes).toEqual(["light"]);
    expect(admitsTheme("catppuccin-latte", "page", "light")).toBe(true);
    expect(admitsTheme("catppuccin-latte", "code", "light")).toBe(false);
    expect(themeNames("code", "light")).not.toContain("catppuccin-latte");
  });
});
