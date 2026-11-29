// @effect-diagnostics unstableApiUsage:off
import { Effect } from "effect";
import { Digest } from "effect/crypto";

/**
 * A configured stylesheet's address: the slot and the first 16 hex of the
 * file's SHA-256. No path or file name appears in the URL (G-48).
 */
export type StylesheetSlot = "markdown" | "code";

export const stylesheetAddress = (
  slot: StylesheetSlot,
  bytes: Uint8Array,
): Effect.Effect<string, never, Digest.Digest> =>
  Effect.gen(function* () {
    const digest = yield* Digest.Digest;
    const hex = yield* digest.digestHex(Digest.sha256, bytes);
    return `/stylesheet/${slot}/${hex.slice(0, 16)}`;
  });
