// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics strictEffectProvide:off
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";
import { describe, expect } from "vitest";

import { mintSessionId } from "./session-identity.ts";

/** A secure-random double: sixteen fixed bytes, so its UUIDv4 is fixed too. */
const fixedRandom = (): SecureRandom.SecureRandom["Service"] =>
  SecureRandom.make(() => Uint8Array.from({ length: 16 }, (_, index) => index));

describe("mintSessionId", () => {
  it.effect("mints the secure-random service's uuid as text", () =>
    Effect.gen(function* () {
      const random = fixedRandom();
      const expected = yield* random.uuidV4();

      const id = yield* mintSessionId.pipe(
        Effect.provideService(SecureRandom.SecureRandom, random),
      );

      expect(id).toBe(expected);
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
    }),
  );

  it.effect("mints a distinct, non-empty opaque string per call", () =>
    Effect.gen(function* () {
      const first = yield* mintSessionId;
      const second = yield* mintSessionId;

      expect(first.length).toBeGreaterThan(0);
      expect(second.length).toBeGreaterThan(0);
      expect(first).not.toBe(second);
      expect(first).not.toContain("/");
      expect(second).not.toContain("/");
    }).pipe(Effect.provide(SecureRandom.layerWebCrypto)),
  );
});
