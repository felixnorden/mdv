// `verdict:arms` — reads the run directories, applies the registered rule and
// writes the committed machine artefacts. A loss or an inconclusive result is a
// result, not an error.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { bundleFigures } from "./bundle-figures.ts";
import { judgeRegister, portableByRegister } from "./comparability.ts";
import { engine } from "./engine.ts";
import { loadRegister } from "./mapping.ts";
import { readRunSet, RunSetError } from "./runs.ts";
import type { RunDirectory } from "./summary.ts";

const here = import.meta.dirname;
const app = resolve(here, "../..");
const repo = resolve(app, "../..");
const armsDir = resolve(app, "bench/arms");
const summaryPath = resolve(app, "bench/arms-summary.json");
const verdictPath = resolve(app, "bench/arms-verdict.json");
const closuresPath = resolve(app, "bench/entry-closures.json");

const mode = process.argv.includes("--mode=verdict") ? "verdict" : "calibration";

const runs: readonly RunDirectory[] = (() => {
  try {
    return readRunSet({ armsDir, mode });
  } catch (error) {
    if (!(error instanceof RunSetError)) throw error;
    process.stderr.write(`verdict:arms: ${error.message}\n`);
    return process.exit(2);
  }
})();

const bundle = (() => {
  if (!existsSync(closuresPath)) return undefined;
  try {
    return bundleFigures(JSON.parse(readFileSync(closuresPath, "utf8")));
  } catch {
    return undefined;
  }
})();

const register = loadRegister(repo);
const comparability = judgeRegister(register);
const portable = portableByRegister(register);

const report =
  mode === "calibration"
    ? engine({ mode: "calibration", runs, portable })
    : (() => {
        // A verdict needs the bundle figures the promotion will be judged on.
        if (bundle === undefined) {
          process.stderr.write(`verdict:arms: ${closuresPath} has no recorded entry sizes\n`);
          process.exit(2);
        }
        return engine({ mode: "verdict", runs, portable, bundle });
      })();

const summary = {
  mode: report.mode,
  runs: runs.map((run) => run.identity),
  // Every median and MAD the verdict rests on, so a committed run is
  // re-derivable without the raw window directories.
  summaries: report.summaries,
  // Which paths compete and which were never in the contest, named by scope.
  comparability,
  ...(report.mode === "calibration"
    ? {
        families: report.families,
        hotspot: report.hotspot,
        room: report.room,
        target: report.target,
      }
    : { verdict: report.verdict, promotionInputs: report.promotionInputs }),
};

writeFileSync(summaryPath, JSON.stringify(summary, null, 2));
if (report.mode === "verdict") {
  writeFileSync(
    verdictPath,
    JSON.stringify(
      { ...report.verdict, promotionInputs: report.promotionInputs, summaries: report.summaries },
      null,
      2,
    ),
  );
}
process.stdout.write(
  report.mode === "calibration"
    ? `calibration: ${String(report.families.length)} families, room=${String(report.room)}, hotspot=${
        report.room && report.hotspot.room
          ? `${report.hotspot.hotspot.fixtureFamily}/${report.hotspot.hotspot.metricFamily}`
          : "none"
      }\n`
    : `verdict: ${report.verdict.outcome}\n`,
);
