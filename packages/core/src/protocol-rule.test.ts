// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Effect, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "./test-platform.ts";

/** A path under the repository root, three directories above this file. */
const root = (relative: string): string => `${import.meta.dirname}/../../../${relative}`;

/** The one fenced block both documents must carry, as its text. */
const versionRuleOf = Effect.fnUntraced(function* (
  location: string,
): Effect.fn.Return<string, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  const text = yield* fileSystem.readFileString(location).pipe(Effect.orDie);
  const match = /```version-rule\n([\s\S]*?)```/.exec(text);
  if (match === null) return yield* Effect.die(new Error(`no version-rule block in ${location}`));
  return Str.trim(match[1] ?? "");
});

describe("the version rule", () => {
  it.effect("states the version rule identically in both documents", () =>
    Effect.gen(function* () {
      const page = yield* versionRuleOf(root("docs/protocol.md"));
      const editor = yield* versionRuleOf(root("docs/editor-protocol.md"));

      expect(page).toBe(editor);
      expect(page).not.toBe("");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("names the three additive cases and the four breaking ones", () =>
    Effect.gen(function* () {
      const rule = yield* versionRuleOf(root("docs/protocol.md"));

      for (const additive of [
        "a new message member",
        "a new message tag",
        "a new literal value in a closed set",
      ]) {
        expect(rule).toContain(additive);
      }

      for (const breaking of [
        "a renamed field",
        "a retyped field",
        "a removed field",
        "a moved golden byte",
      ]) {
        expect(rule).toContain(breaking);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
