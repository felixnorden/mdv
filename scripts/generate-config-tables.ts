#!/usr/bin/env bun
/**
 * Write the configuration key tables for Neovim and Vim.
 *
 * The render lives in `packages/editor/src/render-config.ts`; this entrypoint
 * only writes it. No guard is needed, because nothing imports this file.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { renderConfig } from "../packages/editor/src/render-config.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = path.join(root, "packages/editor");
const rendered = renderConfig();

// The repository root is the installable Neovim plugin, and the package mirror
// stays beside the render's own test. Both copies are generated, never edited.
const targets = [
  { file: path.join(packageRoot, rendered.nvim.file), source: rendered.nvim.source },
  {
    file: path.join(root, "lua/markdown_viewer/generated/config.lua"),
    source: rendered.nvim.source,
  },
  { file: path.join(packageRoot, rendered.vim.file), source: rendered.vim.source },
];

for (const target of targets) {
  mkdirSync(path.dirname(target.file), { recursive: true });
  writeFileSync(target.file, target.source);
}

console.log(`wrote ${rendered.rows.length} configuration keys for both languages`);
