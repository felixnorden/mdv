#!/usr/bin/env bun
/**
 * PF-7's initial-chunk guard: one build with the app's real config, the entry
 * closure's gzip figure, and a failure that names the offending chunk and module
 * rather than guessing from minified text.
 *
 * The page is held to its recorded figure plus a tolerance, and its closure must
 * carry no React module and no test module. A changed closure fails before any
 * re-record: `--record` rewrites `bench/entry-closures.json`, so the change is a
 * decision in the diff.
 *
 * Deliberately outside `check`: it builds. CI runs it after the existing build
 * step. Usage: `bun run check:bundle` and `bun run check:bundle -- --record`.
 *
 * It builds into a temporary directory: writing over `dist/client` would drop
 * the export family bundles, which a later `build:server` would then copy.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Result } from "effect";
import { build } from "vite";

import {
  closureChanged,
  closureKb,
  closureMatches,
  offendersOf,
  perEntryVerdict,
  REACT_MODULE,
  readBundle,
  testModulesOf,
  TOLERANCE_KB,
  type Chunk,
  type RecordedEntries,
} from "../packages/app/src/bundle-report.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const appDir = path.join(root, "packages/app");
const recordPath = path.join(appDir, "bench/entry-closures.json");
const record = process.argv.includes("--record");

const chunks: Chunk[] = [];
const outDir = mkdtempSync(path.join(tmpdir(), "mdv-bundle-"));

const reportPlugin = {
  name: "mdv-bundle-report",
  generateBundle(
    _options: unknown,
    bundle: Record<
      string,
      {
        type: string;
        fileName: string;
        name?: string;
        isEntry?: boolean;
        imports?: readonly string[];
        modules?: Record<string, unknown>;
        code?: string;
      }
    >,
  ) {
    for (const item of Object.values(bundle)) {
      if (item.type !== "chunk") continue;
      chunks.push({
        fileName: item.fileName,
        isEntry: item.isEntry === true,
        name: typeof item.name === "string" ? item.name : undefined,
        imports: item.imports ?? [],
        modules: Object.keys(item.modules ?? {}),
        code: item.code ?? "",
      });
    }
  },
};

await build({
  configFile: path.join(appDir, "vite.config.ts"),
  logLevel: "silent",
  build: { outDir, emptyOutDir: false },
  plugins: [reportPlugin],
});

try {
  const report = readBundle(chunks);

  const recorded: RecordedEntries = record
    ? Object.fromEntries(
        report.entries.map((entry) => [
          entry.key,
          {
            recordedKb: closureKb(report, entry),
            toleranceKb: TOLERANCE_KB,
            modules: entry.modules,
          },
        ]),
      )
    : (JSON.parse(readFileSync(recordPath, "utf8")) as RecordedEntries);

  const verdict = perEntryVerdict(report, recorded);

  for (const figure of verdict.figures) {
    console.log(
      `${figure.key} (${figure.entry}): ${figure.measuredKb.toFixed(1)} KB gzip (limit ${figure.limitKb.toFixed(1)}, recorded ${recorded[figure.key]?.recordedKb.toFixed(1)})`,
    );
  }

  const reactInPage = closureMatches(report, REACT_MODULE);
  if (reactInPage.length > 0) {
    console.error(`React is reachable from the entry:\n${reactInPage.join("\n")}`);
    process.exitCode = 1;
  }

  const shippedTests = testModulesOf(report);
  if (shippedTests.length > 0) {
    console.error(`a test module is reachable from an entry:\n${shippedTests.join("\n")}`);
    process.exitCode = 1;
  }

  const offenders = offendersOf(report);
  if (offenders.length > 0) {
    console.error(`renderer or sanitiser reachable from an entry:\n${offenders.join("\n")}`);
    process.exitCode = 1;
  }

  const change = closureChanged(report, recorded);
  if (record && change.changed) {
    console.log(`closure moved: +${change.added.length} -${change.removed.length}`);
  } else if (change.changed) {
    console.error(
      `the closure changed; re-record with --record after checking why:\n${[
        ...change.added.map((module) => `+ ${module}`),
        ...change.removed.map((module) => `- ${module}`),
      ].join("\n")}`,
    );
    process.exitCode = 1;
  }

  if (Result.isFailure(verdict)) {
    console.error(verdict.failure);
    process.exitCode = 1;
  }

  if (record) {
    writeFileSync(recordPath, `${JSON.stringify(recorded, null, 2)}\n`);
    console.log(`recorded ${Object.keys(recorded).length} entry budgets`);
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
