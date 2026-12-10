#!/usr/bin/env bun
/**
 * PF-7's initial-chunk guard, now per entry: one build with the app's real
 * config, each entry closure's gzip figure, and a failure that names the
 * offending chunk and module rather than guessing from minified text.
 *
 * The React figure keeps its tolerance. The ported arm is held to the React
 * figure times the growth guard, and its closure must carry no React module.
 * A changed React closure fails before any re-record: `--record` rewrites
 * `bench/entry-closures.json`, so the change is a decision in the diff.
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
import { build } from "vite";

import {
  closureChanged,
  closureKb,
  GROWTH_GUARD,
  INITIAL_JS_KB,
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

// Two passes into one temp directory: the React page with its own config and
// the ported page with its own, exactly as `bun run build` does. One pass with
// two inputs hoists shared modules into a chunk both pages fetch, which inflates
// the React page's initial bytes without a React change.
for (const config of ["vite.config.ts", "vite.effect.config.ts"]) {
  await build({
    configFile: path.join(appDir, config),
    logLevel: "silent",
    build: { outDir, emptyOutDir: false },
    plugins: [reportPlugin],
  });
}

try {
  const report = readBundle(chunks);

  const recorded: RecordedEntries = record
    ? Object.fromEntries(
        report.entries.map((entry) => {
          const key = entry.key;
          const kb = closureKb(report, entry);
          return [
            key,
            // The ported entry records its closure as data, for the budget audit.
            // Only the React closure is a guard: the port adds modules by plan.
            key === "effect"
              ? {
                  arm: "effect",
                  recordedKb: kb,
                  growthFactor: GROWTH_GUARD,
                  modules: entry.modules,
                }
              : {
                  arm: "react",
                  recordedKb: INITIAL_JS_KB,
                  toleranceKb: TOLERANCE_KB,
                  modules: entry.modules,
                },
          ];
        }),
      )
    : (JSON.parse(readFileSync(recordPath, "utf8")) as RecordedEntries);

  const verdict = perEntryVerdict(report, recorded);

  for (const figure of verdict.figures) {
    console.log(
      `${figure.arm} (${figure.key}): ${figure.measuredKb.toFixed(1)} KB gzip (limit ${figure.limitKb.toFixed(1)}, recorded ${recorded[figure.key]?.recordedKb.toFixed(1)})`,
    );
  }

  const ported = report.entries.find((entry) => entry.key === "effect");
  const reactInPorted = (ported?.modules ?? []).filter((module) => REACT_MODULE.test(module));
  if (ported !== undefined && reactInPorted.length > 0) {
    console.error(`React is reachable from the ported entry:\n${reactInPorted.join("\n")}`);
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
    console.log(`react closure moved: +${change.added.length} -${change.removed.length}`);
  } else if (change.changed) {
    console.error(
      `the React closure changed; re-record with --record after checking why:\n${[
        ...change.added.map((module) => `+ ${module}`),
        ...change.removed.map((module) => `- ${module}`),
      ].join("\n")}`,
    );
    process.exitCode = 1;
  }

  if (!verdict.ok) {
    console.error(verdict.reason ?? "a budget failed");
    process.exitCode = 1;
  }

  if (record) {
    writeFileSync(recordPath, `${JSON.stringify(recorded, null, 2)}\n`);
    console.log(`recorded ${Object.keys(recorded).length} entry budgets`);
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
