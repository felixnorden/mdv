// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Order, Record as Rec, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { createHighlighterCore } from "shiki/core";
import { createOnigurumaEngine } from "shiki/engine/oniguruma";
import { bundledThemes, bundledThemesInfo } from "shiki/themes";
import { describe, expect } from "vitest";

import { contrastRatio } from "../../../../packages/app/src/contrast.ts";
import { COLOR_MODE_ATTRIBUTE } from "../../../../packages/app/src/client/axes.ts";
import { PlatformTestLayer } from "../test-platform.ts";
import { ROLE_EXEMPLARS, ROLES, ROLE_SCOPES, ROLE_THEME, type Role } from "./highlight.ts";
import {
  BACKGROUND_VARIABLE,
  declarationMismatches,
  FOREGROUND_VARIABLE,
  roleValuesFrom,
  ROLE_VARIABLE_PREFIX,
  sheetCss,
  sheetDeclarations,
  type Sheet,
} from "./theme-sheets.ts";

/** The committed theme sheets, four directories above this file. */
const SHEET_DIR = `${import.meta.dirname}/../../../../packages/app/src/client/public/theme-sheets/`;
/** The committed fixtures, four directories above this file. */
const FIXTURES = `${import.meta.dirname}/../../../../fixtures/`;
const LIMIT = 4.5;
const CORPUS = ["render-fidelity/grammar-corpus.md", "kitchen-sink.md"] as const;
/**
 * Every corpus fence and the foreground fallbacks it paints: one pre foreground
 * per highlighted fence, plus every unpainted token. A fence the alias table
 * does not cover records 0, so a silent skip names itself. The 50 highlighted
 * fences and their 104 unpainted tokens sum to 154; a failure reports the fence
 * that moved, not only the total.
 */
const RECORDED_BY_FENCE: Readonly<Record<string, number>> = {
  "grammar-corpus.md#0:typescript": 1,
  "grammar-corpus.md#1:tsx": 2,
  "grammar-corpus.md#2:javascript": 5,
  "grammar-corpus.md#3:jsx": 2,
  "grammar-corpus.md#4:json": 1,
  "grammar-corpus.md#5:bash": 1,
  "grammar-corpus.md#6:markdown": 5,
  "grammar-corpus.md#7:lua": 1,
  "grammar-corpus.md#8:yaml": 1,
  "grammar-corpus.md#9:html": 2,
  "grammar-corpus.md#10:css": 2,
  "grammar-corpus.md#11:python": 2,
  "grammar-corpus.md#12:rust": 1,
  "grammar-corpus.md#13:go": 1,
  "grammar-corpus.md#14:sql": 5,
  "grammar-corpus.md#15:diff": 3,
  "grammar-corpus.md#16:dockerfile": 3,
  "grammar-corpus.md#17:viml": 4,
  "grammar-corpus.md#18:toml": 2,
  "grammar-corpus.md#19:http": 3,
  "grammar-corpus.md#20:make": 2,
  "grammar-corpus.md#21:cmake": 4,
  "grammar-corpus.md#22:just": 2,
  "grammar-corpus.md#23:hcl": 1,
  "grammar-corpus.md#24:terraform": 1,
  "grammar-corpus.md#25:nix": 1,
  "grammar-corpus.md#26:ssh-config": 3,
  "grammar-corpus.md#27:dotenv": 2,
  "grammar-corpus.md#28:regexp": 5,
  "grammar-corpus.md#29:systemd": 5,
  "grammar-corpus.md#30:solidity": 5,
  "grammar-corpus.md#31:vyper": 3,
  "grammar-corpus.md#32:cairo": 7,
  "grammar-corpus.md#33:cadence": 3,
  "grammar-corpus.md#34:move": 7,
  "grammar-corpus.md#35:clarity": 1,
  "grammar-corpus.md#36:wasm": 7,
  "grammar-corpus.md#37:wit": 2,
  "grammar-corpus.md#38:hlsl": 7,
  "grammar-corpus.md#39:glsl": 6,
  "grammar-corpus.md#40:julia": 2,
  "grammar-corpus.md#41:r": 6,
  "grammar-corpus.md#42:matlab": 6,
  "grammar-corpus.md#43:stata": 3,
  "grammar-corpus.md#44:sas": 4,
  "grammar-corpus.md#45:fortran-fixed-form": 3,
  "grammar-corpus.md#46:fortran-free-form": 4,
  "kitchen-sink.md#0:typescript": 3,
  "kitchen-sink.md#1:bash": 1,
  "kitchen-sink.md#2:json": 1,
  // The corpus's own unknown-language fence: the renderer paints it as plain
  // text, and the alias table deliberately does not cover it.
  "kitchen-sink.md#3:notalang": 0,
};

const matchesScope = (scope: string, target: string): boolean =>
  scope === target || Str.startsWith(scope, `${target}.`);

/** One committed sheet, as the CSS text it ships. */
const sheetCssOf = Effect.fnUntraced(function* (
  file: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${SHEET_DIR}${file}`).pipe(Effect.orDie);
});

/** One committed fixture, as the text it ships. */
const fixtureTextOf = Effect.fnUntraced(function* (
  file: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${FIXTURES}${file}`).pipe(Effect.orDie);
});

const parseSheetOf = Effect.fnUntraced(function* (
  file: string,
): Effect.fn.Return<Record<string, string>, never, FileSystem.FileSystem> {
  const css = yield* sheetCssOf(file);
  const openBrace = Str.indexOf("{");
  const closeBrace = Str.lastIndexOf("}");
  const body = Str.slice(
    css,
    Option.getOrElse(openBrace(css), () => -1) + 1,
    Option.getOrElse(closeBrace(css), () => -1),
  );
  return Rec.fromEntries(
    Arr.map([...Str.matchAll(body, /(--[a-z-]+):\s*([^;]+);/gu)], (match) => [
      match[1],
      Str.trim(match[2]),
    ]),
  );
});

type Token = {
  readonly content: string;
  readonly offset: number;
  readonly color?: string;
  readonly explanation?: readonly {
    readonly scopes: readonly { readonly scopeName: string }[];
  }[];
};

const highlighter = await createHighlighterCore({
  themes: [],
  langs: [],
  engine: await createOnigurumaEngine(import("shiki/wasm")),
});

for (const lang of new Set(Arr.map(Rec.values(ROLE_EXEMPLARS), (exemplar) => exemplar.lang))) {
  const grammar = await import(`shiki/langs/${lang}.mjs`);
  await highlighter.loadLanguage(grammar.default);
}

/** The same rule as the generator, written again from the source theme. */
const deriveSheet = Effect.fnUntraced(function* (id: string) {
  const theme = (yield* Effect.promise(() => bundledThemes[id as keyof typeof bundledThemes]()))
    .default;
  yield* Effect.promise(() => highlighter.loadTheme(theme));

  const background = theme.colors?.["editor.background"] ?? "#ffffff";
  const foreground = theme.colors?.["editor.foreground"] ?? "#000000";
  const values = {} as Record<Role, string>;

  for (const role of ROLES) {
    const exemplar = ROLE_EXEMPLARS[role];
    const result = highlighter.codeToTokens(exemplar.code, {
      lang: exemplar.lang,
      theme: id,
      includeExplanation: true,
    }) as { tokens: Token[][] };
    const index = Option.getOrElse(Str.indexOf(exemplar.code, exemplar.token), () => -1);
    const token = Option.getOrUndefined(
      Arr.findFirst(
        result.tokens.flat(),
        (candidate) =>
          index >= candidate.offset && index < candidate.offset + candidate.content.length,
      ),
    );
    if (token === undefined) {
      throw new Error(`${id} ${role}: no token at ${exemplar.token}`);
    }

    const scopes = Arr.flatMap(token.explanation ?? [], (entry) =>
      Arr.map(entry.scopes, (scope) => scope.scopeName),
    );
    const paintsRole = Arr.some(ROLE_SCOPES[role], (target) =>
      Arr.some(scopes, (scope) => matchesScope(scope, target)),
    );
    if (!paintsRole) {
      throw new Error(
        `${id} ${role}: exemplar is not painted by ${Arr.join(ROLE_SCOPES[role], ", ")}`,
      );
    }

    values[role] = token.color ?? foreground;
  }

  const mode = theme.type;
  if (mode !== "light" && mode !== "dark") {
    throw new Error(`${id}: theme has no mode`);
  }
  return roleValuesFrom({ id, type: mode }, values, background, foreground);
});

const passesContrast = (sheet: Sheet): boolean =>
  Arr.every([sheet.foreground, ...Arr.map(ROLES, (role) => sheet.values[role])], (value) => {
    const ratio = contrastRatio(value, sheet.background);
    return ratio !== null && ratio >= LIMIT;
  });

const derived = new Map<string, Sheet>();
const derivable = new Set<string>();

for (const info of bundledThemesInfo) {
  const sheet = await Effect.runPromise(deriveSheet(info.id));
  derived.set(info.id, sheet);
  if (passesContrast(sheet)) derivable.add(info.id);
}

/** The sheet files the build commits, in name order. */
const sheetFilesOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly string[],
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const entries = yield* fileSystem.readDirectory(SHEET_DIR).pipe(Effect.orDie);
  return Arr.sort(
    Arr.filter(entries, (file) => Str.endsWith(file, ".css")),
    Order.String,
  );
});

describe("theme sheets", () => {
  it.effect("derives every value from the source theme", () =>
    Effect.gen(function* () {
      for (const file of yield* sheetFilesOf()) {
        const id = Str.slice(file, 0, -".css".length);
        const expected = derived.get(id);
        expect(expected, id).toBeDefined();
        if (expected === undefined) continue;

        const parsed = yield* parseSheetOf(file);
        const mismatches = declarationMismatches(sheetDeclarations(expected), parsed);
        expect(mismatches, `${id}: ${Arr.join(mismatches, ", ")}`).toEqual([]);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("defines every role in every sheet, and nothing else", () =>
    Effect.gen(function* () {
      const expected = Arr.sort(
        [
          ...Arr.map(ROLES, (role) => `${ROLE_VARIABLE_PREFIX}${role}`),
          BACKGROUND_VARIABLE,
          FOREGROUND_VARIABLE,
        ],
        Order.String,
      );

      for (const file of yield* sheetFilesOf()) {
        const parsed = yield* parseSheetOf(file);
        expect(Arr.sort(Rec.keys(parsed), Order.String), file).toEqual(expected);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("passes 4.5:1 for every role against its own background", () =>
    Effect.gen(function* () {
      for (const file of yield* sheetFilesOf()) {
        const declarations = yield* parseSheetOf(file);
        const background = declarations[BACKGROUND_VARIABLE] ?? "";
        for (const [name, value] of Rec.toEntries(declarations)) {
          if (name === BACKGROUND_VARIABLE) continue;
          const ratio = contrastRatio(value ?? "", background);
          expect(ratio, `${file} ${name}`).not.toBeNull();
          expect(ratio ?? 0, `${file} ${name}`).toBeGreaterThanOrEqual(LIMIT);
        }
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("ships exactly the offerable set", () =>
    Effect.gen(function* () {
      const files = yield* sheetFilesOf();
      const shipped = new Set(Arr.map(files, (file) => Str.slice(file, 0, -".css".length)));

      expect(Arr.sort([...shipped], Order.String)).toEqual(Arr.sort([...derivable], Order.String));
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("keys the sheet block on the colour-mode attribute", () => {
    const sheet = roleValuesFrom(
      { id: "sample", type: "light" },
      Rec.fromEntries(Arr.map(ROLES, (role) => [role, "#000000"])) as Record<Role, string>,
      "#ffffff",
      "#000000",
    );

    const css = sheetCss(sheet);

    expect(Str.startsWith(css, '[data-color-mode="light"] {')).toBe(true);
    expect(css).not.toContain("[data-theme=");
  });

  it("keys the sheet on the attribute the app writes", () => {
    const sheet = roleValuesFrom(
      { id: "sample", type: "light" },
      Rec.fromEntries(Arr.map(ROLES, (role) => [role, "#000000"])) as Record<Role, string>,
      "#ffffff",
      "#000000",
    );

    expect(Str.startsWith(sheetCss(sheet), `[${COLOR_MODE_ATTRIBUTE}="light"]`)).toBe(true);
  });

  it.effect("scopes every sheet to exactly one mode", () =>
    Effect.gen(function* () {
      for (const file of yield* sheetFilesOf()) {
        const id = Str.slice(file, 0, -".css".length);
        const css = yield* sheetCssOf(file);
        const selectors = Arr.map(
          [...Str.matchAll(css, /\[data-color-mode="([a-z]+)"\]/gu)],
          (match) => match[1],
        );
        const openBrace = Option.getOrElse(Str.indexOf(css, "{"), () => -1);
        const closeBrace = Option.getOrElse(Str.lastIndexOf(css, "}"), () => -1);

        expect(selectors, file).toEqual([derived.get(id)?.mode]);
        expect(Str.slice(css, 0, openBrace)).toBe(`[data-color-mode="${selectors[0]}"] `);
        expect(Str.trim(Str.slice(css, closeBrace + 1))).toBe("");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("closes the role set over the grammar corpus", () =>
    Effect.gen(function* () {
      const aliases: Record<string, string> = {
        ts: "typescript",
        tsx: "tsx",
        js: "javascript",
        jsx: "jsx",
        sh: "bash",
        yml: "yaml",
      };
      const known = new Set([
        "typescript",
        "tsx",
        "javascript",
        "jsx",
        "json",
        "bash",
        "markdown",
        "lua",
        "yaml",
        "html",
        "css",
        "python",
        "rust",
        "go",
        "sql",
        "diff",
        "dockerfile",
        "viml",
        "toml",
        "http",
        "make",
        "cmake",
        "just",
        "hcl",
        "terraform",
        "nix",
        "ssh-config",
        "dotenv",
        "regexp",
        "systemd",
        "solidity",
        "vyper",
        "cairo",
        "cadence",
        "move",
        "clarity",
        "wasm",
        "wit",
        "hlsl",
        "glsl",
        "julia",
        "r",
        "matlab",
        "stata",
        "sas",
        "fortran-fixed-form",
        "fortran-free-form",
      ]);
      yield* Effect.promise(() => highlighter.loadTheme(ROLE_THEME as never));
      const markup: string[] = [];
      const perFence: Record<string, number> = {};
      for (const fixture of CORPUS) {
        const source = yield* fixtureTextOf(fixture);
        const name = Str.split(fixture, "/").at(-1) ?? fixture;
        let index = 0;
        for (const match of Str.matchAll(source, /```([a-z0-9-]*)\n([\s\S]*?)```/gu)) {
          const fence = match[1] ?? "";
          const code = match[2] ?? "";
          const lang = aliases[fence] ?? fence;
          // The index counts every fence, so a skip leaves the next key in place.
          const key = `${name}#${index}:${lang}`;
          index += 1;
          if (!known.has(lang)) {
            perFence[key] = 0;
            continue;
          }
          const grammar = yield* Effect.promise(() => import(`shiki/langs/${lang}.mjs`));
          yield* Effect.promise(() => highlighter.loadLanguage(grammar.default));
          const html = highlighter.codeToHtml(code, { lang, theme: ROLE_THEME.name });
          markup.push(html);
          perFence[key] = Array.from(Str.matchAll(html, /var\(--mdv-foreground\)/gu)).length;
        }
      }

      const used = new Set(
        Arr.flatMap(markup, (html) =>
          Arr.map([...Str.matchAll(html, /var\(--mdv-token-([a-z]+)\)/gu)], (match) => match[1]),
        ),
      );
      expect(Arr.sort([...used], Order.String)).toEqual(Arr.sort([...ROLES], Order.String));

      // The total is the sum of the table; the table is what names a lost fence.
      expect(perFence).toEqual(RECORDED_BY_FENCE);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("fails when a committed value drifts", () =>
    Effect.gen(function* () {
      const sheet = derived.get("github-light-high-contrast");
      expect(sheet).toBeDefined();
      if (sheet === undefined) return;

      const expected = sheetDeclarations(sheet) as Record<string, string>;
      const committed = yield* parseSheetOf("github-light-high-contrast.css");
      const drifted = { ...committed };
      drifted["--mdv-token-keyword"] = "#000000";

      expect(declarationMismatches(expected, drifted)).toEqual(["--mdv-token-keyword"]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
