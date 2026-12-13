// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Order, Option, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { DEFAULT_DARK_THEME, DEFAULT_LIGHT_THEME } from "./client/theme-defaults.ts";
import { THEME_OPTIONS } from "./client/theme-options.ts";
import { PlatformTestLayer } from "./test-platform.ts";

/** The committed sheets, named the way an option names its id. */
const shippedSheets = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly string[],
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const entries = yield* fileSystem
    .readDirectory(`${import.meta.dirname}/client/public/theme-sheets`)
    .pipe(Effect.orDie);
  return Arr.sort(
    Arr.map(
      Arr.filter(entries, (file) => Str.endsWith(file, ".css")),
      (file) => Str.slice(file, 0, -".css".length),
    ),
    Order.String,
  );
});

describe("THEME_OPTIONS", () => {
  it.effect("ships one option per committed sheet, in both directions", () =>
    Effect.gen(function* () {
      const shipped = yield* shippedSheets();
      const ids = Arr.sort(
        Arr.map(THEME_OPTIONS, (option) => option.id),
        Order.String,
      );

      expect(ids).toEqual(shipped);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("carries a label and a mode for every option", () => {
    for (const option of THEME_OPTIONS) {
      expect(Str.trim(option.label).length).toBeGreaterThan(0);
      expect(["light", "dark"]).toContain(option.type);
    }
  });

  it("names the shipped default pair and offers each id for its own mode", () => {
    for (const [id, type] of [
      [DEFAULT_LIGHT_THEME, "light"],
      [DEFAULT_DARK_THEME, "dark"],
    ] as const) {
      const option = Option.getOrUndefined(
        Arr.findFirst(THEME_OPTIONS, (entry) => entry.id === id),
      );
      expect(option).toBeDefined();
      expect(option?.type).toBe(type);
    }
  });
});
