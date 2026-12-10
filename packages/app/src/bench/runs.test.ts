import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { readRunSet, RunSetError } from "./runs.ts";
import type { RunDirectory } from "./summary.ts";

const runOf = (family: string, mode: "calibration" | "verdict"): RunDirectory =>
  ({
    identity: { fixtureFamily: family, mode, commit: "abc1234" },
    windows: [],
  }) as unknown as RunDirectory;

const arms = (
  entries: readonly { dir: string; family: string; mode: "calibration" | "verdict" }[],
) => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-runs-"));
  const index = entries.map((entry) => {
    mkdirSync(join(dir, entry.dir), { recursive: true });
    writeFileSync(
      join(dir, entry.dir, "run.json"),
      JSON.stringify(runOf(entry.family, entry.mode)),
    );
    return { family: entry.family, mode: entry.mode, dir: join(dir, entry.dir) };
  });
  writeFileSync(join(dir, "index.json"), JSON.stringify(index));
  return { dir, stop: () => rmSync(dir, { recursive: true, force: true }) };
};

describe("readRunSet", () => {
  it("reads the runs the index names, and no other directory", () => {
    const set = arms([
      { dir: "render-1mb-verdict", family: "render-1mb", mode: "verdict" },
      { dir: "render-1mb-calibration", family: "render-1mb", mode: "calibration" },
    ]);
    try {
      writeFileSync(
        join(set.dir, "index.json"),
        JSON.stringify([
          { family: "render-1mb", mode: "verdict", dir: join(set.dir, "render-1mb-verdict") },
        ]),
      );

      const runs = readRunSet({ armsDir: set.dir, mode: "verdict" });

      expect(runs.map((run) => run.identity.fixtureFamily)).toEqual(["render-1mb"]);
      expect(runs[0]?.identity.mode).toBe("verdict");
    } finally {
      set.stop();
    }
  });

  it("refuses an index left by the other mode", () => {
    const set = arms([
      { dir: "render-1mb-calibration", family: "render-1mb", mode: "calibration" },
    ]);
    try {
      expect(() => readRunSet({ armsDir: set.dir, mode: "verdict" })).toThrow(RunSetError);
    } finally {
      set.stop();
    }
  });

  it("refuses when measure:arms wrote no index", () => {
    const dir = mkdtempSync(join(tmpdir(), "mdv-runs-"));
    try {
      expect(() => readRunSet({ armsDir: dir, mode: "verdict" })).toThrow(RunSetError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
