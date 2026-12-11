// @effect-diagnostics asyncFunction:off
/**
 * `bun run check:design`: the static half of the design system. The browser
 * half lives in `e2e-a11y/design-system.spec.ts`. Runs in `bun run check`
 * through the normal preview test suite, and on its own through the named
 * script.
 *
 * The rules read `styles.css` as the single source of chrome values. A rule
 * that cannot be proved from source belongs in the browser suite instead.
 */
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { Array as Arr, Option, String as Str, pipe } from "effect";

const clientDir = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = path.resolve(clientDir, "../../../..");
const stylesheet = readFileSync(path.join(clientDir, "styles.css"), "utf8");

type Declaration = {
  readonly property: string;
  readonly value: string;
  readonly selector: string;
  readonly media: string;
  readonly line: number;
};

type Context = {
  readonly prelude: string;
  readonly media: string;
  readonly rule: boolean;
};

/** Keep newlines so a violation still points at the source line. */
const stripComments = (css: string): string =>
  // oxlint-disable-next-line effecttsgo/prefer-effect-string -- the replacer receives each comment's body; Str.replace takes a string replacement
  css.replace(/\/\*[\s\S]*?\*\//gu, (comment) => Str.replace(comment, /[^\n]/gu, " "));

const mediaOf = (prelude: string, inherited: string): string => {
  if (!/^@media/iu.test(prelude)) return inherited;
  if (Str.includes(prelude, "no-preference")) return "no-preference";
  if (Str.includes(prelude, "reduce")) return "reduce";
  return inherited;
};

/**
 * A character scan, not a regular expression: a media block, a keyframe, and a
 * rule all need their own nesting context. Comments are stripped first, so a
 * documented example cannot trip a rule.
 */
const declarations = (css: string): readonly Declaration[] => {
  const source = stripComments(css);
  const found: Declaration[] = [];
  const stack: Context[] = [];
  let buffer = "";
  let line = 1;
  let bufferLine = 1;

  const ruleAt = (): Context | null => {
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const entry = stack[index];
      if (entry?.rule) return entry;
    }
    return null;
  };

  const flush = (): void => {
    const text = Str.trim(buffer);
    buffer = "";
    if (text === "") return;
    const colon = Option.getOrElse(Str.indexOf(text, ":"), () => -1);
    if (colon <= 0) return;
    const rule = ruleAt();
    if (rule === null) return;
    found.push({
      property: Str.toLowerCase(Str.trim(Str.slice(text, 0, colon))),
      value: Str.trim(Str.slice(text, colon + 1)),
      selector: rule.prelude,
      media: rule.media,
      line: bufferLine,
    });
  };

  for (const char of source) {
    if (char === "\n") {
      line += 1;
      buffer += char;
      continue;
    }
    if (Str.trim(buffer) === "" && Str.trim(char) !== "") bufferLine = line;
    if (char === "{") {
      const prelude = Str.replace(Str.trim(buffer), /\s+/gu, " ");
      buffer = "";
      const parent = stack[stack.length - 1];
      stack.push({
        prelude,
        media: mediaOf(prelude, parent?.media ?? "none"),
        rule: !Str.startsWith(prelude, "@"),
      });
      continue;
    }
    if (char === "}") {
      flush();
      stack.pop();
      continue;
    }
    if (char === ";") {
      flush();
      continue;
    }
    buffer += char;
  }
  return found;
};

const all = declarations(stylesheet);

const where = (declaration: Declaration): string =>
  `${path.relative(clientDir, "styles.css")}:${String(declaration.line)} ${declaration.selector} { ${declaration.property}: ${declaration.value} }`;

const violationsOf = (
  declarationsToCheck: readonly Declaration[],
  offenders: (declaration: Declaration) => string | null,
): readonly string[] =>
  Arr.flatMap(declarationsToCheck, (declaration) => {
    const reason = offenders(declaration);
    return reason === null ? [] : [`${where(declaration)} — ${reason}`];
  });

const SPACING = /^(?:margin|padding|inset|gap)(?:-(?:block|inline))?(?:-(?:start|end))?$/u;

const spacingOffender = (declaration: Declaration): string | null => {
  if (!SPACING.test(declaration.property)) return null;
  if (/\d(?:\.\d+)?rem/u.test(declaration.value)) return "raw rem, use var(--space-*)";
  const px = Arr.map([...Str.matchAll(declaration.value, /([\d.]+)px/gu)], (match) =>
    Number(match[1]),
  );
  const large = Option.getOrUndefined(Arr.findFirst(px, (size) => size > 2));
  if (large !== undefined) return `${String(large)}px, use var(--space-*)`;
  if (/\d(?:\.\d+)?pt/u.test(declaration.value)) return "pt, use var(--space-*)";
  return null;
};

const typeOffender = (declaration: Declaration): string | null => {
  if (declaration.property !== "font-size") return null;
  const { value } = declaration;
  const allowed =
    Str.includes(value, "var(--text-") ||
    value === "inherit" ||
    value === "0" ||
    /^-?[\d.]+(?:em|%)$/u.test(value);
  return allowed ? null : "outside the type scale, use var(--text-*) or a relative size";
};

const radiusOffender = (declaration: Declaration): string | null => {
  if (!Str.startsWith(declaration.property, "border-radius")) return null;
  const { value } = declaration;
  const allowed =
    value === "0" || value === "inherit" || value === "50%" || Str.includes(value, "var(--radius");
  return allowed ? null : "outside the radius scale, use var(--radius*)";
};

const reduceOff = new Set(
  Arr.map(
    Arr.filter(
      all,
      (declaration) =>
        declaration.media === "reduce" &&
        (declaration.property === "transition" || declaration.property === "animation") &&
        declaration.value === "none",
    ),
    (declaration) => declaration.selector,
  ),
);

const motionOffender = (declaration: Declaration): string | null => {
  if (declaration.property !== "transition" && declaration.property !== "animation") return null;
  const { value, media, selector } = declaration;
  if (/\ball\b/u.test(value)) return "animate named properties, never all";
  if (value === "none") return media === "reduce" ? null : "none outside the reduce block";
  if (!Str.includes(value, "var(--dur-"))
    return "duration outside the motion scale, use var(--dur-*)";
  if (media === "no-preference") return null;
  return reduceOff.has(selector) ? null : "no reduced-motion fallback for this selector";
};

/**
 * The page's sources. Plain `.ts`, because its markup is a view builder rather
 * than JSX, so a walk for `.tsx` would read none of it.
 */
const pageSources = (): readonly string[] => {
  const walk = (dir: string): readonly string[] =>
    Arr.flatMap(readdirSync(dir, { withFileTypes: true }), (entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return Str.endsWith(entry.name, ".ts") && !Str.endsWith(entry.name, ".test.ts") ? [full] : [];
    });
  return walk(clientDir);
};

/** daisyUI's component classes: the system owns these recipes now. */
const DAISY_COMPONENT =
  /^(?:btn(?:-.+)?|card|toggle|select|input|menu|alert|badge|checkbox|radio|tabs?|modal|drawer|navbar|dropdown|avatar|join|indicator|progress|range|rating|skeleton|stat|steps|swap)$/u;

/**
 * Every class spelling a source carries: the two JSX forms, and the ported
 * view's `attr("class", …)`, whose markup is built rather than written as JSX.
 */
const classStrings = (source: string): readonly string[] => [
  ...Arr.map([...Str.matchAll(source, /className="([^"]*)"/gu)], (match) => match[1] ?? ""),
  ...Arr.map([...Str.matchAll(source, /className=\{`([^`]*)`\}/gu)], (match) => match[1] ?? ""),
  ...Arr.map(
    [...Str.matchAll(source, /attr\(\s*"class"\s*,\s*"([^"]*)"\s*\)/gu)],
    (match) => match[1] ?? "",
  ),
];

const daisyViolations = (files: readonly string[]): readonly string[] =>
  Arr.flatMap(files, (file) => {
    const source = readFileSync(file, "utf8");
    return Arr.flatMap(classStrings(source), (value) =>
      pipe(
        value,
        Str.split(/\s+/u),
        Arr.filter((token) => DAISY_COMPONENT.test(token)),
        Arr.map((token) => `${path.relative(repoRoot, file)}: className "${token}"`),
      ),
    );
  });

/**
 * One grid and one weight: every svg declares the 24 box, and no glyph paints a
 * fill. A box-less svg is drift even when it looks right. The rule is a walk, so
 * the system's glyphs and the ported arm's are held to the same grid.
 */
const glyphViolations = (files: readonly string[]): readonly string[] =>
  Arr.flatMap(files, (file) => {
    const source = readFileSync(file, "utf8");
    const name = path.relative(repoRoot, file);
    const boxes = pipe(
      source,
      Str.matchAll(/<svg\b[^>]*>/gu),
      Arr.fromIterable,
      Arr.filter((tag) => !Str.includes(tag[0], 'viewBox="0 0 24 24"')),
      Arr.map(() => `${name}: <svg> without viewBox="0 0 24 24"`),
    );
    const fills = pipe(
      source,
      Str.matchAll(/\bfill="([^"]*)"/gu),
      Arr.fromIterable,
      Arr.filter((match) => match[1] !== "none"),
      Arr.map((match) => `${name}: fill="${match[1] ?? ""}"`),
    );
    return [...boxes, ...fills];
  });

describe("the design system's source rules", () => {
  it("uses the type scale for every font size", () => {
    expect(violationsOf(all, typeOffender)).toEqual([]);
  });

  it("uses the space scale for every margin, padding, inset, and gap", () => {
    expect(violationsOf(all, spacingOffender)).toEqual([]);
  });

  it("uses the radius scale for every corner", () => {
    expect(violationsOf(all, radiusOffender)).toEqual([]);
  });

  it("keeps every floating card flat", () => {
    // design.md: the sheet is the one elevated surface, because it covers the
    // page. The inspector, the rail, and the open dropdown sit beside or over
    // part of it, so each carries a hairline and no shadow; a glow is drift.
    const card = /^\.mdv-(?:inspector|toc|dropdown__popup|tooltip)$/u;
    const lifted = Arr.filter(
      all,
      (declaration) => declaration.property === "box-shadow" && card.test(declaration.selector),
    );

    expect(Arr.map(lifted, where)).toEqual([]);
  });

  it("makes every motion opt-in or explicitly off when motion is reduced", () => {
    expect(violationsOf(all, motionOffender)).toEqual([]);
  });

  it("draws document controls with the page's stroke glyphs", () => {
    const icons = readFileSync(path.join(clientDir, "view/icons.ts"), "utf8");
    const actions = readFileSync(path.join(clientDir, "view/actions.ts"), "utf8");

    // The icon frame owns fill="none" and stroke; a filled glyph is drift.
    expect(icons).not.toContain('fill: "currentColor"');
    expect(actions).toContain('from "./icons.ts"');
  });

  it("holds the page's glyphs to the one stroke grid", () => {
    // The page builds its glyphs from `view/icons.ts`, so the frame is declared
    // once — and no other page source may write an `<svg>` of its own. The
    // diagram sanitiser is the one allowed list, not a drawing.
    const icons = readFileSync(path.join(clientDir, "view/icons.ts"), "utf8");
    expect(icons).toContain('viewBox: "0 0 24 24"');
    expect(icons).toContain('fill: "none"');

    const files = Arr.filter(
      pageSources(),
      (file) => !Str.includes(file, `${path.sep}diagram${path.sep}`),
    );
    expect(files.length).toBeGreaterThan(3);
    expect(glyphViolations(files)).toEqual([]);
  });

  it("reports a glyph off the grid and passes one on it", () => {
    const dir = mkdtempSync(join(tmpdir(), "mdv-glyph-"));
    const boxed = join(dir, "boxed.ts");
    const loose = join(dir, "loose.ts");
    writeFileSync(boxed, '<svg viewBox="0 0 24 24" fill="none"><path d="M0 0" /></svg>');
    writeFileSync(loose, '<svg fill="none"><path d="M0 0" /></svg>');

    try {
      expect(glyphViolations([boxed])).toEqual([]);
      expect(glyphViolations([loose])).toHaveLength(1);
      expect(glyphViolations([loose])[0]).toContain("loose.ts");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("builds controls from the system primitives, not daisyUI components", () => {
    const files = pageSources();
    // The page writes its classes with `attr("class", …)`, so the walk reads the
    // built markup; an empty walk would pass without looking at anything.
    expect(files.length).toBeGreaterThan(10);
    expect(daisyViolations(files)).toEqual([]);
  });

  it("reads a class written with attr, not only a JSX className", () => {
    // The port's markup is built, so its class spelling is an attribute call.
    expect(classStrings('h.div.attr("class", "btn mdv-toolbar")')).toEqual(["btn mdv-toolbar"]);
    expect(classStrings('<div className="btn" />')).toEqual(["btn"]);

    const dir = mkdtempSync(join(tmpdir(), "mdv-class-"));
    const ported = join(dir, "ported.ts");
    writeFileSync(ported, 'h.div.attr("class", "btn mdv-toolbar")');

    try {
      expect(daisyViolations([ported])).toEqual([
        `${path.relative(repoRoot, ported)}: className "btn"`,
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("paints one focus ring from the focus token", () => {
    const rings = Arr.filter(
      all,
      (declaration) =>
        Str.startsWith(declaration.property, "outline") &&
        Str.includes(declaration.value, "var(--focus-ring)"),
    );
    expect(rings.length).toBeGreaterThan(0);
    expect(
      Arr.some(rings, (declaration) => Str.includes(declaration.selector, ":focus-visible")),
    ).toBe(true);
  });

  it("sets code in the mono stack at a relative size", () => {
    const declarationsOf = (selector: string) =>
      Arr.filter(all, (declaration) => declaration.selector === selector);
    const fence = declarationsOf(".preview-body pre");
    const code = declarationsOf(".preview-body pre code");
    const inline = declarationsOf(".preview-body code:not(pre code)");

    expect(
      Arr.some(
        fence,
        (d) => d.property === "padding" && d.value === "var(--space-3) var(--space-4)",
      ),
    ).toBe(true);
    expect(
      Arr.some(
        fence,
        (d) => d.property === "border-radius" && Str.includes(d.value, "var(--radius)"),
      ),
    ).toBe(true);
    expect(
      Arr.some(
        code,
        (d) => d.property === "font-family" && Str.includes(d.value, "var(--font-mono)"),
      ),
    ).toBe(true);
    expect(Arr.some(code, (d) => d.property === "font-size" && /^[\d.]+em$/u.test(d.value))).toBe(
      true,
    );
    expect(Arr.some(code, (d) => d.property === "line-height" && d.value === "1.5")).toBe(true);
    expect(
      Arr.some(
        inline,
        (d) => d.property === "border-radius" && Str.includes(d.value, "var(--radius-sm)"),
      ),
    ).toBe(true);
  });

  it("hides the skip link by paint, never by position", () => {
    const link = Arr.filter(all, (declaration) => declaration.selector === ".mdv-skip-link");
    const focused = Arr.filter(
      all,
      (declaration) => declaration.selector === ".mdv-skip-link:focus-visible",
    );

    // A scroll bounce reveals anything parked above the sticky bar, so the box
    // must paint nothing at all, not merely sit out of sight.
    expect(Arr.some(link, (d) => d.property === "opacity" && d.value === "0")).toBe(true);
    expect(
      Arr.some(link, (d) => d.property === "clip-path" && d.value === "inset(50%)"),
      "the clipped box is the second guard on the same paint",
    ).toBe(true);
    expect(
      Arr.some(focused, (d) => d.property === "opacity" && d.value === "1"),
      "the focused link must paint its 44px target and its ring",
    ).toBe(true);
    expect(Arr.some(focused, (d) => d.property === "clip-path" && d.value === "none")).toBe(true);
  });

  it("keeps the hit target at 44px", () => {
    const target = Option.getOrUndefined(
      Arr.findFirst(all, (declaration) => declaration.property === "--hit-target"),
    );
    expect(target?.value).toBeDefined();
    const rem = Number.parseFloat(target?.value ?? "0");
    expect(rem * 16).toBeGreaterThanOrEqual(44);
  });
});
