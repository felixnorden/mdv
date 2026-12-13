// @effect-diagnostics unstableApiUsage:off strictEffectProvide:off
import { it } from "@effect/vitest";
import { Effect, Layer, String as Str } from "effect";
import { Digest } from "effect/crypto";
import type { ElementContent } from "hast";
import { describe, expect } from "vitest";

import { hashBlock } from "./hash.ts";
import { optionsHash, defaultRenderOptions } from "./options.ts";

const text = (value: string): ElementContent => ({ type: "text", value });

const tree = (value: string): ElementContent[] => [
  {
    type: "element",
    tagName: "p",
    properties: {},
    children: [text(value)],
  },
];

/** A digest double answering one fixed hex and recording every call. */
const digestOf = (hex: string) => {
  const calls: Array<{ readonly algorithm: Digest.Algorithm; readonly data: Uint8Array }> = [];
  const service = Digest.Digest.of({
    digest: Effect.fn("Digest.Digest.digest")(function* () {
      return yield* Effect.succeed(new Uint8Array());
    }),
    digestHex: Effect.fn("Digest.Digest.digestHex")(function* (algorithm, data) {
      calls.push({ algorithm, data });
      return yield* Effect.succeed(hex);
    }),
  });

  return { calls, layer: Layer.succeed(Digest.Digest, service) };
};

const saltOf = optionsHash(defaultRenderOptions).pipe(Effect.provide(Digest.layerWebCrypto));

describe("hashBlock", () => {
  it.effect("slices the digest service's hex to sixteen characters", () =>
    Effect.gen(function* () {
      const recording = digestOf(Str.repeat("f", 64));

      const hash = yield* hashBlock(tree("hi"), "salt").pipe(Effect.provide(recording.layer));

      expect(hash).toBe("ffffffffffffffff");
      expect(recording.calls).toHaveLength(1);
      expect(recording.calls[0]?.algorithm.name).toBe("SHA-256");
    }),
  );

  it.effect("is stable for the same subtree and salt", () =>
    Effect.gen(function* () {
      const salt = yield* saltOf;
      const first = yield* hashBlock(tree("hello"), salt);
      const second = yield* hashBlock(tree("hello"), salt);

      expect(first).toBe(second);
      expect(first).toMatch(/^[0-9a-f]{16}$/);
    }).pipe(Effect.provide(Digest.layerWebCrypto)),
  );

  it.effect("changes when the salt changes", () =>
    Effect.gen(function* () {
      const salt = yield* saltOf;
      const otherSalt = yield* optionsHash({ ...defaultRenderOptions, breaks: true });

      const here = yield* hashBlock(tree("hello"), salt);
      const elsewhere = yield* hashBlock(tree("hello"), otherSalt);

      expect(here).not.toBe(elsewhere);
    }).pipe(Effect.provide(Digest.layerWebCrypto)),
  );

  it.effect("changes when the subtree text changes", () =>
    Effect.gen(function* () {
      const salt = yield* saltOf;

      const first = yield* hashBlock(tree("hello"), salt);
      const second = yield* hashBlock(tree("hello!"), salt);

      expect(first).not.toBe(second);
    }).pipe(Effect.provide(Digest.layerWebCrypto)),
  );

  it.effect("is order-sensitive", () =>
    Effect.gen(function* () {
      const salt = yield* saltOf;
      const first = tree("a").concat(tree("b"));
      const second = tree("b").concat(tree("a"));

      const firstHash = yield* hashBlock(first, salt);
      const secondHash = yield* hashBlock(second, salt);

      expect(firstHash).not.toBe(secondHash);
    }).pipe(Effect.provide(Digest.layerWebCrypto)),
  );
});
