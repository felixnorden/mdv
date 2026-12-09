import { describe, expect, it } from "vitest";

import { LANDED_SURFACES, judgePath, judgeRegister, portableByRegister } from "./comparability.ts";
import { loadRegister, parseRegister, type Register } from "./mapping.ts";

const repo = new URL("../../../..", import.meta.url).pathname;
const committed = loadRegister(repo);

const registerWith = (scope: string): Register => {
  const row =
    scope === "no-port"
      ? '{"fixtureFamily":"render-1mb","metricFamily":"patch-latency","scope":"no-port","detail":"upstream"}'
      : `{"fixtureFamily":"render-1mb","metricFamily":"patch-latency","scope":"${scope}","reason":"r"}`;
  return parseRegister(`# register

| fixture family | metric family | scope |
| -------------- | ------------- | ----- |
| render-1mb | patch-latency | ${scope} |
| (any unlisted pair) | (any) | no-port |

\`\`\`json
{"surfaces":["block-list","chrome","outline-rail","export-sheet"],
 "default":{"scope":"no-port","detail":"unlisted"},
 "rows":[${row}]}
\`\`\`
`);
};

describe("the comparability bridge", () => {
  it("judges a path comparable only when the register selects a ported surface", () => {
    const ported = judgePath(
      { fixtureFamily: "render-1mb", metricFamily: "patch-latency" },
      registerWith("core + block-list"),
    );
    expect(ported.comparable).toBe(true);
    expect(ported.scope).toBe("core + block-list");

    const notPorted = judgePath(
      { fixtureFamily: "render-1mb", metricFamily: "patch-latency" },
      registerWith("no-port"),
    );
    expect(notPorted.comparable).toBe(false);
    expect(notPorted.scope).toBe("no-port");
  });

  it("splits the register into what competes and what was never in the contest", () => {
    const { judged, skipped } = judgeRegister(committed);

    // Every row the register names selects a surface that has landed, so every
    // row competes and nothing is skipped. The register holds no `no-port` row.
    expect(skipped).toEqual([]);
    expect(judged.length).toBe(committed.rows.length);
    for (const surface of ["block-list", "chrome", "outline-rail", "export-sheet"]) {
      expect(judged.some((entry) => entry.scope === `core + ${surface}`)).toBe(true);
    }
    // The four families the register's order names, in that order.
    expect(judged.map((entry) => `${entry.fixtureFamily}/${entry.metricFamily}`)).toEqual([
      "render-1mb/first-block-paint",
      "render-100kb/first-block-paint",
      "render-1mb/patch-latency",
      "render-1mb/scroll-p95",
      "render-100kb/patch-latency",
      "render-1mb/gesture-latency",
      "kitchen-sink/gesture-latency",
      "kitchen-sink/scroll-p95",
      "pinned-document/gesture-latency",
      "pinned-document/heap",
    ]);
  });

  it("holds the landed record to the register's rows", () => {
    // The record is hand-kept, so the test is the thing that keeps it honest: it
    // names the four landed surfaces in the register's order, and every surface
    // a row selects is in it — a row whose surface is missing would be skipped,
    // and the plan's gate for it could not pass.
    expect([...LANDED_SURFACES]).toEqual(["block-list", "chrome", "outline-rail", "export-sheet"]);

    const { judged, skipped } = judgeRegister(committed);
    expect(skipped).toEqual([]);
    for (const entry of judged)
      expect(LANDED_SURFACES).toContain(entry.scope.slice("core + ".length));
  });

  it("judges the export sheet's path comparable on the committed register", () => {
    // The plan's slice-17 gate, as code: `gesture-latency` on the pinned
    // document is the export trigger's path, and the surface it names has now
    // landed, so the run would judge it instead of skipping it.
    const judgement = judgePath(
      { fixtureFamily: "pinned-document", metricFamily: "gesture-latency" },
      committed,
    );

    expect(judgement.comparable).toBe(true);
    expect(judgement.scope).toBe("core + export-sheet");
  });

  it("gives the engine the same decision it reports", () => {
    const portable = portableByRegister(committed);

    for (const entry of judgeRegister(committed).judged) {
      expect(portable(entry), `${entry.fixtureFamily}/${entry.metricFamily}`).toBe(true);
    }
    for (const entry of judgeRegister(committed).skipped) {
      expect(portable(entry), `${entry.fixtureFamily}/${entry.metricFamily}`).toBe(false);
    }
  });
});
