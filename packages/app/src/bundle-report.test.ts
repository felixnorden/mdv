import { describe, expect, it } from "vitest";

import {
  budgetVerdict,
  gzipKb,
  INITIAL_JS_KB,
  offendersOf,
  readBundle,
  TOLERANCE_KB,
  type Chunk,
} from "./bundle-report.ts";

const chunk = (overrides: Partial<Chunk> & { fileName: string }): Chunk => ({
  isEntry: false,
  imports: [],
  modules: [],
  ...overrides,
});

describe("readBundle", () => {
  it("lists the entry and every chunk it imports statically", () => {
    const report = readBundle([
      chunk({ fileName: "index-a.js", isEntry: true, imports: ["shared-b.js"] }),
      chunk({ fileName: "shared-b.js" }),
      chunk({ fileName: "flowchart-c.js", imports: ["shared-b.js"] }),
    ]);

    expect(report.initial.toSorted()).toEqual(["index-a.js", "shared-b.js"]);
  });
});

describe("offendersOf", () => {
  it("names a renderer module when one is reachable from the entry", () => {
    const report = readBundle([
      chunk({
        fileName: "index-a.js",
        isEntry: true,
        modules: ["node_modules/pele/dist/esm/chunks/DKUZGKB3.js"],
      }),
    ]);

    expect(offendersOf(report)).toEqual([
      "index-a.js: node_modules/pele/dist/esm/chunks/DKUZGKB3.js",
    ]);
  });

  it("names a sanitiser module when one is reachable from the entry", () => {
    const report = readBundle([
      chunk({
        fileName: "index-a.js",
        isEntry: true,
        modules: ["node_modules/parse5/dist/index.js"],
      }),
    ]);

    expect(offendersOf(report)).toEqual(["index-a.js: node_modules/parse5/dist/index.js"]);
  });
});

describe("gzipKb", () => {
  it("measures the initial closure when the code is known", () => {
    const kb = gzipKb(new Uint8Array(10_240));

    expect(kb).toBeGreaterThan(0);
    expect(kb).toBeLessThan(10.24);
  });
});

describe("budgetVerdict", () => {
  it("fails above the recorded figure plus the tolerance", () => {
    expect(INITIAL_JS_KB).toBeGreaterThan(0);
    expect(TOLERANCE_KB).toBe(2);

    expect(budgetVerdict({ measuredKb: 97.4, recordedKb: 95.4, toleranceKb: 2 })).toEqual({
      ok: true,
    });
    expect(budgetVerdict({ measuredKb: 97.5, recordedKb: 95.4, toleranceKb: 2 })).toEqual({
      ok: false,
      reason: "initial chunk grew",
    });
  });
});
