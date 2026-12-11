// @effect-diagnostics asyncFunction:off
import { Array as Arr, Context, Effect, Layer, Schema, String as Str } from "effect";
import type { Element, Root } from "hast";

/** The one role set the sheets define and the closure corpus must paint. */
export const ROLES = [
  "keyword",
  "string",
  "number",
  "constant",
  "function",
  "type",
  "variable",
  "comment",
  "operator",
  "punctuation",
  "tag",
  "attribute",
] as const;
export type Role = (typeof ROLES)[number];
export const FALLBACK_ROLE = "foreground" as const;

/** The syntax scopes each role paints; a role value comes from these scopes. */
export const ROLE_SCOPES: Record<Role, readonly string[]> = {
  keyword: ["keyword", "storage.type", "storage.modifier"],
  string: ["string"],
  number: ["constant.numeric"],
  constant: ["constant.language", "constant.character"],
  function: ["entity.name.function", "support.function"],
  type: ["support.type", "entity.name.type"],
  variable: ["variable", "meta.definition.variable"],
  comment: ["comment"],
  operator: ["keyword.operator"],
  punctuation: ["punctuation"],
  tag: ["entity.name.tag"],
  attribute: ["entity.other.attribute-name"],
};

/**
 * One exemplar per role: the code, the grammar, and the token whose colour the
 * source theme paints for that role's scopes. The token is located by offset, so
 * a theme that merges or splits adjacent tokens still reads the same span.
 */
export const ROLE_EXEMPLARS: Record<
  Role,
  { readonly lang: string; readonly code: string; readonly token: string }
> = {
  keyword: { lang: "typescript", code: "const x = 1", token: "const" },
  string: { lang: "typescript", code: 'const s = "hi";', token: "hi" },
  number: { lang: "typescript", code: "const n = 42;", token: "42" },
  constant: { lang: "typescript", code: "const c = true;", token: "true" },
  function: { lang: "typescript", code: "function greet() {}", token: "greet" },
  type: { lang: "typescript", code: 'const t: string = "";', token: "string" },
  variable: { lang: "typescript", code: "const value = 1;", token: "value" },
  comment: { lang: "typescript", code: "// note", token: "// note" },
  operator: { lang: "typescript", code: "const sum = a + b;", token: "+" },
  punctuation: { lang: "json", code: '{"a": 1}', token: "{" },
  tag: { lang: "html", code: "<div>", token: "div" },
  attribute: { lang: "html", code: '<a href="#">', token: "href" },
};

/** The one highlighter theme: every value is a role variable, never a colour. */
export const ROLE_THEME = {
  name: "mdv-roles",
  type: "light" as const,
  colors: {
    "editor.background": "var(--mdv-background)",
    "editor.foreground": "var(--mdv-foreground)",
  },
  tokenColors: Arr.map(ROLES, (role) => ({
    scope: ROLE_SCOPES[role],
    settings: { foreground: `var(--mdv-token-${role})` },
  })),
};

export class HighlightError extends Schema.TaggedError<
  HighlightError,
  { readonly brand: unique symbol }
>()("HighlightError", {
  message: Schema.String,
}) {}

export type HighlightRequest = {
  readonly code: string;
  readonly lang: string | null;
};

export type HighlightOptions = {
  readonly lang: string;
  readonly theme: string;
};

/**
 * The narrow port. Keeping Shiki's full `Highlighter` out of the service
 * contract keeps the test double three short methods.
 */
export type HighlighterPort = {
  readonly codeToHast: (code: string, options: HighlightOptions) => Promise<Root>;
  readonly getLoadedLanguages: () => readonly string[];
  /** Loads every missing grammar in one call; the real port imports in parallel. */
  readonly loadLanguage: (...langs: readonly string[]) => Promise<void>;
};

type GrammarKey =
  | "typescript"
  | "tsx"
  | "javascript"
  | "jsx"
  | "json"
  | "bash"
  | "markdown"
  | "lua"
  | "yaml"
  | "html"
  | "css"
  | "python"
  | "rust"
  | "go"
  | "sql"
  | "diff"
  | "dockerfile"
  | "viml"
  | "toml"
  | "http"
  | "make"
  | "cmake"
  | "just"
  | "hcl"
  | "terraform"
  | "nix"
  | "ssh-config"
  | "dotenv"
  | "regexp"
  | "systemd"
  | "solidity"
  | "vyper"
  | "cairo"
  | "cadence"
  | "move"
  | "clarity"
  | "wasm"
  | "wit"
  | "hlsl"
  | "glsl"
  | "julia"
  | "r"
  | "matlab"
  | "stata"
  | "sas"
  | "fortran-fixed-form"
  | "fortran-free-form";

/** Only the bundled grammars are loadable; anything else is plain text. */
const GRAMMARS: Record<GrammarKey, () => Promise<unknown>> = {
  typescript: () => import("shiki/langs/typescript.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  bash: () => import("shiki/langs/bash.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  lua: () => import("shiki/langs/lua.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  dockerfile: () => import("shiki/langs/dockerfile.mjs"),
  viml: () => import("shiki/langs/viml.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  http: () => import("shiki/langs/http.mjs"),
  make: () => import("shiki/langs/make.mjs"),
  cmake: () => import("shiki/langs/cmake.mjs"),
  just: () => import("shiki/langs/just.mjs"),
  hcl: () => import("shiki/langs/hcl.mjs"),
  terraform: () => import("shiki/langs/terraform.mjs"),
  nix: () => import("shiki/langs/nix.mjs"),
  "ssh-config": () => import("shiki/langs/ssh-config.mjs"),
  dotenv: () => import("shiki/langs/dotenv.mjs"),
  regexp: () => import("shiki/langs/regexp.mjs"),
  systemd: () => import("shiki/langs/systemd.mjs"),
  solidity: () => import("shiki/langs/solidity.mjs"),
  vyper: () => import("shiki/langs/vyper.mjs"),
  cairo: () => import("shiki/langs/cairo.mjs"),
  cadence: () => import("shiki/langs/cadence.mjs"),
  move: () => import("shiki/langs/move.mjs"),
  clarity: () => import("shiki/langs/clarity.mjs"),
  wasm: () => import("shiki/langs/wasm.mjs"),
  wit: () => import("shiki/langs/wit.mjs"),
  hlsl: () => import("shiki/langs/hlsl.mjs"),
  glsl: () => import("shiki/langs/glsl.mjs"),
  julia: () => import("shiki/langs/julia.mjs"),
  r: () => import("shiki/langs/r.mjs"),
  matlab: () => import("shiki/langs/matlab.mjs"),
  stata: () => import("shiki/langs/stata.mjs"),
  sas: () => import("shiki/langs/sas.mjs"),
  "fortran-fixed-form": () => import("shiki/langs/fortran-fixed-form.mjs"),
  "fortran-free-form": () => import("shiki/langs/fortran-free-form.mjs"),
};

const ALIASES: Record<string, GrammarKey> = {
  typescript: "typescript",
  ts: "typescript",
  cts: "typescript",
  mts: "typescript",
  tsx: "tsx",
  javascript: "javascript",
  js: "javascript",
  cjs: "javascript",
  mjs: "javascript",
  jsx: "jsx",
  json: "json",
  bash: "bash",
  sh: "bash",
  shell: "bash",
  zsh: "bash",
  markdown: "markdown",
  md: "markdown",
  lua: "lua",
  yaml: "yaml",
  yml: "yaml",
  html: "html",
  css: "css",
  python: "python",
  py: "python",
  rust: "rust",
  rs: "rust",
  go: "go",
  sql: "sql",
  diff: "diff",
  dockerfile: "dockerfile",
  docker: "dockerfile",
  viml: "viml",
  vim: "viml",
  vimscript: "viml",
  toml: "toml",
  http: "http",
  make: "make",
  makefile: "make",
  cmake: "cmake",
  just: "just",
  justfile: "just",
  hcl: "hcl",
  terraform: "terraform",
  tf: "terraform",
  tfvars: "terraform",
  nix: "nix",
  "ssh-config": "ssh-config",
  dotenv: "dotenv",
  regexp: "regexp",
  regex: "regexp",
  systemd: "systemd",
  solidity: "solidity",
  vyper: "vyper",
  vy: "vyper",
  cairo: "cairo",
  cadence: "cadence",
  cdc: "cadence",
  move: "move",
  clarity: "clarity",
  wasm: "wasm",
  wit: "wit",
  hlsl: "hlsl",
  glsl: "glsl",
  julia: "julia",
  jl: "julia",
  r: "r",
  matlab: "matlab",
  stata: "stata",
  sas: "sas",
  "fortran-fixed-form": "fortran-fixed-form",
  f: "fortran-fixed-form",
  for: "fortran-fixed-form",
  f77: "fortran-fixed-form",
  "fortran-free-form": "fortran-free-form",
  f90: "fortran-free-form",
  f95: "fortran-free-form",
  f03: "fortran-free-form",
  f08: "fortran-free-form",
  f18: "fortran-free-form",
};

const TEXT = "text";

const resolveGrammar = (lang: string | null): GrammarKey | typeof TEXT => {
  if (lang === null) return TEXT;
  return ALIASES[Str.toLowerCase(lang)] ?? TEXT;
};

const describeCause = (cause: unknown): string =>
  cause instanceof Error ? cause.message : String(cause);

const findPre = (root: Root): Element | null => {
  for (const node of root.children) {
    if (node.type === "element" && node.tagName === "pre") return node;
  }
  return null;
};

/**
 * Shiki's `pre` carries a `data` member whose value is `undefined`. No JSON wire
 * can hold it, so it would fail the page's encoding; a block is unchanged by its
 * absence.
 */
const withoutUndefinedData = (pre: Element): Element => {
  if (pre.data !== undefined) return pre;
  const { data: _data, ...rest } = pre;
  return rest;
};

/**
 * Highlighting is core's one I/O site: it dynamically imports bundled grammars,
 * themes, and the Oniguruma WASM engine.
 */
export class CodeHighlighting extends Context.Service<
  CodeHighlighting,
  {
    readonly highlight: (request: HighlightRequest) => Effect.Effect<Element, HighlightError>;
    readonly preload: (langs: readonly (string | null)[]) => Effect.Effect<void, HighlightError>;
  }
>()("@mdv/core/render/highlight/CodeHighlighting") {
  static readonly layer: Layer.Layer<CodeHighlighting> = Layer.unwrap(
    Effect.promise(async () => CodeHighlighting.layerOf(await createRealHighlighter())),
  );

  static readonly layerOf = (highlighter: HighlighterPort): Layer.Layer<CodeHighlighting> => {
    const highlight = Effect.fn("CodeHighlighting.highlight")(function* (
      request: HighlightRequest,
    ) {
      const grammar = resolveGrammar(request.lang);

      if (grammar !== TEXT && !highlighter.getLoadedLanguages().includes(grammar)) {
        yield* Effect.tryPromise({
          try: () => highlighter.loadLanguage(grammar),
          catch: (cause) =>
            HighlightError.make({
              message: `failed to load grammar ${grammar}: ${describeCause(cause)}`,
            }),
        });
      }

      const root = yield* Effect.tryPromise({
        try: () =>
          highlighter.codeToHast(request.code, {
            lang: grammar,
            theme: ROLE_THEME.name,
          }),
        catch: (cause) =>
          HighlightError.make({ message: `failed to highlight: ${describeCause(cause)}` }),
      });

      const pre = findPre(root);
      if (pre === null) {
        return yield* HighlightError.make({ message: "highlighter returned no pre element" });
      }
      return withoutUndefinedData(pre);
    });

    const preload = Effect.fn("CodeHighlighting.preload")(function* (
      langs: readonly (string | null)[],
    ) {
      const grammars = [
        ...new Set(Arr.filter(Arr.map(langs, resolveGrammar), (grammar) => grammar !== TEXT)),
      ];
      const missing = Arr.filter(
        grammars,
        (grammar) => !highlighter.getLoadedLanguages().includes(grammar),
      );
      if (missing.length === 0) return;

      yield* Effect.tryPromise({
        try: () => highlighter.loadLanguage(...missing),
        catch: (cause) =>
          HighlightError.make({
            message: `failed to load grammars ${Arr.join(missing, ", ")}: ${describeCause(cause)}`,
          }),
      });
    });

    return Layer.succeed(CodeHighlighting, CodeHighlighting.of({ highlight, preload }));
  };
}

const createRealHighlighter = async (): Promise<HighlighterPort> => {
  const [{ createHighlighterCore }, { createOnigurumaEngine }] = await Promise.all([
    import("shiki/core"),
    import("shiki/engine/oniguruma"),
  ]);

  const highlighter = await createHighlighterCore({
    // Shiki types the bundled theme as its own union; this is the one role theme.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    themes: [ROLE_THEME as never],
    langs: [],
    engine: createOnigurumaEngine(import("shiki/wasm")),
  });

  return {
    codeToHast: async (code, options) => highlighter.codeToHast(code, options),
    getLoadedLanguages: () => highlighter.getLoadedLanguages(),
    loadLanguage: async (...langs) => {
      const missing = Arr.filter(langs, (lang) => {
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the map is keyed by language.
        const load = GRAMMARS[lang as GrammarKey];
        return load !== undefined && !highlighter.getLoadedLanguages().includes(lang);
      });
      // Grammar modules are independent, so the slow dynamic imports run in
      // parallel. Registration stays sequential: Shiki mutates one registry.
      const modules = await Promise.all(
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the map is keyed by language.
        Arr.map(missing, (lang) => GRAMMARS[lang as GrammarKey]()),
      );

      for (const [index, lang] of missing.entries()) {
        // oxlint-disable-next-line eslint/no-await-in-loop, typescript/no-unsafe-type-assertion -- Shiki mutates one registry and accepts loaded modules.
        await highlighter.loadLanguage(modules[index] as never);
        // One throwaway pass pins the tokenization before the first block hash,
        // so a hash cannot change without a content change.
        highlighter.codeToHast("x", {
          lang,
          theme: ROLE_THEME.name,
        });
      }
    },
  };
};
