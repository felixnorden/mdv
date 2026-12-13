// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
/**
 * The debugging-port reader against a real file: line 1 is the port, line 2 the
 * browser path, and anything else is a file that cannot name an endpoint.
 */
import { it } from "@effect/vitest";
import { Effect, Path } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";

import { readActivePort } from "./cdp.ts";

/** One profile directory holding the recorded lines, read inside its own scope. */
const readOf = Effect.fnUntraced(function* (text: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const profile = yield* Effect.acquireRelease(
    fileSystem.makeTempDirectory({ prefix: "preview-cdp-" }).pipe(Effect.orDie),
    (root) => fileSystem.remove(root, { recursive: true }).pipe(Effect.ignore),
  );
  yield* fileSystem
    .writeFileString(path.join(profile, "DevToolsActivePort"), text)
    .pipe(Effect.orDie);
  return yield* readActivePort(profile);
});

describe("readActivePort", () => {
  it.effect("reads the port and the browser path", () =>
    Effect.gen(function* () {
      const active = yield* readOf("4131\n/devtools/browser/abc");

      expect(active).toEqual({
        port: 4131,
        browserPath: "/devtools/browser/abc",
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("reads the highest port a socket can bind", () =>
    Effect.gen(function* () {
      const active = yield* readOf("65535\n/devtools/browser/abc");

      expect(active).toEqual({
        port: 65535,
        browserPath: "/devtools/browser/abc",
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("keeps the port when the file's lines end the Windows way", () =>
    Effect.gen(function* () {
      const active = yield* readOf("4131\r\n/devtools/browser/abc\r\n");

      expect(active).toEqual({
        port: 4131,
        browserPath: "/devtools/browser/abc",
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("refuses a port that is not a whole number in range", () =>
    Effect.gen(function* () {
      // `FiniteFromString` reads the line the way `Number` does, so `0x10` arrives
      // as 16; the filter pins the integer and the range, which is what a port has.
      const fractional = yield* readOf("4131.5\n/devtools/browser/abc");
      const tooHigh = yield* readOf("70000\n/devtools/browser/abc");
      const zero = yield* readOf("0\n/devtools/browser/abc");
      const negative = yield* readOf("-1\n/devtools/browser/abc");

      expect(fractional).toBeNull();
      expect(tooHigh).toBeNull();
      expect(zero).toBeNull();
      expect(negative).toBeNull();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("refuses a file with no number or no browser path", () =>
    Effect.gen(function* () {
      const noNumber = yield* readOf("abc\n/devtools/browser/abc");
      const noPath = yield* readOf("4131");
      const blankPath = yield* readOf("4131\n   ");
      const empty = yield* readOf("");

      expect(noNumber).toBeNull();
      expect(noPath).toBeNull();
      expect(blankPath).toBeNull();
      expect(empty).toBeNull();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
