#!/usr/bin/env bun
/**
 * PF-7's initial-chunk guard: one build with the app's real config, the entry
 * closure's gzip figure, and a failure that names the offending chunk and
 * module rather than guessing from minified text.
 *
 * Deliberately outside `check`: it builds. CI runs it after the existing build
 * step. Usage: `bun run check:bundle`.
 *
 * It builds into a temporary directory: writing over `dist/client` would drop
 * the export family bundles, which a later `build:server` would then copy.
 */
import { Buffer } from "node:buffer";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

import {
  budgetVerdict,
  gzipKb,
  INITIAL_JS_KB,
  offendersOf,
  readBundle,
  TOLERANCE_KB,
  type Chunk,
} from "../packages/app/src/bundle-report.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(root, "packages/app");

const chunks: Chunk[] = [];
const code = new Map<string, string>();
const outDir = mkdtempSync(path.join(tmpdir(), "mdv-bundle-"));

await build({
  configFile: path.join(appDir, "vite.config.ts"),
  logLevel: "silent",
  build: { outDir },
  plugins: [
    {
      name: "mdv-bundle-report",
      generateBundle(_options, bundle) {
        for (const item of Object.values(bundle)) {
          if (item.type !== "chunk") continue;
          chunks.push({
            fileName: item.fileName,
            isEntry: item.isEntry,
            imports: item.imports,
            modules: Object.keys(item.modules),
          });
          code.set(item.fileName, item.code);
        }
      },
    },
  ],
});

try {
  const report = readBundle(chunks);
  const initialCode = report.initial.map((fileName) => code.get(fileName) ?? "").join("\n");
  const measuredKb = gzipKb(Buffer.from(initialCode));
  const offenders = offendersOf(report);

  console.log(
    `initial JS ${measuredKb.toFixed(1)} KB gzip (recorded ${INITIAL_JS_KB}, tolerance ${TOLERANCE_KB})`,
  );

  if (offenders.length > 0) {
    console.error(`renderer or sanitiser reachable from the entry:\n${offenders.join("\n")}`);
    process.exit(1);
  }

  const verdict = budgetVerdict({ measuredKb });
  if (!verdict.ok) {
    console.error(
      `${verdict.reason}: ${measuredKb.toFixed(1)} KB over ${INITIAL_JS_KB + TOLERANCE_KB} KB`,
    );
    process.exit(1);
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
