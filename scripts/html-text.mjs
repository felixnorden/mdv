#!/usr/bin/env node
/** The rendered `main` text, the same string a reader sees. Dev-only. */
import { chromium } from "@playwright/test";

const file = process.argv[2];
if (file === undefined) {
  console.error("usage: html-text.mjs <file>");
  process.exit(2);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(`file://${file}`);
  const text = await page.evaluate(() => document.querySelector("main")?.textContent ?? "");
  console.log(JSON.stringify({ text }));
} finally {
  await browser.close();
}
