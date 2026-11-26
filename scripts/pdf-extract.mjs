#!/usr/bin/env node
/**
 * The dev-only PDF reader. Bun cannot run unpdf's pdfjs worker (structuredClone
 * of a non-cloneable message), so the regression script asks Node for the two
 * values it needs and keeps the reading dependency out of the app.
 */
import { readFileSync } from "node:fs";

import { extractText, getDocumentProxy } from "unpdf";

const [mode, file] = process.argv.slice(2);
if (mode === undefined || file === undefined) {
  console.error("usage: pdf-extract.mjs <text|viewport> <file>");
  process.exit(2);
}

const bytes = new Uint8Array(readFileSync(file));

if (mode === "text") {
  const result = await extractText(bytes, { mergePages: false });
  console.log(JSON.stringify({ totalPages: result.totalPages, text: result.text }));
  process.exit(0);
}

if (mode === "viewport") {
  const document = await getDocumentProxy(bytes);
  const page = await document.getPage(1);
  const viewport = page.getViewport({ scale: 1 });
  console.log(JSON.stringify({ width: viewport.width, height: viewport.height }));
  process.exit(0);
}

console.error(`unknown mode ${mode}`);
process.exit(2);
