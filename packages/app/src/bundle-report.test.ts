import { Array as Arr, Option, Order, Result } from "effect";
import { describe, expect, it } from "vitest";

import {
  budgetVerdict,
  closureChanged,
  closureMatches,
  gzipKb,
  normaliseModule,
  perEntryVerdict,
  REACT_MODULE,
  offendersOf,
  readBundle,
  testModulesOf,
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

    expect(Arr.sort(report.initial, Order.String)).toEqual(["index-a.js", "shared-b.js"]);
  });
});

describe("entry keys", () => {
  it("keeps the input key when rollup's hash has a hyphen in it", () => {
    // Vite hashes are not always alphanumeric: `effect-B-moB3E4.js` strips to
    // `effect-B` by file name alone, so the chunk's own name is the key.
    const report = readBundle([
      chunk({ fileName: "assets/effect-B-moB3E4.js", name: "effect", isEntry: true }),
    ]);

    expect(Arr.map(report.entries, (entry) => entry.key)).toEqual(["effect"]);
  });

  it("falls back to the file name when a caller omits the name", () => {
    const report = readBundle([chunk({ fileName: "assets/index-a.js", isEntry: true })]);

    expect(Arr.map(report.entries, (entry) => entry.key)).toEqual(["index"]);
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

describe("testModulesOf", () => {
  it("names a test file that reaches an entry, with the entry that ships it", () => {
    const report = readBundle([
      chunk({
        fileName: "index-a.js",
        isEntry: true,
        name: "index",
        modules: ["packages/app/src/client/atoms.test.ts"],
      }),
      chunk({
        fileName: "effect-b.js",
        isEntry: true,
        name: "effect",
        modules: ["packages/app/src/client/atoms.spec.ts"],
      }),
    ]);

    expect(testModulesOf(report)).toEqual([
      "index-a.js: packages/app/src/client/atoms.test.ts",
      "effect-b.js: packages/app/src/client/atoms.spec.ts",
    ]);
  });

  it("names a runner, an e2e seam and a snapshot once they enter a closure", () => {
    const report = readBundle([
      chunk({
        fileName: "index-a.js",
        isEntry: true,
        name: "index",
        modules: [
          "node_modules/vitest/dist/index.js",
          "node_modules/@playwright/test/index.js",
          "packages/app/e2e/preview-server.ts",
          "packages/app/src/render/__snapshots__/golden.test.ts.snap.js",
        ],
      }),
    ]);

    expect(testModulesOf(report)).toHaveLength(4);
  });

  it("says nothing about a closure that only ships page code", () => {
    const report = readBundle([
      chunk({
        fileName: "index-a.js",
        isEntry: true,
        name: "index",
        modules: [
          "packages/app/src/client/atoms.ts",
          "node_modules/effect/dist/Effect.js",
          "packages/app/bench/arms-summary.json",
        ],
      }),
    ]);

    expect(testModulesOf(report)).toEqual([]);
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
    expect(TOLERANCE_KB).toBe(2);

    expect(budgetVerdict({ measuredKb: 97.4, recordedKb: 95.4, toleranceKb: 2 })).toEqual(
      Result.succeed(true),
    );
    expect(budgetVerdict({ measuredKb: 97.5, recordedKb: 95.4, toleranceKb: 2 })).toEqual(
      Result.fail("the entry grew past its budget"),
    );
  });
});

const twoEntries = (reactModules: readonly string[], effectModules: readonly string[] = []) =>
  readBundle([
    chunk({ fileName: "index-a.js", isEntry: true, modules: reactModules, code: "a" }),
    chunk({ fileName: "effect-b.js", isEntry: true, modules: effectModules, code: "b" }),
  ]);

const recorded = {
  index: {
    recordedKb: 114.5,
    toleranceKb: 2,
    modules: ["src/client/app.tsx"],
  },
};

describe("closureMatches", () => {
  it("names the entry that still carries React", () => {
    const report = twoEntries(["node_modules/react/index.js"], ["src/client/main.ts"]);

    expect(closureMatches(report, REACT_MODULE)).toEqual([
      "index-a.js: node_modules/react/index.js",
    ]);
    const page = Option.getOrUndefined(
      Arr.findFirst(report.entries, (entry) => entry.entry === "effect-b.js"),
    );
    expect(Arr.some(page?.modules ?? [], (module) => REACT_MODULE.test(module))).toBe(false);
  });
});

describe("perEntryVerdict", () => {
  it("budgets the entry against its recorded figure plus the tolerance", () => {
    const verdict = perEntryVerdict(twoEntries(["src/client/app.tsx"]), recorded);

    expect(verdict.ok).toBe(true);
    expect(Arr.map(verdict.figures, (figure) => figure.key)).toEqual(["index"]);
    expect(verdict.figures[0]?.limitKb).toBe(116.5);
  });

  it("fails an entry the build does not have", () => {
    const verdict = perEntryVerdict(
      readBundle([chunk({ fileName: "other.js", isEntry: true, name: "other" })]),
      recorded,
    );

    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain("index: entry missing");
  });
});

describe("closureChanged", () => {
  it("names the module a changed main-entry closure gained", () => {
    const change = closureChanged(
      twoEntries(["src/client/app.tsx", "src/client/new-thing.ts"]),
      recorded,
    );

    expect(change.changed).toBe(true);
    expect(change.added).toEqual(["src/client/new-thing.ts"]);
    expect(change.removed).toEqual([]);
  });

  it("passes when the recorded closure is unchanged", () => {
    expect(closureChanged(twoEntries(["src/client/app.tsx"]), recorded)).toEqual({
      changed: false,
      added: [],
      removed: [],
    });
  });
});

describe("normaliseModule", () => {
  it("makes a module id portable across worktrees and machines", () => {
    expect(normaliseModule("/Users/someone/repo/packages/app/src/client/app.tsx")).toBe(
      "packages/app/src/client/app.tsx",
    );
    expect(
      normaliseModule(
        "/Users/someone/repo/node_modules/.bun/react@19.3.1/node_modules/react/index.js",
      ),
    ).toBe("node_modules/react/index.js");
    expect(normaliseModule("\0rolldown/runtime.js")).toBe("\0rolldown/runtime.js");
  });
});
