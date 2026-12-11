// @effect-diagnostics asyncFunction:off
/**
 * Builds the brand assets from the app's own palette.
 *
 *   bun run brand:build                # every asset
 *   bun run brand:build --check        # compare the committed SVGs, no browser
 *   bun run brand:build hero card      # one asset at a time
 *
 * The mark is the product in one tile: a document split on the diagonal, the
 * same cut the README GIF uses. Ink fills the top-left of the seam and paper the
 * bottom-right, and the text lines invert across it, so one tile reads as one
 * page seen twice. Blue is not identity here; the accent stays inside the page.
 *
 * Every colour is read from `packages/app/src/client/daisyui.css`, so a palette
 * change moves the brand with it. The SVGs are pure text and `--check` proves
 * they match this file. The PNGs need `bunx playwright install chromium`.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { chromium, type Browser } from "@playwright/test";

import { repo, startPreview } from "./preview-server.ts";

const THEME_SOURCE = resolve(repo, "packages/app/src/client/daisyui.css");
const OUT_DIR = resolve(repo, "docs/assets/brand");

/** One theme's roles, as declared in daisyui.css. */
interface Roles {
  readonly base100: string;
  readonly base200: string;
  readonly base300: string;
  readonly content: string;
  readonly secondary: string;
}

const readRoles = (css: string, name: string): Roles => {
  const block = new RegExp(`name: "${name}";([\\s\\S]*?)\\n\\}`, "u").exec(css)?.[1];
  if (block === undefined) throw new Error(`theme ${name} not found in daisyui.css`);

  const role = (key: string): string => {
    const value = new RegExp(`--color-${key}:\\s*([^;]+);`, "u").exec(block)?.[1];
    if (value === undefined) throw new Error(`theme ${name} has no --color-${key}`);
    return value.trim();
  };

  return {
    base100: role("base-100"),
    base200: role("base-200"),
    base300: role("base-300"),
    content: role("base-content"),
    secondary: role("secondary"),
  };
};

const readPalette = (): { readonly light: Roles; readonly dark: Roles } => {
  const css = readFileSync(THEME_SOURCE, "utf8");
  return { light: readRoles(css, "mdv-light"), dark: readRoles(css, "mdv-dark") };
};

/** The app's own stacks, so the brand sets the same text as the page. */
const SANS = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, "Cascadia Mono", monospace';

/* -------------------------------------------------------------------------- */
/* Mark                                                                        */
/* -------------------------------------------------------------------------- */

const MARK = 96;
const MARK_RADIUS = 20;
const LINE_HEIGHT = 6;
const LINE_INSET = 18;
const MARK_LINES: readonly { readonly y: number; readonly width: number }[] = [
  { y: 18, width: 60 },
  { y: 36, width: 42 },
  { y: 54, width: 54 },
  { y: 72, width: 34 },
];

/**
 * The mark: one document, cut on the diagonal, the same cut the README GIF
 * uses. Ink fills the top-left of the seam and paper the bottom-right, and the
 * text lines invert across the seam, so one tile reads as one page seen twice.
 * The tile is self-contained, so one file works on a light and a dark surface.
 * Blue is not identity: the accent stays on links and focus, inside the page.
 */
const markBody = (palette: { readonly light: Roles }): string => {
  const lines = MARK_LINES.map(
    ({ y, width }) =>
      `<rect x="${String(LINE_INSET)}" y="${String(y)}" width="${String(width)}" height="${String(LINE_HEIGHT)}" rx="${String(LINE_HEIGHT / 2)}"/>`,
  ).join("\n      ");

  return `<defs>
    <clipPath id="mdv-tile">
      <rect width="${String(MARK)}" height="${String(MARK)}" rx="${String(MARK_RADIUS)}"/>
    </clipPath>
    <clipPath id="mdv-ink-half">
      <polygon points="0,0 ${String(MARK)},0 0,${String(MARK)}"/>
    </clipPath>
    <clipPath id="mdv-paper-half">
      <polygon points="${String(MARK)},0 ${String(MARK)},${String(MARK)} 0,${String(MARK)}"/>
    </clipPath>
  </defs>
  <g clip-path="url(#mdv-tile)">
    <rect width="${String(MARK)}" height="${String(MARK)}" fill="${palette.light.content}"/>
    <g clip-path="url(#mdv-paper-half)">
      <rect width="${String(MARK)}" height="${String(MARK)}" fill="${palette.light.base200}"/>
    </g>
    <g fill="${palette.light.base100}" clip-path="url(#mdv-ink-half)">
      ${lines}
    </g>
    <g fill="${palette.light.content}" clip-path="url(#mdv-paper-half)">
      ${lines}
    </g>
  </g>
  <rect x="0.5" y="0.5" width="${String(MARK - 1)}" height="${String(MARK - 1)}" rx="${String(MARK_RADIUS)}" fill="none" stroke="${palette.light.base300}" stroke-width="1"/>`;
};

/** The mark, ink and paper, on its own tile. Reads on a light and a dark page. */
const markSvg = (palette: { readonly light: Roles }): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(MARK)} ${String(MARK)}" width="${String(MARK)}" height="${String(MARK)}" role="img" aria-label="mdv">
  <title>mdv</title>
  ${markBody(palette)}
</svg>
`;

/* -------------------------------------------------------------------------- */
/* Wordmark                                                                    */
/* -------------------------------------------------------------------------- */

/** Monoline geometry. One radius sets the counters; the rest are proportions. */
const RADIUS = 13.5;
const BASELINE = 52;
/** Top of the x-height. The `d` bowl and the `m` shoulders must reach it. */
const X_HEIGHT = 25;
const PAD = 2;

interface WordmarkGeometry {
  /** Vertical radius of an `m` shoulder. Equal to `RADIUS` is a semicircle. */
  readonly archRise: number;
  /** Top of the `d` stem. Lower is a taller `d`. */
  readonly ascender: number;
  /** Stroke weight. */
  readonly stem: number;
  /** Ink gap between one letter and the next. */
  readonly inkGap: number;
  /** Half-width of the `v`, in shoulder radii. */
  readonly vSpan: number;
  /** The `v` join. A round join softens the bottom point. */
  readonly vJoin: "round" | "bevel";
  /**
   * Where the `d` stem sits, in stroke widths. `0` lets the bowl and the stem
   * share one outer contour, which is the smooth join. A positive value pulls
   * the stem clear of the bowl and breaks the `d`.
   */
  readonly bowlOffset: number;
}

/**
 * The geometry that ships: flat shoulders, a light 6.25 stroke, and 5.5 units
 * of ink between letters. A shoulder springs from `X_HEIGHT + archRise` so its
 * top lands on the same line as the `d` bowl.
 */
const WORDMARK: WordmarkGeometry = {
  archRise: 11,
  ascender: 11,
  stem: 6.25,
  inkGap: 5.5,
  vSpan: 1,
  vJoin: "round",
  bowlOffset: 0,
};

/** A letter's centreline runs from `x` and advances `advance`. */
interface Letter {
  readonly x: number;
  readonly advance: number;
}

interface WordmarkLayout {
  readonly strokes: ReadonlyArray<{ readonly path: string; readonly join: "round" | "bevel" }>;
  readonly inkLeft: number;
  readonly inkTop: number;
  readonly inkWidth: number;
  readonly inkHeight: number;
  readonly stem: number;
}

const wordmarkLayout = (geometry: WordmarkGeometry): WordmarkLayout => {
  const half = geometry.stem / 2;
  const m: Letter = { x: 0, advance: 4 * RADIUS };
  const bowl = geometry.bowlOffset * geometry.stem;
  const d: Letter = {
    x: m.x + m.advance + geometry.inkGap + geometry.stem,
    advance: 2 * RADIUS + bowl,
  };
  const v: Letter = {
    x: d.x + d.advance + geometry.inkGap + geometry.stem,
    advance: 2 * RADIUS * geometry.vSpan,
  };

  const spring = X_HEIGHT + geometry.archRise;
  const arch = (x: number): string =>
    `M${String(x)} ${String(BASELINE)} V${String(spring)} a${String(RADIUS)} ${String(geometry.archRise)} 0 0 1 ${String(2 * RADIUS)} 0 V${String(BASELINE)}`;
  const bowlX = d.x + RADIUS;
  const bowlY = (X_HEIGHT + BASELINE) / 2;
  const vTop = (x: number): string => {
    // A round join adds half a stroke below its vertex, so the vertex rises by
    // that much and the letter's lowest ink sits on the baseline.
    const vertex = BASELINE - half;
    return `M${String(x)} ${String(X_HEIGHT)} L${String(x + RADIUS * geometry.vSpan)} ${String(vertex)} L${String(x + 2 * RADIUS * geometry.vSpan)} ${String(X_HEIGHT)}`;
  };

  return {
    strokes: [
      { path: arch(m.x), join: "round" },
      { path: arch(m.x + 2 * RADIUS), join: "round" },
      {
        path: `M${String(bowlX + RADIUS)} ${String(bowlY)} a${String(RADIUS)} ${String(RADIUS)} 0 1 0 ${String(-2 * RADIUS)} 0 a${String(RADIUS)} ${String(RADIUS)} 0 1 0 ${String(2 * RADIUS)} 0`,
        join: "round",
      },
      {
        path: `M${String(d.x + 2 * RADIUS + bowl)} ${String(geometry.ascender)} V${String(BASELINE)}`,
        join: "round",
      },
      { path: vTop(v.x), join: geometry.vJoin },
    ],
    inkLeft: -half,
    inkTop: geometry.ascender - half,
    inkWidth: v.x + v.advance + 2 * half,
    inkHeight: BASELINE - geometry.ascender + geometry.stem,
    stem: geometry.stem,
  };
};

const wordmarkGroup = (layout: WordmarkLayout): string =>
  layout.strokes
    .map(
      (stroke) =>
        `<path d="${stroke.path}" fill="none" stroke="currentColor" stroke-width="${String(layout.stem)}" stroke-linecap="butt" stroke-linejoin="${stroke.join}"/>`,
    )
    .join("\n    ");

const wordmarkViewBox = (layout: WordmarkLayout): string =>
  `${String(layout.inkLeft - PAD)} ${String(layout.inkTop - PAD)} ${String(layout.inkWidth + 2 * PAD)} ${String(layout.inkHeight + 2 * PAD)}`;

/** Wordmark alone, with its ink baked in; an `<img>` cannot inherit a colour. */
const wordmarkSvg = (ink: string, geometry: WordmarkGeometry = WORDMARK): string => {
  const layout = wordmarkLayout(geometry);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${wordmarkViewBox(layout)}" width="${String(layout.inkWidth + 2 * PAD)}" height="${String(layout.inkHeight + 2 * PAD)}" role="img" aria-label="mdv">
  <title>mdv</title>
  <g color="${ink}">
    ${wordmarkGroup(layout)}
  </g>
</svg>
`;
};

/** Mark and wordmark on one line, for a header or a slide. */
const lockupSvg = (
  palette: { readonly light: Roles; readonly dark: Roles },
  ink: string,
  geometry: WordmarkGeometry = WORDMARK,
): string => {
  const layout = wordmarkLayout(geometry);
  const gap = 26;
  const width = MARK + gap + layout.inkWidth;
  const wordmark = `<g transform="translate(${String(MARK + gap - layout.inkLeft)} ${String((MARK - layout.inkHeight) / 2 - layout.inkTop)})" color="${ink}">
    ${wordmarkGroup(layout)}
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(width)} ${String(MARK)}" width="${String(width)}" height="${String(MARK)}" role="img" aria-label="mdv">
  <title>mdv</title>
  <g>${markBody(palette)}</g>
  ${wordmark}
</svg>
`;
};

/* -------------------------------------------------------------------------- */
/* Raster                                                                      */
/* -------------------------------------------------------------------------- */

const renderPng = async (
  browser: Browser,
  html: string,
  size: { readonly width: number; readonly height: number; readonly scale: number },
  path: string,
): Promise<void> => {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: size.scale,
  });
  const page = await context.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.screenshot({ path, omitBackground: true });
  await context.close();
};

/** The page's base style for a captured image: no margin, no scrollbars. */
const pageCss = (): string => `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: transparent; }
  body { font-family: ${SANS}; -webkit-font-smoothing: antialiased; }
`;

/**
 * One screen of the real page, at 2×, as a data URI for the hero banner. The
 * fixture is copied under a plain name, so the toolbar shows a document title
 * rather than a fixture path.
 */
const captureApp = async (browser: Browser): Promise<string> => {
  const source = process.env.MDV_HERO_DOC ?? resolve(repo, "fixtures/brand-page.md");
  const work = mkdtempSync(join(tmpdir(), "mdv-hero-"));
  const document = join(work, "writing-a-reader.md");
  writeFileSync(document, readFileSync(source, "utf8"));
  const server = await startPreview(document);
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 2,
      colorScheme: "light",
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    await page.goto(server.url);
    await page.waitForSelector("[data-block-id]");
    await page.evaluate(async () => {
      await document.fonts.ready;
      document.documentElement.style.scrollBehavior = "auto";
    });
    const png = await page.screenshot({ animations: "disabled" });
    await context.close();
    return `data:image/png;base64,${png.toString("base64")}`;
  } finally {
    await server.stop();
    rmSync(work, { recursive: true, force: true });
  }
};

/* -------------------------------------------------------------------------- */
/* Hero banner                                                                 */
/* -------------------------------------------------------------------------- */

const HERO = { width: 1200, height: 400, scale: 2 } as const;

const heroHtml = (
  palette: { readonly light: Roles; readonly dark: Roles },
  app: string,
): string => `<!doctype html>
<html><head><meta charset="utf-8"><style>
${pageCss()}
  .panel {
    width: ${String(HERO.width)}px; height: ${String(HERO.height)}px;
    border-radius: 20px; border: 1px solid ${palette.light.base300};
    background: ${palette.light.base100};
    display: grid; grid-template-columns: 468px 1fr;
    overflow: hidden;
  }
  .left {
    display: flex; flex-direction: column; justify-content: center;
    gap: 18px; padding-left: 52px; padding-right: 12px;
    color: ${palette.light.content};
  }
  .brand { width: 236px; height: 88px; }
  .tagline {
    margin: 0; font-size: 30px; line-height: 1.16;
    font-weight: 600; letter-spacing: -0.021em; max-width: 360px;
  }
  .detail { margin: 0; font-size: 15px; line-height: 1.5; color: ${palette.light.secondary}; max-width: 350px; }
  .chips {
    margin-top: 2px; font-family: ${MONO}; font-size: 11px;
    letter-spacing: 0.04em; color: ${palette.light.secondary};
  }
  .shot { position: relative; overflow: hidden; padding-top: 34px; }
  .shot img {
    display: block; width: 820px; height: 520px; object-fit: cover; object-position: top left;
    border-radius: 12px 0 0 0; border: 1px solid ${palette.light.base300}; border-right: 0; border-bottom: 0;
  }
</style></head>
<body><div class="panel">
  <div class="left">
    <img class="brand" src="data:image/svg+xml;base64,${Buffer.from(lockupSvg(palette, palette.light.content)).toString("base64")}" alt="mdv">
    <p class="tagline">Markdown preview for Neovim and Vim.</p>
    <p class="detail">The editor writes the buffer over a local socket. A page on a loopback port renders it. The text never leaves the machine.</p>
    <div class="chips">any editor &rarr; local socket &rarr; page</div>
  </div>
  <div class="shot"><img src="${app}" alt=""></div>
</div></body></html>`;

/* -------------------------------------------------------------------------- */
/* Social card                                                                 */
/* -------------------------------------------------------------------------- */

const CARD = { width: 1280, height: 640, scale: 1 } as const;

const cardHtml = (palette: { readonly light: Roles }): string => `<!doctype html>
<html><head><meta charset="utf-8"><style>
${pageCss()}
  .card {
    width: ${String(CARD.width)}px; height: ${String(CARD.height)}px;
    background: ${palette.light.base100}; color: ${palette.light.content};
    display: flex; align-items: center; justify-content: space-between;
    padding: 0 88px; position: relative; overflow: hidden;
  }
  .text { position: relative; max-width: 700px; display: flex; flex-direction: column; gap: 26px; }
  .brand { width: 260px; height: 96px; }
  .tagline { margin: 0; font-size: 40px; line-height: 1.12; font-weight: 600; letter-spacing: -0.024em; }
  .claims { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; }
  .claims li { font-size: 17px; line-height: 1.45; color: ${palette.light.secondary}; }
  .claims b { color: ${palette.light.content}; font-weight: 500; }
  .mark { position: relative; width: 236px; height: 236px; }
  .foot {
    position: absolute; left: 88px; bottom: 40px; font-family: ${MONO};
    font-size: 12px; letter-spacing: 0.05em; color: ${palette.light.secondary};
  }
</style></head>
<body><div class="card">
  <div class="text">
    <img class="brand" src="data:image/svg+xml;base64,${Buffer.from(wordmarkSvg(palette.light.content)).toString("base64")}" alt="mdv">
    <p class="tagline">Markdown preview for Neovim and Vim.</p>
    <ul class="claims">
      <li><b>One loopback port.</b> Nothing leaves the machine.</li>
      <li><b>Only changed blocks repaint.</b> 49&nbsp;ms p95 in a 1&nbsp;MB document.</li>
      <li><b>47 languages, 11 diagram types, math, PDF and HTML export.</b></li>
    </ul>
  </div>
  <img class="mark" src="data:image/svg+xml;base64,${Buffer.from(markSvg(palette)).toString("base64")}" alt="">
  <div class="foot">github.com/felixnorden/mdv</div>
</div></body></html>`;

/* -------------------------------------------------------------------------- */
/* Entry                                                                       */
/* -------------------------------------------------------------------------- */

/** The page's tab icon: Vite copies this directory into `dist/client`. */
const FAVICON = resolve(repo, "packages/app/src/client/public/favicon.svg");

const TARGETS = ["mark", "wordmark", "lockup", "favicon", "hero", "card"] as const;
type Target = (typeof TARGETS)[number];

const assetPath = (name: string, extension: string): string =>
  join(OUT_DIR, `${name}.${extension}`);

const write = (path: string, contents: string | Buffer): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
  console.log(`wrote ${path.slice(repo.length + 1)}`);
};

/** `--check` proves the committed SVGs still match this file. */
const checkSvg = (path: string, expected: string): boolean => {
  let actual: string;
  try {
    actual = readFileSync(path, "utf8");
  } catch {
    console.error(`missing ${path.slice(repo.length + 1)}`);
    return false;
  }
  if (actual === expected) return true;
  console.error(`stale ${path.slice(repo.length + 1)}: run bun run brand:build`);
  return false;
};

const parseTargets = (args: readonly string[]): readonly Target[] => {
  const named = args.filter((arg) => !arg.startsWith("-"));
  if (named.length === 0) return TARGETS;
  return named.map((name) => {
    if (!TARGETS.includes(name as Target)) {
      throw new Error(`unknown target ${name}; use one of ${TARGETS.join(", ")}`);
    }
    return name as Target;
  });
};

const main = async (): Promise<void> => {
  const args = process.argv.slice(2);
  const targets = parseTargets(args);
  const palette = readPalette();
  /* One row per file. The tab icon is generated here, not copied, so it cannot drift. */
  const svgs: ReadonlyArray<{
    readonly target: Target;
    readonly file: string;
    readonly svg: string;
  }> = [
    { target: "mark", file: assetPath("mark", "svg"), svg: markSvg(palette) },
    {
      target: "wordmark",
      file: assetPath("wordmark", "svg"),
      svg: wordmarkSvg(palette.light.content),
    },
    {
      target: "wordmark",
      file: assetPath("wordmark-inverse", "svg"),
      svg: wordmarkSvg(palette.dark.content),
    },
    {
      target: "lockup",
      file: assetPath("lockup", "svg"),
      svg: lockupSvg(palette, palette.light.content),
    },
    {
      target: "lockup",
      file: assetPath("lockup-inverse", "svg"),
      svg: lockupSvg(palette, palette.dark.content),
    },
    { target: "favicon", file: FAVICON, svg: markSvg(palette) },
  ];

  let ok = true;
  for (const { target, file, svg } of svgs) {
    if (!targets.includes(target)) continue;
    if (args.includes("--check")) ok = checkSvg(file, svg) && ok;
    else write(file, svg);
  }

  const raster = targets.filter((name) => name === "hero" || name === "card");
  if (raster.length === 0) {
    if (!ok) process.exitCode = 1;
    return;
  }
  if (args.includes("--check")) {
    console.log(`--check covers the SVGs only; ${raster.join(" and ")} need a browser`);
    if (!ok) process.exitCode = 1;
    return;
  }

  const browser = await chromium.launch();
  try {
    if (targets.includes("hero")) {
      const app = await captureApp(browser);
      await renderPng(browser, heroHtml(palette, app), HERO, assetPath("hero-banner", "png"));
      console.log(`wrote ${assetPath("hero-banner", "png").slice(repo.length + 1)}`);
    }
    if (targets.includes("card")) {
      await renderPng(browser, cardHtml(palette), CARD, assetPath("social-card", "png"));
      console.log(`wrote ${assetPath("social-card", "png").slice(repo.length + 1)}`);
    }
  } finally {
    await browser.close();
  }
  if (!ok) process.exitCode = 1;
};

await main();
