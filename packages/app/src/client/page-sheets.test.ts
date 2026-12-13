// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
/**
 * The page sheets and the order they load in. The reading surface paints Shiki
 * inline styles and KaTeX markup from the wire tree, and that markup is
 * meaningless without the math sheet: a page that skipped it would print both
 * KaTeX fallbacks at once while the mapper test still passed on attributes.
 */
import { it } from "@effect/vitest";
import { Array as Arr, Effect, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";

/** Every unassigned import, in source order, reduced to its file name. */
const sheetsOf = Effect.fnUntraced(function* (
  entry: string,
): Effect.fn.Return<readonly string[], never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const source = yield* fileSystem
    .readFileString(path.join(import.meta.dirname, entry))
    .pipe(Effect.orDie);

  return Arr.map([...Str.matchAll(source, /^import\s+"([^"]+\.css)";$/gmu)], (match) =>
    path.basename(match[1]),
  );
});

describe("the page sheets", () => {
  it.effect("loads the framework layer, the math sheet and the app rules, in order", () =>
    Effect.gen(function* () {
      // One page, one order: the framework layer, the math sheet the markup needs,
      // then the app rules that alias both.
      const sheets = yield* sheetsOf("main.ts");

      expect(sheets).toEqual(["daisyui.css", "katex.min.css", "styles.css"]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("carries the math sheet the markup needs", () =>
    Effect.gen(function* () {
      // Stated separately, so an omission fails here rather than as a shorter list.
      const sheets = yield* sheetsOf("main.ts");

      expect(sheets).toContain("katex.min.css");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
