// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import type { DocumentModel } from "@mdv/core";
import { Array as Arr, Effect, Path, Result } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";

import { familiesOf, familyBundlesOf } from "./families.ts";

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

/** A client build carrying one bundle per family the test names. */
const clientDirWith = Effect.fnUntraced(function* (files: readonly string[]) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const dir = yield* fileSystem.makeTempDirectory({ prefix: "mdv-families-" }).pipe(Effect.orDie);
  yield* fileSystem.makeDirectory(path.join(dir, "export"), { recursive: true }).pipe(Effect.orDie);
  yield* Effect.forEach(
    files,
    (family) =>
      fileSystem
        .writeFileString(path.join(dir, "export", `${family}.js`), `/* ${family} */`)
        .pipe(Effect.orDie),
    { concurrency: 1 },
  );
  return dir;
});

describe("export family bundles", () => {
  it.effect("reads one bundle per needed family and lists only distinct families", () =>
    Effect.gen(function* () {
      const dir = yield* clientDirWith(["flowchart", "sequence"]);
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
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("reports a missing family instead of omitting it", () =>
    Effect.gen(function* () {
      const dir = yield* clientDirWith([]);
      const result = yield* familyBundlesOf({ model: modelWith(["flowchart"]), clientDir: dir });

      expect(result).toEqual(Result.fail({ missing: ["flowchart"] }));
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
