// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import type { DocumentModel } from "@mdv/core";
import { Array as Arr, Effect, Layer, Result } from "effect";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect } from "vitest";

import { familiesOf, familyBundlesOf } from "./families.ts";

const layer = Layer.merge(NodeFileSystem.layer, NodePath.layer);

const modelWith = (families: readonly string[]): DocumentModel => ({
  title: null,
  optionsHash: "x",
  headings: [],
  blocks: Arr.map(families, (family, index) => ({
    range: { startLine: index + 1, endLine: index + 1 },
    kind: "diagram" as const,
    hash: `h${index}`,
    hast: [],
    diagram: {
      family,
      syntax: family,
      coverage: "covered" as const,
      source: "a",
      translated: "a",
    },
  })),
});

const clientDir = (files: readonly string[]): string => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-families-"));
  mkdirSync(join(dir, "export"), { recursive: true });
  for (const family of files) {
    writeFileSync(join(dir, "export", `${family}.js`), `/* ${family} */`);
  }
  return dir;
};

describe("export family bundles", () => {
  it.effect("reads one bundle per needed family and lists only distinct families", () =>
    Effect.gen(function* () {
      const dir = clientDir(["flowchart", "sequence"]);
      const model = modelWith(["flowchart", "flowchart", "sequence"]);
      const result = yield* familyBundlesOf({ model, clientDir: dir });

      expect(familiesOf(model)).toEqual(["flowchart", "sequence"]);
      expect(Result.isSuccess(result)).toBe(true);
      if (Result.isSuccess(result)) {
        expect(result.success.families).toEqual(["flowchart", "sequence"]);
        expect(Arr.map(result.success.bundles, (bundle) => bundle.name)).toEqual([
          "flowchart",
          "sequence",
        ]);
        expect(result.success.bundles[0]?.bundle).toBe("/* flowchart */");
      }
    }).pipe(Effect.provide(layer)),
  );

  it.effect("reports a missing family instead of omitting it", () =>
    Effect.gen(function* () {
      const dir = clientDir([]);
      const result = yield* familyBundlesOf({ model: modelWith(["flowchart"]), clientDir: dir });

      expect(result).toEqual(Result.fail({ missing: ["flowchart"] }));
    }).pipe(Effect.provide(layer)),
  );
});
