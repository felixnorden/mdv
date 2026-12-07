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

    // Only a landed surface competes: the tree paints the block list and
    // nothing else, so the chrome, rail and sheet rows are skipped.
    expect(judged.every((entry) => entry.scope === "core + block-list")).toBe(true);
    expect(skipped.length).toBeGreaterThan(0);
    for (const surface of ["chrome", "outline-rail", "export-sheet"]) {
      expect(skipped.some((entry) => entry.scope === `core + ${surface}`)).toBe(true);
    }
    // Both post-load paths the block list unlocks compete; nothing else does.
    const paths = judged.map((entry) => `${entry.fixtureFamily}/${entry.metricFamily}`);
    expect(paths).toContain("render-1mb/patch-latency");
    expect(paths).toContain("render-1mb/scroll-p95");
    expect(paths).toContain("render-100kb/patch-latency");
    expect(paths).toContain("pinned-document/heap");
    expect(paths).toContain("render-1mb/first-block-paint");
    expect(judged.length).toBe(6);
    expect(skipped.length).toBe(3);
    expect(judged.map((entry) => `${entry.fixtureFamily}/${entry.metricFamily}`)).toEqual([
      "render-1mb/first-block-paint",
      "render-100kb/first-block-paint",
      "render-1mb/patch-latency",
      "render-1mb/scroll-p95",
      "render-100kb/patch-latency",
      "pinned-document/heap",
    ]);
    expect(judged.length + skipped.length).toBe(committed.rows.length);
  });

  it("holds the landed record to the register's rows", () => {
    // The record is hand-kept, so the test is the thing that keeps it honest:
    // it names exactly the block list today, and each row's surface is in it.
    expect([...LANDED_SURFACES]).toEqual(["block-list"]);

    const { judged, skipped } = judgeRegister(committed);
    for (const entry of judged) expect(entry.scope).toBe("core + block-list");
    for (const entry of skipped)
      expect(LANDED_SURFACES.some((surface) => entry.scope === `core + ${surface}`)).toBe(false);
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
