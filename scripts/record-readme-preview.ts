// @effect-diagnostics asyncFunction:off
/**
 * Records the README banner: the README rendered by the preview page in light
 * and dark mode, split on the diagonal from the top-right to the bottom-left
 * corner, and scrolled from its first paragraph to the "Commands" heading.
 *
 *   bun run banner:record
 *
 * Writes `docs/assets/readme-preview.gif`. The banner image block is removed
 * from the recorded copy, so the GIF never shows itself. Re-run after the
 * README's opening sections change.
 *
 * `MDV_SCROLL_TO` picks the last heading, `MDV_GIF_WIDTH`, `MDV_GIF_COLORS`,
 * and `MDV_GIF_DITHER` tune the encode, and `MDV_KEEP_FRAMES=1` keeps the PNG
 * sequences for a re-encode.
 *
 * Needs `bunx playwright install chromium`, `ffmpeg`, and ImageMagick
 * (`magick`) on PATH.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, type Browser, type Page } from "@playwright/test";

const here = fileURLToPath(new URL(".", import.meta.url));
const repo = resolve(here, "..");
const readmePath = resolve(repo, "README.md");
const outPath = resolve(repo, "docs/assets/readme-preview.gif");

/** 1280×760 at 2× keeps the text crisp before the GIF's own downscale. */
const VIEWPORT = { width: 1280, height: 760 } as const;
const SCALE = 2;
const FPS = 12;
const HOLD_FRAMES = 10;
const SCROLL_FRAMES = 78;

/** The last heading the scroll reaches, so the loop never runs to the footer. */
const SCROLL_TO_ID = process.env.MDV_SCROLL_TO ?? "commands";
const GIF_WIDTH = Number(process.env.MDV_GIF_WIDTH ?? 900);
const GIF_COLORS = Number(process.env.MDV_GIF_COLORS ?? 96);
const GIF_DITHER = process.env.MDV_GIF_DITHER ?? "floyd_steinberg";
const KEEP_FRAMES = process.env.MDV_KEEP_FRAMES === "1";

const startPreview = async (file: string): Promise<{ url: string; stop: () => Promise<void> }> => {
  const child: ChildProcess = spawn(
    "bun",
    [resolve(repo, "packages/app/src/main.ts"), "dev", file],
    {
      cwd: repo,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );

  const url = await new Promise<string>((resolveUrl, rejectUrl) => {
    let buffer = "";
    let errors = "";
    const timer = setTimeout(() => rejectUrl(new Error(`no URL from preview: ${buffer}`)), 30_000);
    child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      const match = /http:\/\/127\.0\.0\.1:\d+\/?/u.exec(buffer);
      if (match?.[0] !== undefined) {
        clearTimeout(timer);
        resolveUrl(match[0].endsWith("/") ? match[0] : `${match[0]}/`);
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      errors += chunk.toString();
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      rejectUrl(new Error(`preview exited with ${String(code)}: ${buffer}${errors}`));
    });
  });

  return {
    url,
    stop: async () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      child.kill("SIGKILL");
      await new Promise<void>((done) => {
        child.once("exit", () => done());
        setTimeout(done, 2_000);
      });
    },
  };
};

/** Remove the top banner block so the GIF does not contain itself. */
const stripBanner = (source: string): string =>
  source.replace(/^<p align="center">[\s\S]*?<\/p>\s*/mu, "");

const run = async (command: string, args: readonly string[]): Promise<void> => {
  await new Promise<void>((done, fail) => {
    const child = spawn(command, args, { cwd: repo, stdio: "inherit" });
    child.once("error", fail);
    child.once("exit", (code) =>
      code === 0 ? done() : fail(new Error(`${command} exited with ${String(code)}`)),
    );
  });
};

const openPage = async (
  browser: Browser,
  colorScheme: "light" | "dark",
  url: string,
): Promise<Page> => {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: SCALE,
    colorScheme,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForSelector("[data-block-id]");
  await page.evaluate(async () => {
    await document.fonts.ready;
    document.documentElement.style.scrollBehavior = "auto";
  });
  return page;
};

const scrollTarget = (page: Page): Promise<number> =>
  page.evaluate((id) => {
    const heading = document.getElementById(id);
    if (heading === null) return document.documentElement.scrollHeight;
    return heading.getBoundingClientRect().top + window.scrollY - 24;
  }, SCROLL_TO_ID);

const captureFrames = async (
  page: Page,
  positions: readonly number[],
  dir: string,
): Promise<void> => {
  for (const [index, top] of positions.entries()) {
    await page.evaluate(async (value) => {
      window.scrollTo({ top: value, behavior: "instant" });
      await new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      );
    }, top);
    await page.screenshot({
      path: join(dir, `frame-${String(index).padStart(4, "0")}.png`),
      animations: "disabled",
    });
  }
};

const main = async (): Promise<void> => {
  const work = mkdtempSync(join(tmpdir(), "mdv-readme-"));
  const lightDir = join(work, "light");
  const darkDir = join(work, "dark");
  const framesDir = join(work, "frames");
  for (const dir of [lightDir, darkDir, framesDir]) mkdirSync(dir, { recursive: true });

  const documentPath = join(work, "README.md");
  writeFileSync(documentPath, stripBanner(readFileSync(readmePath, "utf8")));

  const server = await startPreview(documentPath);
  let browser: Browser | undefined;
  try {
    browser = await chromium.launch();
    const [lightPage, darkPage] = await Promise.all([
      openPage(browser, "light", server.url),
      openPage(browser, "dark", server.url),
    ]);

    const target = await scrollTarget(lightPage);
    const darkTarget = await scrollTarget(darkPage);
    if (Math.abs(target - darkTarget) > 1) {
      throw new Error(`scroll targets differ: light ${String(target)}, dark ${String(darkTarget)}`);
    }
    console.log(`scroll target ${String(target)} px`);

    const positions = [
      ...Array.from({ length: HOLD_FRAMES }, () => 0),
      ...Array.from({ length: SCROLL_FRAMES }, (_, index) => {
        const t = (index + 1) / SCROLL_FRAMES;
        // Ease in and out, so the first frame does not jump.
        const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        return Math.round(eased * target);
      }),
      ...Array.from({ length: HOLD_FRAMES }, () => Math.round(target)),
    ];

    await captureFrames(lightPage, positions, lightDir);
    await captureFrames(darkPage, positions, darkDir);

    // The mask's white half takes the second image (light) and its black half
    // takes the first (dark), so the light page fills the top-left triangle.
    const width = VIEWPORT.width * SCALE;
    const height = VIEWPORT.height * SCALE;
    const mask = join(work, "mask.png");
    await run("magick", [
      "-size",
      `${String(width)}x${String(height)}`,
      "xc:white",
      "-fill",
      "black",
      "-draw",
      `polygon ${String(width)},0 ${String(width)},${String(height)} 0,${String(height)}`,
      mask,
    ]);

    for (const [index] of positions.entries()) {
      const name = `frame-${String(index).padStart(4, "0")}.png`;
      await run("magick", [
        join(darkDir, name),
        join(lightDir, name),
        mask,
        "-composite",
        join(framesDir, name),
      ]);
    }

    console.log(`captured ${String(positions.length)} frames at ${String(FPS)} fps`);
    mkdirSync(resolve(repo, "docs/assets"), { recursive: true });
    await run("ffmpeg", [
      "-y",
      "-loglevel",
      "error",
      "-framerate",
      String(FPS),
      "-i",
      join(framesDir, "frame-%04d.png"),
      "-vf",
      `scale=${String(GIF_WIDTH)}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${String(GIF_COLORS)}:stats_mode=diff[p];[b][p]paletteuse=dither=${GIF_DITHER}:diff_mode=rectangle`,
      "-loop",
      "0",
      outPath,
    ]);
    console.log(`wrote ${outPath}`);
    if (KEEP_FRAMES) console.log(`frames kept in ${work}`);
  } finally {
    await browser?.close();
    await server.stop();
    if (!KEEP_FRAMES) rmSync(work, { recursive: true, force: true });
  }
};

await main();
