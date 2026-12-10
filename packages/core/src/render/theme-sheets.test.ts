// @effect-diagnostics asyncFunction:off
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createHighlighterCore } from "shiki/core";
import { createOnigurumaEngine } from "shiki/engine/oniguruma";
import { bundledThemes, bundledThemesInfo } from "shiki/themes";

import { contrastRatio } from "../../../../packages/app/src/contrast.ts";
import { COLOR_MODE_ATTRIBUTE } from "../../../../packages/app/src/client/axes.ts";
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

const SHEET_DIR = new URL(
  "../../../../packages/app/src/client/public/theme-sheets/",
  import.meta.url,
);
const FIXTURES = new URL("../../../../fixtures/", import.meta.url);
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
  scope === target || scope.startsWith(`${target}.`);

const parseSheet = (file: string): Record<string, string> => {
  const css = readFileSync(new URL(file, SHEET_DIR), "utf8");
  const body = css.slice(css.indexOf("{") + 1, css.lastIndexOf("}"));
  return Object.fromEntries(
    [...body.matchAll(/(--[a-z-]+):\s*([^;]+);/gu)].map((match) => [match[1], match[2]?.trim()]),
  );
};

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

for (const lang of new Set(Object.values(ROLE_EXEMPLARS).map((exemplar) => exemplar.lang))) {
  const grammar = await import(`shiki/langs/${lang}.mjs`);
  await highlighter.loadLanguage(grammar.default);
}

/** The same rule as the generator, written again from the source theme. */
const derive = async (id: string): Promise<Sheet> => {
  const theme = (await bundledThemes[id as keyof typeof bundledThemes]()).default;
  await highlighter.loadTheme(theme);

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
    const index = exemplar.code.indexOf(exemplar.token);
    const token = result.tokens
      .flat()
      .find(
        (candidate) =>
          index >= candidate.offset && index < candidate.offset + candidate.content.length,
      );
    if (token === undefined) {
      throw new Error(`${id} ${role}: no token at ${exemplar.token}`);
    }

    const scopes = (token.explanation ?? []).flatMap((entry) =>
      entry.scopes.map((scope) => scope.scopeName),
    );
    const paintsRole = ROLE_SCOPES[role].some((target) =>
      scopes.some((scope) => matchesScope(scope, target)),
    );
    if (!paintsRole) {
      throw new Error(`${id} ${role}: exemplar is not painted by ${ROLE_SCOPES[role].join(", ")}`);
    }

    values[role] = token.color ?? foreground;
  }

  const mode = theme.type;
  if (mode !== "light" && mode !== "dark") {
    throw new Error(`${id}: theme has no mode`);
  }
  return roleValuesFrom({ id, type: mode }, values, background, foreground);
};

const passesContrast = (sheet: Sheet): boolean =>
  [sheet.foreground, ...ROLES.map((role) => sheet.values[role])].every((value) => {
    const ratio = contrastRatio(value, sheet.background);
    return ratio !== null && ratio >= LIMIT;
  });

const derived = new Map<string, Sheet>();
const derivable = new Set<string>();

for (const info of bundledThemesInfo) {
  const sheet = await derive(info.id);
  derived.set(info.id, sheet);
  if (passesContrast(sheet)) derivable.add(info.id);
}

const sheetFiles = readdirSync(SHEET_DIR)
  .filter((file) => file.endsWith(".css"))
  .toSorted((a, b) => a.localeCompare(b));

describe("theme sheets", () => {
  it("derives every value from the source theme", () => {
    for (const file of sheetFiles) {
      const id = file.slice(0, -".css".length);
      const expected = derived.get(id);
      expect(expected, id).toBeDefined();
      if (expected === undefined) continue;

      const mismatches = declarationMismatches(sheetDeclarations(expected), parseSheet(file));
      expect(mismatches, `${id}: ${mismatches.join(", ")}`).toEqual([]);
    }
  });

  it("defines every role in every sheet, and nothing else", () => {
    const expected = [
      ...ROLES.map((role) => `${ROLE_VARIABLE_PREFIX}${role}`),
      BACKGROUND_VARIABLE,
      FOREGROUND_VARIABLE,
    ].toSorted((a, b) => a.localeCompare(b));

    for (const file of sheetFiles) {
      expect(
        Object.keys(parseSheet(file)).toSorted((a, b) => a.localeCompare(b)),
        file,
      ).toEqual(expected);
    }
  });

  it("passes 4.5:1 for every role against its own background", () => {
    for (const file of sheetFiles) {
      const declarations = parseSheet(file);
      const background = declarations[BACKGROUND_VARIABLE] ?? "";
      for (const [name, value] of Object.entries(declarations)) {
        if (name === BACKGROUND_VARIABLE) continue;
        const ratio = contrastRatio(value ?? "", background);
        expect(ratio, `${file} ${name}`).not.toBeNull();
        expect(ratio ?? 0, `${file} ${name}`).toBeGreaterThanOrEqual(LIMIT);
      }
    }
  });

  it("ships exactly the offerable set", () => {
    const shipped = new Set(sheetFiles.map((file) => file.slice(0, -".css".length)));

    expect([...shipped].toSorted((a, b) => a.localeCompare(b))).toEqual(
      [...derivable].toSorted((a, b) => a.localeCompare(b)),
    );
  });

  it("keys the sheet block on the colour-mode attribute", () => {
    const sheet = roleValuesFrom(
      { id: "sample", type: "light" },
      Object.fromEntries(ROLES.map((role) => [role, "#000000"])) as Record<Role, string>,
      "#ffffff",
      "#000000",
    );

    const css = sheetCss(sheet);

    expect(css.startsWith('[data-color-mode="light"] {')).toBe(true);
    expect(css).not.toContain("[data-theme=");
  });

  it("keys the sheet on the attribute the app writes", () => {
    const sheet = roleValuesFrom(
      { id: "sample", type: "light" },
      Object.fromEntries(ROLES.map((role) => [role, "#000000"])) as Record<Role, string>,
      "#ffffff",
      "#000000",
    );

    expect(sheetCss(sheet).startsWith(`[${COLOR_MODE_ATTRIBUTE}="light"]`)).toBe(true);
  });

  it("scopes every sheet to exactly one mode", () => {
    for (const file of sheetFiles) {
      const id = file.slice(0, -".css".length);
      const css = readFileSync(new URL(file, SHEET_DIR), "utf8");
      const selectors = [...css.matchAll(/\[data-color-mode="([a-z]+)"\]/gu)].map(
        (match) => match[1],
      );

      expect(selectors, file).toEqual([derived.get(id)?.mode]);
      expect(css.slice(0, css.indexOf("{"))).toBe(`[data-color-mode="${selectors[0]}"] `);
      expect(css.slice(css.lastIndexOf("}") + 1).trim()).toBe("");
    }
  });

  it("closes the role set over the grammar corpus", async () => {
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
    await highlighter.loadTheme(ROLE_THEME as never);
    const markup: string[] = [];
    const perFence: Record<string, number> = {};
    for (const fixture of CORPUS) {
      const source = readFileSync(new URL(fixture, FIXTURES), "utf8");
      const name = fixture.split("/").at(-1) ?? fixture;
      let index = 0;
      for (const match of source.matchAll(/```([a-z0-9-]*)\n([\s\S]*?)```/gu)) {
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
        const grammar = await import(`shiki/langs/${lang}.mjs`);
        await highlighter.loadLanguage(grammar.default);
        const html = highlighter.codeToHtml(code, { lang, theme: ROLE_THEME.name });
        markup.push(html);
        perFence[key] = Array.from(html.matchAll(/var\(--mdv-foreground\)/gu)).length;
      }
    }

    const used = new Set(
      markup.flatMap((html) =>
        [...html.matchAll(/var\(--mdv-token-([a-z]+)\)/gu)].map((match) => match[1]),
      ),
    );
    expect([...used].toSorted((a, b) => a.localeCompare(b))).toEqual(
      [...ROLES].toSorted((a, b) => a.localeCompare(b)),
    );

    // The total is the sum of the table; the table is what names a lost fence.
    expect(perFence).toEqual(RECORDED_BY_FENCE);
  });

  it("fails when a committed value drifts", () => {
    const sheet = derived.get("github-light-high-contrast");
    expect(sheet).toBeDefined();
    if (sheet === undefined) return;

    const expected = sheetDeclarations(sheet) as Record<string, string>;
    const drifted = { ...parseSheet("github-light-high-contrast.css") };
    drifted["--mdv-token-keyword"] = "#000000";

    expect(declarationMismatches(expected, drifted)).toEqual(["--mdv-token-keyword"]);
  });
});
