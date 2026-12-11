// @effect-diagnostics unstableApiUsage:off
import { Effect, String as Str } from "effect";
import { Digest } from "effect/crypto";

/**
 * A configured stylesheet's address: the slot and the first 16 hex of the
 * file's SHA-256. No path or file name appears in the URL (G-48).
 */
export type StylesheetSlot = "markdown" | "code";

export const stylesheetAddress = Effect.fnUntraced(function* (
  slot: StylesheetSlot,
  bytes: Uint8Array,
): Effect.fn.Return<string, never, Digest.Digest> {
  const digest = yield* Digest.Digest;
  const hex = yield* digest.digestHex(Digest.sha256, bytes);
  return `/stylesheet/${slot}/${Str.slice(hex, 0, 16)}`;
});
