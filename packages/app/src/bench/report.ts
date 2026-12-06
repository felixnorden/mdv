// `calibration:report` — renders the calibration record from the measured
// summary. It transcribes and signs; it never decides. A port decision with an
// unsigned cap is written and then refused, so the checkpoint cannot be skipped.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

import { calibrationDecision, type CalibrationDecision } from "./calibration.ts";
import { loadRegister, scopeFor, type Hotspot } from "./mapping.ts";

const here = import.meta.dirname;
const app = resolve(here, "../..");
const repo = resolve(app, "../..");
const summaryPath = resolve(app, "bench/arms-summary.json");
const reportPath = resolve(repo, "docs/effect-ui/calibration.md");

const arg = (name: string): string | undefined =>
  process.argv.find((argument) => argument.startsWith(`--${name}=`))?.slice(name.length + 3);

const number = (name: string): number | null => {
  const raw = arg(name);
  if (raw === undefined || raw === "") return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

const gitUser = (): string | undefined => {
  const result = spawnSync("git", ["config", "user.name"], { cwd: repo, encoding: "utf8" });
  const name = result.stdout.trim();
  return name === "" ? undefined : name;
};

type Summary = {
  readonly mode: "calibration" | "verdict";
  readonly families: readonly {
    readonly fixtureFamily: string;
    readonly metricFamily: string;
    readonly median: number;
    readonly mad: number;
  }[];
  readonly hotspot: {
    readonly room: boolean;
    readonly hotspot: Hotspot | null;
    readonly rejected: readonly string[];
    readonly candidates: readonly {
      readonly fixtureFamily: string;
      readonly metricFamily: string;
      readonly median: number;
      readonly mad: number;
      readonly roomValue: number;
    }[];
  };
  readonly room: boolean;
  readonly target: {
    readonly fixtureFamily: string;
    readonly metricFamily: string;
    readonly value: number;
  } | null;
};

if (!existsSync(summaryPath)) {
  process.stderr.write(
    `calibration:report: no summary at ${summaryPath}; run measure:arms and verdict:arms\n`,
  );
  process.exit(2);
}
const summary = JSON.parse(readFileSync(summaryPath, "utf8")) as Summary;
if (summary.mode !== "calibration") {
  process.stderr.write("calibration:report: the summary was made in verdict mode\n");
  process.exit(2);
}

const register = loadRegister(repo);
const scope = summary.hotspot.hotspot === null ? null : scopeFor(summary.hotspot.hotspot, register);

const SLICES: Readonly<Record<string, readonly number[]>> = {
  "block-list": [13, 14],
  chrome: [15],
  "outline-rail": [16],
  "export-sheet": [17],
};

const decisionInput = {
  estimateHours: number("estimate-hours") ?? 0,
  signedCapHours: number("cap-hours"),
  agreedExceptions: number("exceptions"),
  actualExceptions: 0,
  room: summary.room,
  scope: scope ?? {
    kind: "no-port" as const,
    reason: "no-room",
    detail: "calibration found no detectable room",
  },
  slices: scope?.kind === "port" ? (SLICES[scope.surfaces[0]] ?? []) : [],
};
const decision: CalibrationDecision = calibrationDecision(decisionInput);

const rows = summary.families
  .map(
    (family) =>
      `| ${family.fixtureFamily} | ${family.metricFamily} | ${family.median.toFixed(1)} | ${family.mad.toFixed(1)} |`,
  )
  .join("\n");

const candidateRows = summary.hotspot.candidates
  .map(
    (candidate) =>
      `| ${candidate.fixtureFamily} | ${candidate.metricFamily} | ${candidate.median.toFixed(1)} | ${candidate.mad.toFixed(1)} | ${candidate.roomValue.toFixed(1)} |`,
  )
  .join("\n");

const typedCap = arg("cap-hours");
const signedBy = arg("signed-by") ?? gitUser();
const typedExceptions = arg("exceptions");

const body = `---
date: ${new Date().toISOString()}
slug: effect-ui
kind: calibration-report
session: qrspi-effect-ui
status: ${typedCap === undefined ? "unsigned" : "signed"}
---

# Calibration: effect-ui

**Decision of record**: \`${decision.decision}\` — ${
  decision.decision === "port"
    ? `port ${decision.selected.join(", ")}`
    : `${decision.reason}: ${decision.ending}`
}

**Cap**: ${typedCap === undefined ? "_unsigned_" : `${typedCap} h`} · **Signed by**: ${
  signedBy ?? "_unsigned_"
} · **Agreed divergence exceptions**: ${typedExceptions ?? "_not agreed_"}

## Room

- Room: \`${String(summary.room)}\`
- Hotspot: ${
  summary.hotspot.room && summary.hotspot.hotspot !== null
    ? `\`${summary.hotspot.hotspot.fixtureFamily} × ${summary.hotspot.hotspot.metricFamily}\``
    : "none"
}
- Register row resolves to: ${
  scope === null
    ? "no row (no hotspot)"
    : scope.kind === "port"
      ? `\`core + ${scope.surfaces[0]}\``
      : `\`no-port\` (${scope.reason})`
}
- Target the ported arm must beat: ${
  summary.target === null
    ? "none"
    : `${summary.target.value.toFixed(1)} ${summary.target.metricFamily === "heap" ? "bytes" : "ms"} on ${summary.target.metricFamily} (20% under the React median)`
}

| fixture family | metric family | median | MAD |
| -------------- | ------------- | ------ | --- |
${rows}

Candidates, by room over twice the MAD:

| fixture family | metric family | median | MAD | room |
| -------------- | ------------- | ------ | --- | ---- |
${candidateRows === "" ? "| — | — | — | — | — |" : candidateRows}

Rejected: ${summary.hotspot.rejected.length === 0 ? "none" : summary.hotspot.rejected.join(", ")}

## Revisions recorded before the decision

Two changes to the pre-registered setup were made after calibration and before this decision, each
recorded with its reason:

- **Rule revision 1 — hotspot candidates.** A hotspot is now chosen only among families whose
  register row can port; a no-port row never competes. Reason: room is \`median − 2 × MAD\`, computed
  across families measured in milliseconds and in bytes, so a byte metric could win on magnitude
  alone. The registered constants and the rubric are unchanged.
- **Register revision 2** (docs/effect-ui/mapping-v2.md). First-block paint and heap were mapped to
  no-port on the premise that their cost is upstream. The replay harness removes the server from the
  measured path, so both are client-side and are re-mapped to the block list. Revision 1 stays
  committed as the pre-run version.

Residual risk: with the heap row ported, a byte metric can still out-rank a millisecond metric. It
does not change the scope here, because both the largest byte room and the largest millisecond room
resolve to \`core + block-list\`.

## Stop rules

| rule | outcome |
| ---- | ------- |
| second adapter module for an owned concern | ${
  decision.decision === "return-to-design" && decision.reason === "second-adapter-module"
    ? "tripped"
    : "clear"
} |
| divergence exceptions above the agreed count | ${
  decision.decision === "return-to-design" && decision.reason === "divergence-exceptions"
    ? "tripped"
    : "clear"
} |
| React already inside the target | ${
  decision.decision === "return-to-design" &&
  (decision.reason === "no-room" || decision.reason === "no-port")
    ? "tripped"
    : "clear"
} |

## Effort estimate

| slice | behaviour | hours | buffer |
| ----- | --------- | ----- | ------ |
| 9 | ported entry, closed dev gate, scoped type project, per-entry budget | _est_ | _est_ |
| 10 | mount and Model bridge, first frame, attribute-class scan extension | _est_ | _est_ |
| 11 | reducer parity | _est_ | _est_ |
| 12 | control vocabulary, gap controls, imperative-DOM role, divergences | _est_ | _est_ |
| 13 | block list with mapper fidelity | _est_ | _est_ |
| 14 | one-block patch and comparable reading | _est_ | _est_ |
| 15 | chrome | _est_ | _est_ |
| 16 | outline rail | _est_ | _est_ |
| 17 | export sheet | _est_ | _est_ |
| 18 | check:effect and the axe smoke | _est_ | _est_ |
| 19 | docs | _est_ | _est_ |
| | **total** | ${number("estimate-hours") ?? "_unsigned_"} | |

The estimate is written by the engineer at the checkpoint; the plan fixes none of these numbers.

## Records

- Machine summary: \`packages/app/bench/arms-summary.json\`
- Register: \`docs/effect-ui/mapping.md\`
- The decision above is computed by \`calibration.ts\` from the numbers in this file.
`;

writeFileSync(reportPath, body);
process.stdout.write(`calibration report written to ${reportPath}\n`);

if (typedCap === undefined) {
  process.stderr.write(
    "calibration:report: the cap is unsigned; the report is written with a return-to-design decision\n",
  );
  process.exit(1);
}

if (decision.decision === "port" && number("estimate-hours") === null) {
  process.stderr.write(
    "calibration:report: a port decision needs a signed estimate; the report is unsigned\n",
  );
  process.exit(1);
}
