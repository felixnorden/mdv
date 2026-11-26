#!/usr/bin/env bun
/**
 * D22's drift alarm: every entry the installed renderer ships has a table row,
 * every `covered` and `undrawn` row names a registered family, and the listing
 * is non-empty so a package layout change fails loudly instead of comparing two
 * empty sets.
 *
 * Usage: `bun run check:diagram-families` (part of `bun run check`).
 */
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { register, registered } from "pele/core";
import type { DiagramType } from "pele/core";

import { compareFamilies, FAMILY_TABLE } from "@mdv/core";

const require = createRequire(import.meta.url);
const manifestPath = require.resolve("pele/package.json");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  readonly exports?: Readonly<Record<string, unknown>>;
};

/**
 * The package's own export map names the entries; C8 forbids hardcoding dist.
 * Only the runtime pattern is read: `types` points at a different directory.
 */
const patternOf = (value: unknown): string => {
  if (typeof value === "object" && value !== null) {
    const candidate = (value as Record<string, unknown>).import;
    if (typeof candidate === "string") return candidate;
  }
  throw new Error('pele does not export "./diagrams/*" with an import pattern');
};

const pattern = patternOf(manifest.exports?.["./diagrams/*"]);
if (!/^\.\/.*\*\.js$/u.test(pattern)) {
  throw new Error(`unexpected diagram export pattern: ${pattern}`);
}
const entriesDir = path.resolve(path.dirname(manifestPath), path.dirname(pattern));

/** The directory is only the name source; every import uses the public specifier. */
const installed = readdirSync(entriesDir)
  .filter((file) => file.endsWith(".js"))
  .map((file) => file.replace(/\.js$/u, ""));

/** 1.13.0 ships 33 entries; a different count is a package change, not a row. */
const EXPECTED_ENTRIES = 33;

if (installed.length !== EXPECTED_ENTRIES) {
  throw new Error(`expected the renderer's ${EXPECTED_ENTRIES} entries, found ${installed.length}`);
}

for (const type of installed) {
  const module = await import(`pele/diagrams/${type}`);
  register(module.default);
  if (!registered(type as DiagramType)) throw new Error(`${type} imported but did not register`);
}

const findings = compareFamilies(FAMILY_TABLE, installed);
if (findings.length > 0) {
  console.error(findings.join("\n"));
  process.exit(1);
}

console.log(`diagram families: ${FAMILY_TABLE.length} rows cover ${installed.length} entries`);
