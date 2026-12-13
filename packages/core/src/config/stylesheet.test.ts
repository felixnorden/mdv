// @effect-diagnostics unstableApiUsage:off strictEffectProvide:off
import { it } from "@effect/vitest";
import { Effect, Layer, String as Str } from "effect";
import { Digest } from "effect/crypto";
import { describe, expect } from "vitest";

import { stylesheetAddress } from "./stylesheet.ts";

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/** A digest double answering one fixed hex. */
const FixedDigestLayer = (hex: string) =>
  Layer.succeed(
    Digest.Digest,
    Digest.Digest.of({
      digest: Effect.fn("Digest.Digest.digest")(function* () {
        return yield* Effect.succeed(new Uint8Array());
      }),
      digestHex: Effect.fn("Digest.Digest.digestHex")(function* () {
        return yield* Effect.succeed(hex);
      }),
    }),
  );

describe("stylesheet address", () => {
  it.effect("uses the digest service's hex", () =>
    Effect.gen(function* () {
      const address = yield* stylesheetAddress("markdown", bytes("body{}")).pipe(
        Effect.provide(FixedDigestLayer(Str.repeat("a", 64))),
      );

      expect(address).toBe(`/stylesheet/markdown/${Str.repeat("a", 16)}`);
    }),
  );

  it.effect("names the slot and the content hash, never a path or file name", () =>
    Effect.gen(function* () {
      const address = yield* stylesheetAddress("markdown", bytes("body { color: red }"));

      expect(address).toMatch(/^\/stylesheet\/markdown\/[0-9a-f]{16}$/u);
    }).pipe(Effect.provide(Digest.layerWebCrypto)),
  );

  it.effect("changes when the content changes and stays for the same content", () =>
    Effect.gen(function* () {
      const first = yield* stylesheetAddress("code", bytes("a { color: red }"));
      const same = yield* stylesheetAddress("code", bytes("a { color: red }"));
      const changed = yield* stylesheetAddress("code", bytes("a { color: blue }"));

      expect(same).toBe(first);
      expect(changed).not.toBe(first);
    }).pipe(Effect.provide(Digest.layerWebCrypto)),
  );

  it.effect("keeps the two slots apart", () =>
    Effect.gen(function* () {
      const markdown = yield* stylesheetAddress("markdown", bytes("x"));
      const code = yield* stylesheetAddress("code", bytes("x"));

      expect(markdown).not.toBe(code);
    }).pipe(Effect.provide(Digest.layerWebCrypto)),
  );
});
