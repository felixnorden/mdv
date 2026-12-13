// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { register, render } from "pele/core";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";

/**
 * CSS Color 4 named colours, aliases included. `transparent`, `currentcolor`,
 * and `inherit` are keywords rather than colour literals and are not listed.
 * The scan covers the client sources and the one app stylesheet: styles.css
 * holds role aliases and no colour value, and daisyui.css holds the palette.
 */
const NAMED_COLOURS = [
  "aliceblue",
  "antiquewhite",
  "aqua",
  "aquamarine",
  "azure",
  "beige",
  "bisque",
  "black",
  "blanchedalmond",
  "blue",
  "blueviolet",
  "brown",
  "burlywood",
  "cadetblue",
  "chartreuse",
  "chocolate",
  "coral",
  "cornflowerblue",
  "cornsilk",
  "crimson",
  "cyan",
  "darkblue",
  "darkcyan",
  "darkgoldenrod",
  "darkgray",
  "darkgreen",
  "darkgrey",
  "darkkhaki",
  "darkmagenta",
  "darkolivegreen",
  "darkorange",
  "darkorchid",
  "darkred",
  "darksalmon",
  "darkseagreen",
  "darkslateblue",
  "darkslategray",
  "darkslategrey",
  "darkturquoise",
  "darkviolet",
  "deeppink",
  "deepskyblue",
  "dimgray",
  "dimgrey",
  "dodgerblue",
  "firebrick",
  "floralwhite",
  "forestgreen",
  "fuchsia",
  "gainsboro",
  "ghostwhite",
  "gold",
  "goldenrod",
  "gray",
  "green",
  "greenyellow",
  "grey",
  "honeydew",
  "hotpink",
  "indianred",
  "indigo",
  "ivory",
  "khaki",
  "lavender",
  "lavenderblush",
  "lawngreen",
  "lemonchiffon",
  "lightblue",
  "lightcoral",
  "lightcyan",
  "lightgoldenrodyellow",
  "lightgray",
  "lightgreen",
  "lightgrey",
  "lightpink",
  "lightsalmon",
  "lightseagreen",
  "lightskyblue",
  "lightslategray",
  "lightslategrey",
  "lightsteelblue",
  "lightyellow",
  "lime",
  "limegreen",
  "linen",
  "magenta",
  "maroon",
  "mediumaquamarine",
  "mediumblue",
  "mediumorchid",
  "mediumpurple",
  "mediumseagreen",
  "mediumslateblue",
  "mediumspringgreen",
  "mediumturquoise",
  "mediumvioletred",
  "midnightblue",
  "mintcream",
  "mistyrose",
  "moccasin",
  "navajowhite",
  "navy",
  "oldlace",
  "olive",
  "olivedrab",
  "orange",
  "orangered",
  "orchid",
  "palegoldenrod",
  "palegreen",
  "paleturquoise",
  "palevioletred",
  "papayawhip",
  "peachpuff",
  "peru",
  "pink",
  "plum",
  "powderblue",
  "purple",
  "rebeccapurple",
  "red",
  "rosybrown",
  "royalblue",
  "saddlebrown",
  "salmon",
  "sandybrown",
  "seagreen",
  "seashell",
  "sienna",
  "silver",
  "skyblue",
  "slateblue",
  "slategray",
  "slategrey",
  "snow",
  "springgreen",
  "steelblue",
  "tan",
  "teal",
  "thistle",
  "tomato",
  "turquoise",
  "violet",
  "wheat",
  "white",
  "whitesmoke",
  "yellow",
  "yellowgreen",
] as const;

const COLOUR_LITERAL = new RegExp(
  Arr.join(
    [
      "#[0-9a-fA-F]{3,8}\\b",
      "\\brgba?\\(",
      "\\bhsla?\\(",
      // A named colour is a value, never a property: `white-space` is not white.
      `(?<![\\w-])(?:${Arr.join(NAMED_COLOURS, "|")})(?![\\w-])`,
    ],
    "|",
  ),
  "iu",
);

/** Recursive: a flat listing returns the `diagram` directory and nothing under it. */
const walk = Effect.fnUntraced(function* (
  directory: string,
): Effect.fn.Return<readonly string[], never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const found: string[] = [];
  for (const entry of yield* fileSystem.readDirectoryEntries(directory).pipe(Effect.orDie)) {
    const full = path.join(directory, entry.name);
    if (entry.type === "Directory") {
      found.push(...(yield* walk(full)));
      continue;
    }
    found.push(full);
  }
  return found;
});

const componentFiles = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly string[],
  never,
  FileSystem.FileSystem | Path.Path
> {
  const path = yield* Path.Path;
  const files = yield* walk(import.meta.dirname);
  return Arr.map(
    Arr.filter(
      files,
      (file) =>
        (Str.endsWith(file, ".ts") || Str.endsWith(file, ".tsx")) &&
        !Str.endsWith(file, ".test.ts") &&
        !Str.endsWith(file, ".test.tsx"),
    ),
    (file) => path.relative(import.meta.dirname, file),
  );
});

const ROLE_NAMES = [
  "--color-bg",
  "--color-surface",
  "--color-fg",
  "--color-muted",
  "--color-border",
  "--color-accent",
  "--color-banner-bg",
  "--color-banner-fg",
  "--color-button-bg",
  "--radius",
] as const;

/** The app stylesheet, as every rule below reads it. */
const stylesheetOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  string,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.readFileString(`${import.meta.dirname}/styles.css`).pipe(Effect.orDie);
});

/** The index `search` holds in `text`, with the `-1` miss the scan compares. */
const indexIn = (text: string, search: string, from?: number): number =>
  Option.getOrElse(Str.indexOf(text, search, from), () => -1);

/** Every body of one `@media` query, from its opening brace to its last `}`. */
const mediaBlocks = (css: string, query: string): string[] => {
  const blocks: string[] = [];
  const marker = `@media (${query})`;
  let start = indexIn(css, marker);

  while (start !== -1) {
    const open = indexIn(css, "{", start);
    let depth = 0;
    let end = css.length;
    for (let index = open; index < css.length; index += 1) {
      if (css[index] === "{") depth += 1;
      else if (css[index] === "}") {
        depth -= 1;
        if (depth === 0) {
          end = index;
          break;
        }
      }
    }
    blocks.push(Str.slice(css, open + 1, end));
    start = indexIn(css, marker, end);
  }
  return blocks;
};

const PELE_NAME = /--pele-[a-z0-9-]+/gu;
const peleNames = (value: string): string[] => [
  ...new Set(Arr.map([...Str.matchAll(value, PELE_NAME)], (match) => match[0])),
];

/** Font stacks, the three weights, and the radius are aliases too, but not colours. */
const NON_COLOUR_ALIASES = new Set([
  "--pele-font",
  "--pele-font-mono",
  "--pele-radius",
  "--pele-title-weight",
  "--pele-heading-weight",
  "--pele-bold-weight",
]);

/** The sheet's comment promises numbers, so the weights are read from the one list. */
const WEIGHT_ALIASES = new Set(
  Arr.filter([...NON_COLOUR_ALIASES], (name) => Str.endsWith(name, "-weight")),
);

/**
 * One fence per covered family, carrying the forms that paint a weight: a title,
 * a heading, and a bold label. A family that reads none still names its colours.
 */
const FAMILY_SOURCES: Readonly<Record<string, string>> = {
  flowchart: "flowchart TD\n  A --> B\n",
  sequence: "sequenceDiagram\n  title T\n  A->>B: hi\n",
  class: "classDiagram\n  class A {\n    +String name\n  }\n",
  state: 'stateDiagram-v2\n  state "**S**" as S\n  [*] --> S\n',
  er: 'erDiagram\n  A ||--o{ B : "**has**"\n',
  gantt: "gantt\n  title T\n  dateFormat YYYY-MM-DD\n  section S\n  Task :a, 2024-01-01, 3d\n",
  journey: "journey\n  title T\n  section S\n  Task: 5: Me\n",
  pie: 'pie title Series\n  "A" : 1\n  "B" : 2\n  "C" : 3\n  "D" : 4\n  "E" : 5\n  "F" : 6\n  "G" : 7\n  "H" : 8\n',
  mindmap: "mindmap\n  root((**A**))\n",
  timeline: "timeline\n  title T\n  section S\n  2024 : A\n",
  gitGraph: "gitGraph\n  commit\n",
};

/** Renders each family once, so both alias tests read one renderer pass. */
const renderedSvgs = new Map<string, string>();
const svgOf = Effect.fnUntraced(function* (family: string): Effect.fn.Return<string> {
  const known = renderedSvgs.get(family);
  if (known !== undefined) return known;

  const module = (yield* Effect.promise(() => import(`pele/diagrams/${family}`))) as {
    readonly default: never;
  };
  register(module.default);
  const svg = render(FAMILY_SOURCES[family] ?? "", {
    idPrefix: `styles-${family}`,
    links: false,
  }).svg;
  renderedSvgs.set(family, svg);
  return svg;
});

const expectedAlias = (value: string, name: string): void => {
  expect(value, name).toMatch(/^var\(--color-[a-z-]+\)$|^color-mix\(in oklab, /u);
};

/** The block's declarations only: a comment is prose, never a binding. */
const rootBlock = (css: string): string => {
  const stripped = Str.replace(css, /\/\*[\s\S]*?\*\//gu, "");
  const start = indexIn(stripped, ":root");
  return Str.slice(stripped, start, indexIn(stripped, "}", start) + 1);
};

/** A declaration's value, without the trailing semicolon. */
const declaredValue = (block: string, name: string): string | undefined => {
  const value = new RegExp(`${name}\\s*:\\s*([^;]+);`, "u").exec(block)?.[1];
  return value === undefined ? undefined : Str.trim(value);
};

describe("theme styles", () => {
  it.effect("aliases every page role onto a daisyUI token, without a value", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const block = rootBlock(css);

      for (const name of ROLE_NAMES) {
        const value = declaredValue(block, name);
        expect(value, `${name} is declared`).toBeDefined();
        expect(value, `${name} aliases a token`).toMatch(
          /^(?:var\(--(?:color|radius)-|color-mix\()/u,
        );
      }

      expect(declaredValue(block, "--color-bg")).toBe("var(--color-base-100)");
      expect(declaredValue(block, "--color-fg")).toBe("var(--color-base-content)");
      expect(declaredValue(block, "--color-banner-bg")).toBe("var(--color-warning)");
      expect(declaredValue(block, "--color-banner-fg")).toBe("var(--color-warning-content)");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("declares no colour value and no second palette block", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();

      expect(Option.getOrUndefined(Str.match(css, /:root/g))).toHaveLength(1);
      expect(css).not.toContain("[data-theme=");
      expect(css).not.toContain("color-scheme:");
      expect(css).not.toMatch(COLOUR_LITERAL);
      expect(css).not.toMatch(/\boklch?\(/iu);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("consumes role variables and no colour literal for fences", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const shikiStart = indexIn(css, ".shiki");
      const shiki = Str.slice(css, shikiStart, indexIn(css, "}", shikiStart) + 1);
      const pre = Str.slice(
        css,
        indexIn(css, ".preview-body pre"),
        indexIn(css, ".preview-body img"),
      );

      expect(shiki).toContain("background: var(--mdv-background)");
      expect(shiki).toContain("color: var(--mdv-foreground)");
      expect(shiki).not.toMatch(COLOUR_LITERAL);
      expect(pre).not.toContain("--color-code-bg");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("scopes the token rule to the role variables", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();

      expect(css).not.toContain("--shiki-light");
      expect(css).not.toContain("--shiki-dark");
      expect(css).toContain("color: var(--mdv-foreground)");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("numbers lines through a counter scoped to the attribute", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();

      expect(css).toContain("counter-reset: mdv-line;");
      expect(css).toContain('[data-line-numbers="on"] .shiki .line::before');
      expect(css).toContain("counter-increment: mdv-line;");
      expect(css).toContain("content: counter(mdv-line);");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("paints the gutter from the sheet's role variable", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const gutterStart = indexIn(css, '[data-line-numbers="on"] .shiki .line::before');
      const gutter = Str.slice(css, gutterStart, indexIn(css, "}", gutterStart));

      expect(gutter).toContain("color: var(--mdv-token-comment)");
      expect(gutter).not.toContain("--color-muted");
      expect(gutter).not.toMatch(COLOUR_LITERAL);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("guards the phantom line", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();

      expect(css).toContain(".shiki .line:last-child:empty::before");
      expect(css).toContain("genuinely blank final source line");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("contains no colour literal outside the theme file", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const files = yield* componentFiles();
      const offenders: string[] = [];
      for (const file of files) {
        const text = yield* fileSystem
          .readFileString(`${import.meta.dirname}/${file}`)
          .pipe(Effect.orDie);
        if (COLOUR_LITERAL.test(text)) offenders.push(file);
      }

      expect(offenders).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps the affordances reachable and reveals them without reflow", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();

      expect(css).toContain("opacity: 0");
      expect(css).toContain("pointer-events: none");
      expect(css).not.toContain("visibility: hidden");
      for (const selector of ["[data-block-id]:hover", "[data-block-id]:focus-within"]) {
        expect(css, selector).toContain(selector);
      }
      // A link carries no control, so no reveal rule should name one.
      expect(css).not.toContain("[data-mdv-link]");
      expect(css).toContain("position: absolute");
      expect(css).toContain("@media (prefers-reduced-motion: no-preference)");
      expect(css).toContain("@media (hover: none)");
      expect(css).toContain("position: static");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("binds every name the installed renderer reads in every covered family", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const block = rootBlock(css);
      const declared = peleNames(block);

      for (const family of Rec.keys(FAMILY_SOURCES)) {
        const svg = yield* svgOf(family);
        const extracted = peleNames(svg);

        expect(extracted.length, family).toBeGreaterThan(0);
        expect(
          Arr.filter(extracted, (name) => !declared.includes(name)),
          family,
        ).toEqual([]);

        for (const name of extracted) {
          const value = declaredValue(block, name);
          expect(value, `${family} paints ${name}`).toBeDefined();
          if (WEIGHT_ALIASES.has(name))
            expect(value ?? "", `${family} weights ${name}`).toMatch(/^\d+$/u);
          if (!NON_COLOUR_ALIASES.has(name)) expectedAlias(value ?? "", name);
        }
      }

      for (let index = 1; index <= 8; index += 1) {
        expect(declared, `series-${index}`).toContain(`--pele-series-${index}`);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("binds no alias the renderer never reads", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      // The installed renderer's own directory, resolved the way the bundler does.
      const manifest = yield* path
        .fromFileUrl(new URL(import.meta.resolve("pele/package.json")))
        .pipe(Effect.orDie);
      const dist = path.join(path.dirname(manifest), "dist");
      const distListing = yield* walk(dist);
      const distFiles = Arr.filter(distListing, (file) => Str.endsWith(file, ".js"));
      const texts = yield* Effect.forEach(
        distFiles,
        (file) => fileSystem.readFileString(file).pipe(Effect.orDie),
        { concurrency: 1 },
      );
      const readNames = new Set(peleNames(Arr.join(texts, "\n")));
      for (const family of Rec.keys(FAMILY_SOURCES)) {
        const svg = yield* svgOf(family);
        for (const name of peleNames(svg)) readNames.add(name);
      }

      // The dist text names error-path variables; the renders name dynamic ones.
      // An eight-slice pie reads every series name the sheet binds.
      const css = yield* stylesheetOf();
      const unread = Arr.filter(peleNames(rootBlock(css)), (name) => !readNames.has(name));

      expect(unread).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("names the zoom variables as excluded when the alias block is read", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const block = rootBlock(css);
      const zoom = [
        "--pele-zoom-top",
        "--pele-zoom-right",
        "--pele-zoom-bottom",
        "--pele-zoom-left",
        "--pele-zoom-cursor",
      ];

      for (const name of zoom) {
        expect(block, `${name} is excluded: no zoom affordance ships`).not.toContain(name);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("tints the eight series from one accent when no series palette exists", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const block = rootBlock(css);
      const series = Array.from({ length: 8 }, (_, index) =>
        declaredValue(block, `--pele-series-${index + 1}`),
      );

      expect(new Set(series).size).toBe(8);
      for (const value of series) {
        expect(value).toMatch(/^color-mix\(in oklab, var\(--color-accent\).*var\(--color-bg\)\)$/u);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps one root block and no colour literal when the alias layer lands", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();

      expect(Option.getOrUndefined(Str.match(css, /:root/gu))).toHaveLength(1);
      expect(css).not.toMatch(COLOUR_LITERAL);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("reaches every client source when the target list is read", () =>
    Effect.gen(function* () {
      const files = yield* componentFiles();

      for (const file of [
        "diagram/sanitize.ts",
        "diagram/engine.ts",
        "diagram/loader.ts",
        "diagram/state.ts",
        "view/blocks.ts",
        "main.ts",
      ]) {
        expect(files, file).toContain(file);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("adds no palette of its own when the theme catalogue is read", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();

      expect(css).not.toContain("[data-theme=");
      expect(css).not.toContain("color-scheme:");
      for (const name of peleNames(rootBlock(css))) {
        expect(Str.startsWith(name, "--pele-")).toBe(true);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("hands shapes to the system palette when forced colours are active", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const blocks = mediaBlocks(css, "forced-colors: active");
      const [block = ""] = blocks;

      expect(blocks).toHaveLength(1);
      expect(block).toContain(":is(rect, circle, ellipse, polygon)");
      expect(block).toContain("fill: Canvas");
      expect(block).toContain("stroke: CanvasText");
      expect(block).toContain(":is(path, line, polyline)");
      expect(block).toContain("fill: none");
      expect(block).toContain(":is(text, tspan)");
      expect(block).not.toContain("var(--pele-");
      expect(block).not.toMatch(COLOUR_LITERAL);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps drawing geometry when forced colours are active", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const [block = ""] = mediaBlocks(css, "forced-colors: active");

      expect(block).not.toContain("display: none");
      expect(block).not.toContain("visibility: hidden");
      expect(block).not.toContain("opacity: 0");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("gates the skeleton's only transition on the motion preference", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const motion = Arr.filter(
        mediaBlocks(css, "prefers-reduced-motion: no-preference"),
        (block) => Str.includes(block, '[data-mdv-diagram-state="pending"]'),
      );

      expect(motion).toHaveLength(1);
      expect(motion[0]).toContain("transition:");

      const outside = pipe(
        css,
        Str.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/gu, ""),
        Str.split("}"),
        Arr.filter((rule) => Str.includes(rule, '[data-mdv-diagram-state="pending"]')),
      );
      for (const rule of outside) {
        expect(rule).not.toContain("transition");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("declares no keyframes when the pending state is styled", () =>
    Effect.gen(function* () {
      const css = yield* stylesheetOf();
      const diagramRules = pipe(
        css,
        Str.split("}"),
        Arr.filter((rule) => Str.includes(rule, "data-mdv-diagram")),
        Arr.join("}"),
      );

      expect(diagramRules).not.toContain("@keyframes");
      expect(diagramRules).not.toContain("animation:");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
