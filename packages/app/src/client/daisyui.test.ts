// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Order, pipe, Record as Rec, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { pageProvenanceOf } from "@mdv/core/theme";

import { PlatformTestLayer } from "../test-platform.ts";
import { PAGE_THEMES } from "./page-theme.ts";

const PLUGIN_BLOCK = /@plugin\s+"daisyui"\s*\{([\s\S]*?)\}/u;
const THEME_BLOCK = /@plugin\s+"daisyui\/theme"\s*\{([\s\S]*?)\}/gu;
const OPTION_STATEMENT = /([a-z-]+)\s*:\s*([\s\S]*?);/gu;
const DECLARATION = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gu;

const CATPPUCCIN_THEMES = [
  "catppuccin-latte",
  "catppuccin-frappe",
  "catppuccin-macchiato",
  "catppuccin-mocha",
] as const;

/** "Declared block" versus "bundled preset" is the registry's provenance. */
const DECLARED_THEMES = Arr.map(
  Arr.filter(PAGE_THEMES, (theme) => pageProvenanceOf(theme.name) === "declared"),
  (theme) => theme.name,
);
const BUNDLED_PRESETS = Arr.map(
  Arr.filter(PAGE_THEMES, (theme) => pageProvenanceOf(theme.name) === "preset"),
  (theme) => theme.name,
);

/** One source beside this test, as the entry ships it. */
const clientSourceOf = Effect.fnUntraced(function* (
  name: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${import.meta.dirname}/${name}`).pipe(Effect.orDie);
});

/** The published surface of each flavor, written beside its published hex. */
const PUBLISHED_SURFACES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "catppuccin-latte": {
    "--color-base-100": "oklch(95.8% 0.006 264.5)", // base #eff1f5
    "--color-base-200": "oklch(93.3% 0.009 264.5)", // mantle #e6e9ef
    "--color-base-300": "oklch(85.7% 0.014 268.5)", // surface0 #ccd0da
    "--color-primary": "oklch(55.5% 0.25 297)", // mauve #8839ef
    "--color-secondary": "oklch(55.9% 0.226 262.1)", // blue #1e66f5
    "--color-accent": "oklch(60.2% 0.098 201.1)", // teal #179299
    "--color-neutral": "oklch(75.8% 0.02 273.2)", // surface2 #acb0be
  },
  "catppuccin-frappe": {
    "--color-base-100": "oklch(32.9% 0.032 274.8)", // base #303446
    "--color-base-200": "oklch(29.7% 0.029 276.2)", // mantle #292c3c
    "--color-base-300": "oklch(39.5% 0.034 275.9)", // surface0 #414559
    "--color-primary": "oklch(76.5% 0.111 311.7)", // mauve #ca9ee6
    "--color-secondary": "oklch(74.2% 0.104 265.7)", // blue #8caaee
    "--color-accent": "oklch(78.3% 0.073 184.6)", // teal #81c8be
    "--color-neutral": "oklch(52.1% 0.039 274)", // surface2 #626880
  },
  "catppuccin-macchiato": {
    "--color-base-100": "oklch(27.9% 0.035 276.9)", // base #24273a
    "--color-base-200": "oklch(24.9% 0.03 278.4)", // mantle #1e2030
    "--color-base-300": "oklch(35.4% 0.037 276)", // surface0 #363a4f
    "--color-primary": "oklch(77.2% 0.126 303.9)", // mauve #c6a0f6
    "--color-secondary": "oklch(75% 0.11 263.8)", // blue #8aadf4
    "--color-accent": "oklch(82.1% 0.076 184.1)", // teal #8bd5ca
    "--color-neutral": "oklch(49.4% 0.039 275.7)", // surface2 #5b6078
  },
  "catppuccin-mocha": {
    "--color-base-100": "oklch(24.3% 0.03 283.9)", // base #1e1e2e
    "--color-base-200": "oklch(21.6% 0.025 284.1)", // mantle #181825
    "--color-base-300": "oklch(32.4% 0.032 282)", // surface0 #313244
    "--color-primary": "oklch(78.7% 0.119 304.8)", // mauve #cba6f7
    "--color-secondary": "oklch(76.6% 0.111 259.9)", // blue #89b4fa
    "--color-accent": "oklch(85.8% 0.079 182.7)", // teal #94e2d5
    "--color-neutral": "oklch(47.7% 0.034 278.6)", // surface2 #585b70
  },
};

const COLOUR_TOKENS = [
  "--color-base-100",
  "--color-base-200",
  "--color-base-300",
  "--color-base-content",
  "--color-primary",
  "--color-primary-content",
  "--color-secondary",
  "--color-secondary-content",
  "--color-accent",
  "--color-accent-content",
  "--color-neutral",
  "--color-neutral-content",
  "--color-info",
  "--color-info-content",
  "--color-success",
  "--color-success-content",
  "--color-warning",
  "--color-warning-content",
  "--color-error",
  "--color-error-content",
] as const;

const SHAPE_TOKENS = [
  "--radius-selector",
  "--radius-field",
  "--radius-box",
  "--size-selector",
  "--size-field",
  "--border",
  "--depth",
  "--noise",
] as const;

type Theme = {
  readonly options: Record<string, string>;
  readonly declarations: Record<string, string>;
};

const collapseSpace = Str.replace(/\s+/gu, " ");
const stripQuotes = Str.replace(/^"|"$/gu, "");

const optionsOf = (block: string): Record<string, string> =>
  Rec.fromEntries(
    Arr.map([...Str.matchAll(block, OPTION_STATEMENT)], (match) => [
      match[1] ?? "",
      pipe(match[2] ?? "", collapseSpace, Str.trim, stripQuotes),
    ]),
  );

const declarationsOf = (block: string): Record<string, string> =>
  Rec.fromEntries(
    Arr.map([...Str.matchAll(block, DECLARATION)], (match) => [match[1] ?? "", match[2] ?? ""]),
  );

const themes = (css: string): readonly Theme[] =>
  Arr.map([...Str.matchAll(css, THEME_BLOCK)], (match) => {
    const block = match[1] ?? "";
    return { options: optionsOf(block), declarations: declarationsOf(block) };
  });

const themeNamed = (css: string, name: string): Theme => {
  const found = Option.getOrUndefined(
    Arr.findFirst(themes(css), (theme) => theme.options["name"] === name),
  );
  if (found === undefined) throw new Error(`no theme block named ${name}`);
  return found;
};

const coloursOutside = (css: string): string =>
  pipe(css, Str.replace(THEME_BLOCK, ""), Str.replace(/\/\*[\s\S]*?\*\//gu, ""), Str.trim);

const COLOUR_VALUE = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch?\(|\boklab\(/iu;

describe("daisyui.css", () => {
  it.effect("loads the framework before configuring the plugin", () =>
    Effect.gen(function* () {
      const entryCss = yield* clientSourceOf("daisyui.css");
      const framework = Option.getOrElse(Str.indexOf(entryCss, '@import "tailwindcss"'), () => -1);
      const plugin = Option.getOrElse(Str.indexOf(entryCss, '@plugin "daisyui"'), () => -1);

      expect(framework).toBeGreaterThanOrEqual(0);
      expect(plugin).toBeGreaterThan(framework);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("offers the four bundled presets and leaves every declared block to its own", () =>
    Effect.gen(function* () {
      const entryCss = yield* clientSourceOf("daisyui.css");
      const block = PLUGIN_BLOCK.exec(entryCss)?.[1] ?? "";
      const list = optionsOf(block)["themes"] ?? "";
      const names = pipe(
        Str.split(list, ","),
        Arr.map((part) => Str.trim(part)),
        Arr.filter((part) => part.length > 0),
      );

      expect(names).toEqual([...BUNDLED_PRESETS]);
      for (const declared of DECLARED_THEMES) expect(names).not.toContain(declared);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("declares six page blocks with every token and a declared scheme", () =>
    Effect.gen(function* () {
      const entryCss = yield* clientSourceOf("daisyui.css");
      const declared = Arr.map(themes(entryCss), (theme) => theme.options["name"]);

      expect(Arr.sort(declared, Order.String)).toEqual(Arr.sort(DECLARED_THEMES, Order.String));
      expect(declared.length).toBe(6);

      for (const name of DECLARED_THEMES) {
        const theme = themeNamed(entryCss, name);
        for (const token of [...COLOUR_TOKENS, ...SHAPE_TOKENS]) {
          expect(theme.declarations[token], `${name} ${token}`).toBeDefined();
        }
        expect(["light", "dark"], `${name} color-scheme`).toContain(theme.options["color-scheme"]);
        const light = name === "mdv-light" || name === "catppuccin-latte";
        expect(theme.options["color-scheme"], `${name} color-scheme`).toBe(
          light ? "light" : "dark",
        );
      }

      expect(themeNamed(entryCss, "mdv-light").options["default"]).toBe("true");
      expect(themeNamed(entryCss, "mdv-dark").options["prefersdark"]).toBe("true");
      for (const name of CATPPUCCIN_THEMES) {
        expect(themeNamed(entryCss, name).options["default"]).toBeUndefined();
        expect(themeNamed(entryCss, name).options["prefersdark"]).toBeUndefined();
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps each Catppuccin block's published surface tokens", () =>
    Effect.gen(function* () {
      const entryCss = yield* clientSourceOf("daisyui.css");

      for (const [name, surfaces] of Rec.toEntries(PUBLISHED_SURFACES)) {
        const theme = themeNamed(entryCss, name);

        for (const [token, value] of Rec.toEntries(surfaces)) {
          expect(theme.declarations[token], `${name} ${token}`).toBe(value);
        }
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps every colour inside a theme block and in oklch", () =>
    Effect.gen(function* () {
      const entryCss = yield* clientSourceOf("daisyui.css");
      const outside = coloursOutside(entryCss);

      expect(outside).not.toMatch(COLOUR_VALUE);
      // Outside the theme blocks only the framework import and the plugin remain.
      expect(pipe(outside, Str.replace(PLUGIN_BLOCK, ""), Str.trim)).toBe('@import "tailwindcss";');

      for (const theme of themes(entryCss)) {
        for (const token of COLOUR_TOKENS) {
          expect(theme.declarations[token], `${theme.options["name"]} ${token}`).toMatch(
            /^oklch\(/u,
          );
        }
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("excludes the pinned modules", () =>
    Effect.gen(function* () {
      const entryCss = yield* clientSourceOf("daisyui.css");
      const block = PLUGIN_BLOCK.exec(entryCss)?.[1] ?? "";
      const excluded = Arr.sort(
        pipe(
          Str.split(optionsOf(block)["exclude"] ?? "", ","),
          Arr.map((part) => Str.trim(part)),
        ),
        Order.String,
      );

      expect(excluded).toEqual(
        Arr.sort(
          ["checkbox", "radio", "rootscrollgutter", "rootscrolllock", "scrollbar"],
          Order.String,
        ),
      );
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});

describe("the page entry", () => {
  it.effect("imports the app stylesheet after the framework entry and after KaTeX", () =>
    Effect.gen(function* () {
      const entrySource = yield* clientSourceOf("main.ts");
      const entry = Option.getOrElse(Str.indexOf(entrySource, '"./daisyui.css"'), () => -1);
      const katex = Option.getOrElse(
        Str.indexOf(entrySource, '"katex/dist/katex.min.css"'),
        () => -1,
      );
      const app = Option.getOrElse(Str.indexOf(entrySource, '"./styles.css"'), () => -1);

      expect(entry).toBeGreaterThanOrEqual(0);
      expect(app).toBeGreaterThan(entry);
      expect(app).toBeGreaterThan(katex);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
