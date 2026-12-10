// @effect-diagnostics asyncFunction:off
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { register, render } from "pele/core";
import { describe, expect, it } from "vitest";

const clientDir = fileURLToPath(new URL(".", import.meta.url));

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
  [
    "#[0-9a-fA-F]{3,8}\\b",
    "\\brgba?\\(",
    "\\bhsla?\\(",
    // A named colour is a value, never a property: `white-space` is not white.
    `(?<![\\w-])(?:${NAMED_COLOURS.join("|")})(?![\\w-])`,
  ].join("|"),
  "iu",
);

/** Recursive: `readdirSync` returned the `diagram` directory and dropped it. */
const walk = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });

const componentFiles = (): string[] =>
  walk(clientDir)
    .filter(
      (file) =>
        (file.endsWith(".ts") || file.endsWith(".tsx")) &&
        !file.endsWith(".test.ts") &&
        !file.endsWith(".test.tsx"),
    )
    .map((file) => path.relative(clientDir, file));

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

const stylesheet = (): string => readFileSync(path.join(clientDir, "styles.css"), "utf8");

/** Every body of one `@media` query, from its opening brace to its last `}`. */
const mediaBlocks = (css: string, query: string): string[] => {
  const blocks: string[] = [];
  const marker = `@media (${query})`;
  let start = css.indexOf(marker);

  while (start !== -1) {
    const open = css.indexOf("{", start);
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
    blocks.push(css.slice(open + 1, end));
    start = css.indexOf(marker, end);
  }
  return blocks;
};

const PELE_NAME = /--pele-[a-z0-9-]+/gu;
const peleNames = (value: string): string[] => [
  ...new Set([...value.matchAll(PELE_NAME)].map((match) => match[0])),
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
const WEIGHT_ALIASES = new Set([...NON_COLOUR_ALIASES].filter((name) => name.endsWith("-weight")));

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
const svgOf = async (family: string): Promise<string> => {
  const known = renderedSvgs.get(family);
  if (known !== undefined) return known;

  const module = (await import(`pele/diagrams/${family}`)) as { readonly default: never };
  register(module.default);
  const svg = render(FAMILY_SOURCES[family] ?? "", {
    idPrefix: `styles-${family}`,
    links: false,
  }).svg;
  renderedSvgs.set(family, svg);
  return svg;
};

const expectedAlias = (value: string, name: string): void => {
  expect(value, name).toMatch(/^var\(--color-[a-z-]+\)$|^color-mix\(in oklab, /u);
};

/** The block's declarations only: a comment is prose, never a binding. */
const rootBlock = (css: string): string => {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  const start = stripped.indexOf(":root");
  return stripped.slice(start, stripped.indexOf("}", start) + 1);
};

/** A declaration's value, without the trailing semicolon. */
const declaredValue = (block: string, name: string): string | undefined =>
  new RegExp(`${name}\\s*:\\s*([^;]+);`, "u").exec(block)?.[1]?.trim();

describe("theme styles", () => {
  it("aliases every page role onto a daisyUI token, without a value", () => {
    const block = rootBlock(stylesheet());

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
  });

  it("declares no colour value and no second palette block", () => {
    const css = stylesheet();

    expect(css.match(/:root/g)).toHaveLength(1);
    expect(css).not.toContain("[data-theme=");
    expect(css).not.toContain("color-scheme:");
    expect(css).not.toMatch(COLOUR_LITERAL);
    expect(css).not.toMatch(/\boklch?\(/iu);
  });

  it("consumes role variables and no colour literal for fences", () => {
    const css = stylesheet();
    const shiki = css.slice(css.indexOf(".shiki"), css.indexOf("}", css.indexOf(".shiki")) + 1);
    const pre = css.slice(css.indexOf(".preview-body pre"), css.indexOf(".preview-body img"));

    expect(shiki).toContain("background: var(--mdv-background)");
    expect(shiki).toContain("color: var(--mdv-foreground)");
    expect(shiki).not.toMatch(COLOUR_LITERAL);
    expect(pre).not.toContain("--color-code-bg");
  });

  it("scopes the token rule to the role variables", () => {
    const css = stylesheet();

    expect(css).not.toContain("--shiki-light");
    expect(css).not.toContain("--shiki-dark");
    expect(css).toContain("color: var(--mdv-foreground)");
  });

  it("numbers lines through a counter scoped to the attribute", () => {
    const css = stylesheet();

    expect(css).toContain("counter-reset: mdv-line;");
    expect(css).toContain('[data-line-numbers="on"] .shiki .line::before');
    expect(css).toContain("counter-increment: mdv-line;");
    expect(css).toContain("content: counter(mdv-line);");
  });

  it("paints the gutter from the sheet's role variable", () => {
    const css = stylesheet();
    const gutter = css.slice(
      css.indexOf('[data-line-numbers="on"] .shiki .line::before'),
      css.indexOf("}", css.indexOf('[data-line-numbers="on"] .shiki .line::before')),
    );

    expect(gutter).toContain("color: var(--mdv-token-comment)");
    expect(gutter).not.toContain("--color-muted");
    expect(gutter).not.toMatch(COLOUR_LITERAL);
  });

  it("guards the phantom line", () => {
    const css = stylesheet();

    expect(css).toContain(".shiki .line:last-child:empty::before");
    expect(css).toContain("genuinely blank final source line");
  });

  it("contains no colour literal outside the theme file", () => {
    const offenders = componentFiles().filter((file) =>
      COLOUR_LITERAL.test(readFileSync(path.join(clientDir, file), "utf8")),
    );

    expect(offenders).toEqual([]);
  });

  it("keeps the affordances reachable and reveals them without reflow", () => {
    const css = stylesheet();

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
  });

  it("binds every name the installed renderer reads in every covered family", async () => {
    const block = rootBlock(stylesheet());
    const declared = peleNames(block);

    for (const family of Object.keys(FAMILY_SOURCES)) {
      const extracted = peleNames(await svgOf(family));

      expect(extracted.length, family).toBeGreaterThan(0);
      expect(
        extracted.filter((name) => !declared.includes(name)),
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
  });

  it("binds no alias the renderer never reads", async () => {
    const require = createRequire(import.meta.url);
    const dist = path.join(path.dirname(require.resolve("pele/package.json")), "dist");
    const readNames = new Set(
      peleNames(
        walk(dist)
          .filter((file) => file.endsWith(".js"))
          .map((file) => readFileSync(file, "utf8"))
          .join("\n"),
      ),
    );
    for (const family of Object.keys(FAMILY_SOURCES)) {
      for (const name of peleNames(await svgOf(family))) readNames.add(name);
    }

    // The dist text names error-path variables; the renders name dynamic ones.
    // An eight-slice pie reads every series name the sheet binds.
    const unread = peleNames(rootBlock(stylesheet())).filter((name) => !readNames.has(name));

    expect(unread).toEqual([]);
  });

  it("names the zoom variables as excluded when the alias block is read", () => {
    const block = rootBlock(stylesheet());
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
  });

  it("tints the eight series from one accent when no series palette exists", () => {
    const block = rootBlock(stylesheet());
    const series = Array.from({ length: 8 }, (_, index) =>
      declaredValue(block, `--pele-series-${index + 1}`),
    );

    expect(new Set(series).size).toBe(8);
    for (const value of series) {
      expect(value).toMatch(/^color-mix\(in oklab, var\(--color-accent\).*var\(--color-bg\)\)$/u);
    }
  });

  it("keeps one root block and no colour literal when the alias layer lands", () => {
    const css = stylesheet();

    expect(css.match(/:root/gu)).toHaveLength(1);
    expect(css).not.toMatch(COLOUR_LITERAL);
  });

  it("reaches every client source when the target list is read", () => {
    const files = componentFiles();

    for (const file of [
      "diagram/sanitize.ts",
      "diagram/engine.ts",
      "diagram/loader.ts",
      "diagram/state.ts",
      "effect/view/blocks.ts",
      "effect/main.ts",
    ]) {
      expect(files, file).toContain(file);
    }
  });

  it("adds no palette of its own when the theme catalogue is read", () => {
    const css = stylesheet();

    expect(css).not.toContain("[data-theme=");
    expect(css).not.toContain("color-scheme:");
    for (const name of peleNames(rootBlock(css))) {
      expect(name.startsWith("--pele-")).toBe(true);
    }
  });

  it("hands shapes to the system palette when forced colours are active", () => {
    const css = stylesheet();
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
  });

  it("keeps drawing geometry when forced colours are active", () => {
    const [block = ""] = mediaBlocks(stylesheet(), "forced-colors: active");

    expect(block).not.toContain("display: none");
    expect(block).not.toContain("visibility: hidden");
    expect(block).not.toContain("opacity: 0");
  });

  it("gates the skeleton's only transition on the motion preference", () => {
    const css = stylesheet();
    const motion = mediaBlocks(css, "prefers-reduced-motion: no-preference").filter((block) =>
      block.includes('[data-mdv-diagram-state="pending"]'),
    );

    expect(motion).toHaveLength(1);
    expect(motion[0]).toContain("transition:");

    const outside = css
      .replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/gu, "")
      .split("}")
      .filter((rule) => rule.includes('[data-mdv-diagram-state="pending"]'));
    for (const rule of outside) {
      expect(rule).not.toContain("transition");
    }
  });

  it("declares no keyframes when the pending state is styled", () => {
    const css = stylesheet();
    const diagramRules = css
      .split("}")
      .filter((rule) => rule.includes("data-mdv-diagram"))
      .join("}");

    expect(diagramRules).not.toContain("@keyframes");
    expect(diagramRules).not.toContain("animation:");
  });
});
