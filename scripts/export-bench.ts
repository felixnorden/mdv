#!/usr/bin/env bun
/**
 * PF-8's cold-engine measurement. The clock spans one export frame written by
 * this script to the one result frame read back; the adapter is not in the span.
 * Twenty iterations, one fresh editor and one cold engine each. The report and
 * the stored baseline carry the machine and the commit, and a run fails on a
 * budget or on a 20 % regression against the baseline.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, platform, release, tmpdir } from "node:os";
import path from "node:path";

import { lineReader, root, spawnEditor, waitForFrame, writeLine } from "./editor-process.ts";

const ITERATIONS = Number(process.env.ITERATIONS ?? 20);
const BASELINE_PATH = path.join(root, "packages/app/bench/export-baseline.json");

type Row = {
  readonly key: string;
  readonly fixture: string;
  readonly budget: number;
};

const rows: readonly Row[] = [
  { key: "100kb", fixture: "fixtures/generated/100kb.md", budget: 2_700 },
  { key: "100kb-diagrams", fixture: "fixtures/generated/100kb-diagrams.md", budget: 2_700 },
  { key: "1mb", fixture: "fixtures/generated/1mb.md", budget: 13_500 },
];

type Frame = {
  readonly _tag?: string;
  readonly stage?: string;
  readonly message?: string;
};

const p95 = (samples: readonly number[]): number => {
  const sorted = [...samples].toSorted((left, right) => left - right);
  const index = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[Math.max(0, index)] ?? 0;
};

const commit = (): string => {
  const result = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"], { cwd: root });
  return result.exitCode === 0 ? result.stdout.toString().trim() : "unknown";
};

const machine = () => ({
  platform: platform(),
  release: release(),
  cpu: cpus()[0]?.model ?? "unknown",
});

const measureOnce = async (row: Row, directory: string): Promise<number> => {
  const logFile = path.join(directory, "editor.log");
  const process_ = spawnEditor(logFile);
  const lines = lineReader(process_.stdout);
  const text = readFileSync(path.join(root, row.fixture), "utf8");
  const source = path.join(root, row.fixture);
  const destination = path.join(directory, `${row.key}.pdf`);

  try {
    writeLine(
      process_,
      `${JSON.stringify({
        _tag: "document",
        editorProtocolVersion: 1,
        path: source,
        text,
      })}\n`,
    );
    await waitForFrame<Frame>(lines, (frame) => frame._tag === "ready", 60_000);

    const started = performance.now();
    writeLine(
      process_,
      `${JSON.stringify({
        _tag: "export",
        editorProtocolVersion: 1,
        path: source,
        text,
        destination,
        format: "pdf",
        options: [],
      })}\n`,
    );

    const result = await waitForFrame<Frame>(
      lines,
      (frame) => frame._tag === "exportResult" || frame._tag === "error",
      120_000,
    );
    if (result._tag === "error") {
      throw new Error(`export failed in ${result.stage}: ${result.message}`);
    }
    return performance.now() - started;
  } finally {
    process_.kill();
    rmSync(destination, { force: true });
  }
};

const baselineOf = (): { readonly p95: Record<string, number> } | null => {
  try {
    return JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as { p95: Record<string, number> };
  } catch {
    return null;
  }
};

const directory = mkdtempSync(path.join(tmpdir(), "mdv-export-bench-"));
mkdirSync(path.dirname(BASELINE_PATH), { recursive: true });

const measured: Record<string, number> = {};
for (const row of rows) {
  const samples: number[] = [];
  for (let iteration = 0; iteration < ITERATIONS; iteration += 1) {
    samples.push(await measureOnce(row, directory));
  }
  measured[row.key] = p95(samples);
}

const report = {
  machine: machine(),
  commit: commit(),
  date: new Date().toISOString(),
  span: "export frame written → exportResult read",
  iterations: ITERATIONS,
  budgets: Object.fromEntries(rows.map((row) => [row.key, row.budget])),
  p95: measured,
};

console.log(JSON.stringify(report, null, 2));
rmSync(directory, { recursive: true, force: true });

if (process.env.BASELINE === "write") {
  writeFileSync(BASELINE_PATH, `${JSON.stringify(report, null, 2)}\n`);
  process.exit(0);
}

let failed = false;
for (const row of rows) {
  const value = measured[row.key] ?? 0;
  if (value > row.budget) {
    console.error(`${row.key}: p95 ${value.toFixed(1)} ms exceeds ${row.budget} ms`);
    failed = true;
  }
}

const baseline = baselineOf();
if (baseline === null) {
  console.error("no baseline; run BASELINE=write bun run export:bench first");
  process.exit(1);
}
for (const row of rows) {
  const value = measured[row.key] ?? 0;
  const allowed = (baseline.p95[row.key] ?? 0) * 1.2;
  if (value > allowed) {
    console.error(
      `${row.key}: p95 ${value.toFixed(1)} ms exceeds baseline × 1.2 (${allowed.toFixed(1)} ms)`,
    );
    failed = true;
  }
}

process.exit(failed ? 1 : 0);
