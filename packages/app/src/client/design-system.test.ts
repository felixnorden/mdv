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
  css.replace(/\/\*[\s\S]*?\*\//gu, (comment) => comment.replace(/[^\n]/gu, " "));

const mediaOf = (prelude: string, inherited: string): string => {
  if (!/^@media/iu.test(prelude)) return inherited;
  if (prelude.includes("no-preference")) return "no-preference";
  if (prelude.includes("reduce")) return "reduce";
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
    const text = buffer.trim();
    buffer = "";
    if (text === "") return;
    const colon = text.indexOf(":");
    if (colon <= 0) return;
    const rule = ruleAt();
    if (rule === null) return;
    found.push({
      property: text.slice(0, colon).trim().toLowerCase(),
      value: text.slice(colon + 1).trim(),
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
    if (buffer.trim() === "" && char.trim() !== "") bufferLine = line;
    if (char === "{") {
      const prelude = buffer.trim().replace(/\s+/gu, " ");
      buffer = "";
      const parent = stack[stack.length - 1];
      stack.push({
        prelude,
        media: mediaOf(prelude, parent?.media ?? "none"),
        rule: !prelude.startsWith("@"),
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
  declarationsToCheck.flatMap((declaration) => {
    const reason = offenders(declaration);
    return reason === null ? [] : [`${where(declaration)} — ${reason}`];
  });

const SPACING = /^(?:margin|padding|inset|gap)(?:-(?:block|inline))?(?:-(?:start|end))?$/u;

const spacingOffender = (declaration: Declaration): string | null => {
  if (!SPACING.test(declaration.property)) return null;
  if (/\d(?:\.\d+)?rem/u.test(declaration.value)) return "raw rem, use var(--space-*)";
  const px = [...declaration.value.matchAll(/([\d.]+)px/gu)].map((match) => Number(match[1]));
  const large = px.find((size) => size > 2);
  if (large !== undefined) return `${String(large)}px, use var(--space-*)`;
  if (/\d(?:\.\d+)?pt/u.test(declaration.value)) return "pt, use var(--space-*)";
  return null;
};

const typeOffender = (declaration: Declaration): string | null => {
  if (declaration.property !== "font-size") return null;
  const { value } = declaration;
  const allowed =
    value.includes("var(--text-") ||
    value === "inherit" ||
    value === "0" ||
    /^-?[\d.]+(?:em|%)$/u.test(value);
  return allowed ? null : "outside the type scale, use var(--text-*) or a relative size";
};

const radiusOffender = (declaration: Declaration): string | null => {
  if (!declaration.property.startsWith("border-radius")) return null;
  const { value } = declaration;
  const allowed =
    value === "0" || value === "inherit" || value === "50%" || value.includes("var(--radius");
  return allowed ? null : "outside the radius scale, use var(--radius*)";
};

const reduceOff = new Set(
  all
    .filter(
      (declaration) =>
        declaration.media === "reduce" &&
        (declaration.property === "transition" || declaration.property === "animation") &&
        declaration.value === "none",
    )
    .map((declaration) => declaration.selector),
);

const motionOffender = (declaration: Declaration): string | null => {
  if (declaration.property !== "transition" && declaration.property !== "animation") return null;
  const { value, media, selector } = declaration;
  if (/\ball\b/u.test(value)) return "animate named properties, never all";
  if (value === "none") return media === "reduce" ? null : "none outside the reduce block";
  if (!value.includes("var(--dur-")) return "duration outside the motion scale, use var(--dur-*)";
  if (media === "no-preference") return null;
  return reduceOff.has(selector) ? null : "no reduced-motion fallback for this selector";
};

const clientTsx = (): readonly string[] => {
  const walk = (dir: string): readonly string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return entry.name.endsWith(".tsx") && !entry.name.endsWith(".test.tsx") ? [full] : [];
    });
  return walk(clientDir);
};

/**
 * The ported arm's sources. Plain `.ts`, because its markup is a view builder
 * rather than JSX, so the walks above would read none of it.
 */
const clientEffectSources = (): readonly string[] => {
  const walk = (dir: string): readonly string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return walk(full);
      return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [full] : [];
    });
  return walk(path.join(clientDir, "effect"));
};

/** daisyUI's component classes: the system owns these recipes now. */
const DAISY_COMPONENT =
  /^(?:btn(?:-.+)?|card|toggle|select|input|menu|alert|badge|checkbox|radio|tabs?|modal|drawer|navbar|dropdown|avatar|join|indicator|progress|range|rating|skeleton|stat|steps|swap)$/u;

/**
 * Every class spelling a source carries: the two JSX forms, and the ported
 * view's `attr("class", …)`, whose markup is built rather than written as JSX.
 */
const classStrings = (source: string): readonly string[] => [
  ...[...source.matchAll(/className="([^"]*)"/gu)].map((match) => match[1] ?? ""),
  ...[...source.matchAll(/className=\{`([^`]*)`\}/gu)].map((match) => match[1] ?? ""),
  ...[...source.matchAll(/attr\(\s*"class"\s*,\s*"([^"]*)"\s*\)/gu)].map((match) => match[1] ?? ""),
];

const daisyViolations = (files: readonly string[]): readonly string[] =>
  files.flatMap((file) => {
    const source = readFileSync(file, "utf8");
    return classStrings(source).flatMap((value) =>
      value
        .split(/\s+/u)
        .filter((token) => DAISY_COMPONENT.test(token))
        .map((token) => `${path.relative(repoRoot, file)}: className "${token}"`),
    );
  });

/**
 * One grid and one weight: every svg declares the 24 box, and no glyph paints a
 * fill. A box-less svg is drift even when it looks right. The rule is a walk, so
 * the system's glyphs and the ported arm's are held to the same grid.
 */
const glyphViolations = (files: readonly string[]): readonly string[] =>
  files.flatMap((file) => {
    const source = readFileSync(file, "utf8");
    const name = path.relative(repoRoot, file);
    const boxes = [...source.matchAll(/<svg\b[^>]*>/gu)]
      .filter((tag) => !tag[0].includes('viewBox="0 0 24 24"'))
      .map(() => `${name}: <svg> without viewBox="0 0 24 24"`);
    const fills = [...source.matchAll(/\bfill="([^"]*)"/gu)]
      .filter((match) => match[1] !== "none")
      .map((match) => `${name}: fill="${match[1] ?? ""}"`);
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
    const lifted = all.filter(
      (declaration) => declaration.property === "box-shadow" && card.test(declaration.selector),
    );

    expect(lifted.map(where)).toEqual([]);
  });

  it("makes every motion opt-in or explicitly off when motion is reduced", () => {
    expect(violationsOf(all, motionOffender)).toEqual([]);
  });

  it("draws document controls with the system's stroke glyphs", () => {
    const source = readFileSync(path.join(clientDir, "blocks.tsx"), "utf8");

    // The icon frame owns fill="none" and stroke; a filled glyph is drift.
    expect(source).not.toContain('fill="currentColor"');
    expect(source).toContain('from "./system/icons.tsx"');
  });

  it("draws every system glyph on the one stroke grid", () => {
    const systemDir = path.join(clientDir, "system");
    const files = readdirSync(systemDir)
      .filter((name) => name.endsWith(".tsx") && !name.endsWith(".test.tsx"))
      .map((name) => path.join(systemDir, name));

    expect(files.length).toBeGreaterThan(3);
    expect(glyphViolations(files)).toEqual([]);
  });

  it("holds the ported arm's glyphs to the same grid", () => {
    const files = clientEffectSources();

    // The port writes markup, so the rule has to walk it; an empty walk would
    // pass this test without looking at anything.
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
    const files = clientTsx();
    expect(files.length).toBeGreaterThan(10);
    // The port writes its classes with `attr("class", …)`, so one walk covers
    // both arms and nothing that passed before stops being checked.
    expect(daisyViolations([...files, ...clientEffectSources()])).toEqual([]);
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
    const rings = all.filter(
      (declaration) =>
        declaration.property.startsWith("outline") &&
        declaration.value.includes("var(--focus-ring)"),
    );
    expect(rings.length).toBeGreaterThan(0);
    expect(rings.some((declaration) => declaration.selector.includes(":focus-visible"))).toBe(true);
  });

  it("sets code in the mono stack at a relative size", () => {
    const declarationsOf = (selector: string) =>
      all.filter((declaration) => declaration.selector === selector);
    const fence = declarationsOf(".preview-body pre");
    const code = declarationsOf(".preview-body pre code");
    const inline = declarationsOf(".preview-body code:not(pre code)");

    expect(
      fence.some((d) => d.property === "padding" && d.value === "var(--space-3) var(--space-4)"),
    ).toBe(true);
    expect(
      fence.some((d) => d.property === "border-radius" && d.value.includes("var(--radius)")),
    ).toBe(true);
    expect(
      code.some((d) => d.property === "font-family" && d.value.includes("var(--font-mono)")),
    ).toBe(true);
    expect(code.some((d) => d.property === "font-size" && /^[\d.]+em$/u.test(d.value))).toBe(true);
    expect(code.some((d) => d.property === "line-height" && d.value === "1.5")).toBe(true);
    expect(
      inline.some((d) => d.property === "border-radius" && d.value.includes("var(--radius-sm)")),
    ).toBe(true);
  });

  it("hides the skip link by paint, never by position", () => {
    const link = all.filter((declaration) => declaration.selector === ".mdv-skip-link");
    const focused = all.filter(
      (declaration) => declaration.selector === ".mdv-skip-link:focus-visible",
    );

    // A scroll bounce reveals anything parked above the sticky bar, so the box
    // must paint nothing at all, not merely sit out of sight.
    expect(link.some((d) => d.property === "opacity" && d.value === "0")).toBe(true);
    expect(
      link.some((d) => d.property === "clip-path" && d.value === "inset(50%)"),
      "the clipped box is the second guard on the same paint",
    ).toBe(true);
    expect(
      focused.some((d) => d.property === "opacity" && d.value === "1"),
      "the focused link must paint its 44px target and its ring",
    ).toBe(true);
    expect(focused.some((d) => d.property === "clip-path" && d.value === "none")).toBe(true);
  });

  it("keeps the hit target at 44px", () => {
    const target = all.find((declaration) => declaration.property === "--hit-target");
    expect(target?.value).toBeDefined();
    const rem = Number.parseFloat(target?.value ?? "0");
    expect(rem * 16).toBeGreaterThanOrEqual(44);
  });
});
