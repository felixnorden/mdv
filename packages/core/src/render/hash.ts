// @effect-diagnostics unstableApiUsage:off
import { Effect, String as Str } from "effect";
import { Digest } from "effect/crypto";
import type { ElementContent } from "hast";
import { toHtml } from "hast-util-to-html";

/**
 * Hash the exact subtree the client receives, salted with the options hash. The
 * hash is taken last so it always means "the client would display exactly this".
 *
 * The digest service, not `Bun.hash`: the bytes are the ones the synchronous
 * `node:crypto` version hashed, so every block id keeps its value.
 */
export const hashBlock = Effect.fnUntraced(function* (
  hast: readonly ElementContent[],
  optionsHash: string,
): Effect.fn.Return<string, never, Digest.Digest> {
  const digest = yield* Digest.Digest;
  const hex = yield* digest.digestHex(
    Digest.sha256,
    new TextEncoder().encode(`${toHtml([...hast])}\u0000${optionsHash}`),
  );
  return Str.slice(hex, 0, 16);
});
