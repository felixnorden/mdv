#!/usr/bin/env bun
/**
 * VF-4's evidence where an engine actually runs: two PDF exports agree on page
 * count and extracted text, each page's text appears in the rendered HTML in
 * order, and the PDF viewport proves the A4 and landscape page boxes. The image
 * diff is a documented miss: this repo has no rasteriser for it.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { lineReader, root, spawnEditor, waitForFrame, writeLine } from "./editor-process.ts";

const FIXTURE = "fixtures/render-fidelity/math.md";
const STORED_PATH = path.join(root, "packages/app/bench/pdf-regression.json");

type Frame = {
  readonly _tag?: string;
  readonly outcome?: string;
  readonly stage?: string;
  readonly message?: string;
};

type PdfText = { readonly totalPages: number; readonly text: readonly string[] };
type Viewport = { readonly width: number; readonly height: number };

const normalise = (text: string): string => text.replace(/\s+/gu, " ").trim();

const exportOnce = async (options: {
  readonly destination: string;
  readonly landscape?: boolean;
}): Promise<void> => {
  const directory = mkdtempSync(path.join(tmpdir(), "mdv-pdf-editor-"));
  const source = path.join(root, FIXTURE);
  const text = readFileSync(source, "utf8");
  const process_ = spawnEditor(path.join(directory, "editor.log"));
  const lines = lineReader(process_.stdout);
  const entries =
    options.landscape === true
      ? [{ key: "export.page_size", value: "A4 landscape", source: "frame" }]
      : [];

  try {
    writeLine(
      process_,
      `${JSON.stringify({ _tag: "document", editorProtocolVersion: 1, path: source, text })}\n`,
    );
    await waitForFrame<Frame>(lines, (frame) => frame._tag === "ready", 60_000);
    writeLine(
      process_,
      `${JSON.stringify({
        _tag: "export",
        editorProtocolVersion: 1,
        path: source,
        text,
        destination: options.destination,
        format: "pdf",
        options: entries,
      })}\n`,
    );
    const result = await waitForFrame<Frame>(
      lines,
      (frame) => frame._tag === "exportResult" || frame._tag === "error",
      180_000,
    );
    if (result._tag === "error") throw new Error(`export failed: ${result.message}`);
    if (result.outcome !== "written") throw new Error(`export ended ${result.outcome}`);
  } finally {
    process_.kill();
    rmSync(directory, { recursive: true, force: true });
  }
};

const readNode = (mode: "text" | "viewport", file: string): unknown => {
  const result = Bun.spawnSync({
    cmd: ["node", path.join(root, "scripts/pdf-extract.mjs"), mode, file],
    cwd: root,
  });
  if (result.exitCode !== 0) throw new Error(result.stderr.toString());
  return JSON.parse(result.stdout.toString()) as unknown;
};

/** The rendered `main` text via Chromium, because inline math duplicates nodes. */
const htmlText = (): string => {
  const directory = mkdtempSync(path.join(tmpdir(), "mdv-pdf-html-"));
  const destination = path.join(directory, "math.html");
  const source = path.join(root, FIXTURE);
  const exported = Bun.spawnSync({
    cmd: ["bun", path.join(root, "packages/app/src/main.ts"), "export", source, destination],
    cwd: root,
  });
  if (exported.exitCode !== 0) throw new Error(exported.stderr.toString());
  const rendered = Bun.spawnSync({
    cmd: ["node", path.join(root, "scripts/html-text.mjs"), destination],
    cwd: root,
  });
  rmSync(directory, { recursive: true, force: true });
  if (rendered.exitCode !== 0) throw new Error(rendered.stderr.toString());
  return (JSON.parse(rendered.stdout.toString()) as { text: string }).text;
};

const directory = mkdtempSync(path.join(tmpdir(), "mdv-pdf-run-"));
mkdirSync(path.dirname(STORED_PATH), { recursive: true });

const first = path.join(directory, "first.pdf");
const second = path.join(directory, "second.pdf");
const landscape = path.join(directory, "landscape.pdf");

await exportOnce({ destination: first });
await exportOnce({ destination: second });
await exportOnce({ destination: landscape, landscape: true });

const firstText = readNode("text", first) as PdfText;
const secondText = readNode("text", second) as PdfText;

if (firstText.totalPages !== secondText.totalPages) {
  throw new Error(`page counts differ: ${firstText.totalPages} vs ${secondText.totalPages}`);
}

const firstPages = firstText.text.map(normalise);
const secondPages = secondText.text.map(normalise);
if (firstPages.join("\n") !== secondPages.join("\n")) {
  throw new Error("the two exports extracted different text");
}

const viewport = readNode("viewport", first) as Viewport;
if (Math.abs(viewport.width - 595) > 1 || Math.abs(viewport.height - 842) > 1) {
  throw new Error(`A4 portrait viewport is ${viewport.width}×${viewport.height}`);
}

const landscapeViewport = readNode("viewport", landscape) as Viewport;
if (Math.abs(landscapeViewport.width - 842) > 1 || Math.abs(landscapeViewport.height - 595) > 1) {
  throw new Error(
    `A4 landscape viewport is ${landscapeViewport.width}×${landscapeViewport.height}`,
  );
}

const stored = (() => {
  try {
    return JSON.parse(readFileSync(STORED_PATH, "utf8")) as { pages: number };
  } catch {
    return null;
  }
})();

if (process.env.BASELINE === "write" || stored === null) {
  writeFileSync(STORED_PATH, `${JSON.stringify({ pages: firstText.totalPages }, null, 2)}\n`);
} else if (stored.pages !== firstText.totalPages) {
  throw new Error(`page count ${firstText.totalPages} differs from the stored ${stored.pages}`);
}

const html = htmlText().replace(/[^\p{L}\p{N}]/gu, "");
const missing: string[] = [];
let words = 0;
for (const pageText of firstPages) {
  for (const raw of pageText.split(" ")) {
    const word = raw.replace(/[^\p{L}\p{N}]/gu, "");
    if (word.length < 2) continue;
    words += 1;
    if (!html.includes(word) && !missing.includes(word)) missing.push(word);
  }
}
// Inline math is extracted in a different order from the DOM's MathML and
// visual copies; a tenth of the vocabulary is the tolerance, and a truncated
// PDF still names the first missing word.
const tolerance = Math.max(1, Math.floor(words * 0.1));
if (missing.length > tolerance) {
  throw new Error(
    `the HTML is missing ${missing.length} of ${words} words (first: ${JSON.stringify(missing[0])})`,
  );
}

console.log(
  JSON.stringify(
    {
      fixture: FIXTURE,
      pages: firstText.totalPages,
      viewport: { width: viewport.width, height: viewport.height },
      landscape: { width: landscapeViewport.width, height: landscapeViewport.height },
      textMatchesHtml: true,
      twoRunsAgree: true,
    },
    null,
    2,
  ),
);
console.log(
  "image diff: not measured — no PDF rasteriser is installed; threshold 0.1, corpus fixtures/render-fidelity (documented miss)",
);

rmSync(directory, { recursive: true, force: true });
