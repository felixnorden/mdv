// @effect-diagnostics strictEffectProvide:off
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec } from "effect";
import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import type { Element, Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect } from "vitest";

import {
  CodeHighlighting,
  CodeHighlightingBundledLayer,
  CodeHighlightingLayer,
  FALLBACK_ROLE,
  HighlightError,
  ROLES,
  ROLE_EXEMPLARS,
  ROLE_SCOPES,
  ROLE_THEME,
  type HighlighterPort,
  type HighlightOptions,
} from "./highlight.ts";

/** The first value a JSON wire cannot carry, or null. */
const jsonUnsafe = (value: unknown): string | null => {
  if (value === undefined) return "undefined";
  if (typeof value === "number" && !Number.isFinite(value)) return String(value);
  if (typeof value === "function" || typeof value === "bigint" || typeof value === "symbol") {
    return typeof value;
  }
  if (value === null || typeof value !== "object") return null;
  for (const child of Rec.values(value)) {
    const problem = jsonUnsafe(child);
    if (problem !== null) return problem;
  }
  return null;
};

const preElement = (): Element => ({
  type: "element",
  tagName: "pre",
  properties: {},
  children: [],
});

type Call = { readonly method: string; readonly args: readonly unknown[] };

const stubHighlighter = (overrides: Partial<HighlighterPort> = {}) => {
  const calls: Call[] = [];
  const port: HighlighterPort = {
    codeToHast: (code, options) => {
      calls.push({ method: "codeToHast", args: [code, options] });
      const root: Root = { type: "root", children: [preElement()] };
      return Promise.resolve(root);
    },
    getLoadedLanguages: () => [],
    loadLanguage: (...langs) => {
      calls.push({ method: "loadLanguage", args: langs });
      return Promise.resolve();
    },
    ...overrides,
  };
  return { port, calls };
};

const run = (
  port: HighlighterPort,
  request: Parameters<CodeHighlighting["Service"]["highlight"]>[0],
) =>
  Effect.gen(function* () {
    const highlighting = yield* CodeHighlighting;
    return yield* highlighting.highlight(request);
  }).pipe(Effect.provide(CodeHighlightingLayer(port)));

const runPreload = (port: HighlighterPort, langs: readonly (string | null)[]) =>
  Effect.gen(function* () {
    const highlighting = yield* CodeHighlighting;
    return yield* highlighting.preload(langs);
  }).pipe(Effect.provide(CodeHighlightingLayer(port)));

const codeToHastOptions = (calls: readonly Call[]): HighlightOptions | undefined => {
  const call = Option.getOrUndefined(
    Arr.findFirst(calls, (entry) => entry.method === "codeToHast"),
  );
  return call?.args[1] as HighlightOptions | undefined;
};

describe("CodeHighlighting", () => {
  it.effect("requests no theme, only the role theme", () =>
    Effect.gen(function* () {
      const { port, calls } = stubHighlighter({ getLoadedLanguages: () => ["typescript"] });

      yield* run(port, { code: "const x = 1;", lang: "typescript" });

      const options = codeToHastOptions(calls);
      expect(options?.theme).toBe(ROLE_THEME.name);
      expect(options).not.toHaveProperty("themes");
      expect(options).not.toHaveProperty("codeThemes");
    }),
  );

  it.effect("paints tokens with role variables", () =>
    Effect.gen(function* () {
      const highlighting = yield* CodeHighlighting;
      const pre = yield* highlighting.highlight({
        code: 'const s = "hi"; // c\nconst n = 42;',
        lang: "typescript",
      });
      const html = toHtml(pre);

      for (const role of ["keyword", "string", "comment", "number"]) {
        expect(html).toContain(`color:var(--mdv-token-${role})`);
      }
      expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/iu);
    }).pipe(Effect.provide(CodeHighlightingBundledLayer)),
  );

  it.effect("falls back to the foreground role for an uncovered token", () =>
    Effect.gen(function* () {
      const highlighting = yield* CodeHighlighting;
      const pre = yield* highlighting.highlight({ code: "plain text", lang: null });

      expect(toHtml(pre)).toContain("color:var(--mdv-foreground)");
    }).pipe(Effect.provide(CodeHighlightingBundledLayer)),
  );

  it.effect("returns a subtree a JSON wire can carry", () =>
    Effect.gen(function* () {
      const highlighting = yield* CodeHighlighting;
      const pre = yield* highlighting.highlight({ code: "const x = 1;", lang: "typescript" });

      // Shiki's own node carries a `data` member set to `undefined`; the page's
      // RPC boundary encodes the block as JSON, so the member must not survive.
      expect("data" in pre).toBe(false);
      expect(jsonUnsafe(pre)).toBeNull();
    }).pipe(Effect.provide(CodeHighlightingBundledLayer)),
  );

  it.effect("names no theme in the class", () =>
    Effect.gen(function* () {
      const highlighting = yield* CodeHighlighting;

      for (const code of ["const x = 1;", "let y = 2;"]) {
        const pre = yield* highlighting.highlight({ code, lang: "typescript" });
        expect(toHtml(pre)).toContain('class="shiki mdv-roles"');
      }
    }).pipe(Effect.provide(CodeHighlightingBundledLayer)),
  );

  it.effect("returns the highlighter's pre subtree for a loaded language", () =>
    Effect.gen(function* () {
      const { port, calls } = stubHighlighter({ getLoadedLanguages: () => ["typescript"] });

      const result = yield* run(port, { code: "const x = 1;", lang: "typescript" });

      expect(result.tagName).toBe("pre");
      expect(codeToHastOptions(calls)).toMatchObject({ theme: ROLE_THEME.name });
    }),
  );

  it.effect("asks for the text grammar when the language is unknown", () =>
    Effect.gen(function* () {
      const { port, calls } = stubHighlighter({ getLoadedLanguages: () => ["typescript"] });

      yield* run(port, { code: "x", lang: "notalang" });

      expect(codeToHastOptions(calls)?.lang).toBe("text");
    }),
  );

  it.effect("asks for the text grammar when there is no language", () =>
    Effect.gen(function* () {
      const { port, calls } = stubHighlighter({ getLoadedLanguages: () => ["typescript"] });

      yield* run(port, { code: "x", lang: null });

      expect(codeToHastOptions(calls)?.lang).toBe("text");
    }),
  );

  it.effect("loads an allowlisted grammar before highlighting", () =>
    Effect.gen(function* () {
      const { port, calls } = stubHighlighter({ getLoadedLanguages: () => [] });

      const result = yield* run(port, { code: "fn main() {}", lang: "rust" });

      expect(Arr.map(calls, (call) => call.method)).toEqual(["loadLanguage", "codeToHast"]);
      expect(calls[0]?.args[0]).toBe("rust");
      expect(result.tagName).toBe("pre");
    }),
  );

  it.effect("loads the lua grammar for a lua fence", () =>
    Effect.gen(function* () {
      const { port, calls } = stubHighlighter({ getLoadedLanguages: () => [] });

      yield* run(port, { code: "local value = 42", lang: "lua" });

      expect(calls[0]).toEqual({ method: "loadLanguage", args: ["lua"] });
      expect(codeToHastOptions(calls)?.lang).toBe("lua");
    }),
  );

  it.effect("maps every supported fence onto its bundled grammar", () =>
    Effect.gen(function* () {
      const cases = [
        ["docker", "dockerfile"],
        ["cjs", "javascript"],
        ["mjs", "javascript"],
        ["cts", "typescript"],
        ["mts", "typescript"],
        ["py", "python"],
        ["rs", "rust"],
        ["zsh", "bash"],
        ["viml", "viml"],
        ["vim", "viml"],
        ["vimscript", "viml"],
        ["toml", "toml"],
        ["http", "http"],
        ["make", "make"],
        ["makefile", "make"],
        ["cmake", "cmake"],
        ["just", "just"],
        ["justfile", "just"],
        ["hcl", "hcl"],
        ["terraform", "terraform"],
        ["tf", "terraform"],
        ["tfvars", "terraform"],
        ["nix", "nix"],
        ["ssh-config", "ssh-config"],
        ["dotenv", "dotenv"],
        ["regexp", "regexp"],
        ["regex", "regexp"],
        ["systemd", "systemd"],
        ["solidity", "solidity"],
        ["vyper", "vyper"],
        ["vy", "vyper"],
        ["cairo", "cairo"],
        ["cadence", "cadence"],
        ["cdc", "cadence"],
        ["move", "move"],
        ["clarity", "clarity"],
        ["wasm", "wasm"],
        ["wit", "wit"],
        ["hlsl", "hlsl"],
        ["glsl", "glsl"],
        ["julia", "julia"],
        ["jl", "julia"],
        ["r", "r"],
        ["matlab", "matlab"],
        ["stata", "stata"],
        ["sas", "sas"],
        ["fortran-fixed-form", "fortran-fixed-form"],
        ["f", "fortran-fixed-form"],
        ["for", "fortran-fixed-form"],
        ["f77", "fortran-fixed-form"],
        ["fortran-free-form", "fortran-free-form"],
        ["f90", "fortran-free-form"],
        ["f95", "fortran-free-form"],
        ["f03", "fortran-free-form"],
        ["f08", "fortran-free-form"],
        ["f18", "fortran-free-form"],
      ] as const;

      for (const [fence, grammar] of cases) {
        const { port, calls } = stubHighlighter({ getLoadedLanguages: () => [] });
        yield* run(port, { code: "x", lang: fence });
        expect(calls[0], fence).toEqual({ method: "loadLanguage", args: [grammar] });
        expect(codeToHastOptions(calls)?.lang, fence).toBe(grammar);
      }
    }),
  );

  it.effect("preloads unique allowlisted grammars in one call", () =>
    Effect.gen(function* () {
      const { port, calls } = stubHighlighter({ getLoadedLanguages: () => [] });

      yield* runPreload(port, ["ts", "json", "ts", null, "notalang"]);

      expect(calls).toEqual([{ method: "loadLanguage", args: ["typescript", "json"] }]);
    }),
  );

  it.effect("preloads only the missing grammars", () =>
    Effect.gen(function* () {
      const { port, calls } = stubHighlighter({ getLoadedLanguages: () => ["json"] });

      yield* runPreload(port, ["ts", "json"]);

      expect(calls).toEqual([{ method: "loadLanguage", args: ["typescript"] }]);
    }),
  );

  it.effect("maps a preload failure to HighlightError", () =>
    Effect.gen(function* () {
      const { port } = stubHighlighter({
        getLoadedLanguages: () => [],
        loadLanguage: () => Promise.reject(new Error("unavailable")),
      });

      const error = yield* Effect.flip(runPreload(port, ["rust"]));

      expect(error).toBeInstanceOf(HighlightError);
      expect(error.message).toContain("unavailable");
    }),
  );

  it.effect("maps a grammar load failure to HighlightError", () =>
    Effect.gen(function* () {
      const { port } = stubHighlighter({
        getLoadedLanguages: () => [],
        loadLanguage: () => Promise.reject(new Error("unavailable")),
      });

      const error = yield* Effect.flip(run(port, { code: "x", lang: "rust" }));

      expect(error).toBeInstanceOf(HighlightError);
      expect(error.message).toContain("unavailable");
    }),
  );

  it.effect("maps a highlighter failure to HighlightError", () =>
    Effect.gen(function* () {
      const { port } = stubHighlighter({
        getLoadedLanguages: () => ["typescript"],
        codeToHast: () => Promise.reject(new Error("boom")),
      });

      const error = yield* Effect.flip(run(port, { code: "x", lang: "typescript" }));

      expect(error).toBeInstanceOf(HighlightError);
      expect(error.message).toContain("boom");
    }),
  );
});

describe("role contract", () => {
  it("exposes a role map, a fallback, and one exemplar per role", () => {
    expect(FALLBACK_ROLE).toBe("foreground");

    for (const role of ROLES) {
      const exemplar = ROLE_EXEMPLARS[role];
      expect(exemplar.code).toContain(exemplar.token);
      expect(exemplar.lang.length).toBeGreaterThan(0);
      expect(ROLE_SCOPES[role].length).toBeGreaterThan(0);
    }
  });

  it.effect("paints the role markup for a role theme", () =>
    Effect.gen(function* () {
      const highlighter = yield* Effect.promise(() =>
        createHighlighterCore({
          themes: [ROLE_THEME as never],
          langs: [],
          engine: createJavaScriptRegexEngine(),
        }),
      );
      const grammar = yield* Effect.promise(() => import("shiki/langs/typescript.mjs"));
      yield* Effect.promise(() => highlighter.loadLanguage(grammar.default));

      const html = highlighter.codeToHtml("const x = 1; // c", {
        lang: "typescript",
        theme: ROLE_THEME.name,
      });

      expect(html).toContain("color:var(--mdv-token-keyword)");
      expect(html).toContain("background-color:var(--mdv-background)");
      expect(html).toContain("color:var(--mdv-foreground)");
    }),
  );
});
