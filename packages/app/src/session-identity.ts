// @effect-diagnostics unstableApiUsage:off
import { Effect } from "effect";
import { SecureRandom } from "effect/crypto";

/**
 * One mint site, one opaque value. PT-5 later attaches a token to the page
 * address; no consumer parses, rebuilds, or logs this id.
 */
export const mintSessionId: Effect.Effect<string, never, SecureRandom.SecureRandom> = Effect.gen(
  function* () {
    const random = yield* SecureRandom.SecureRandom;
    return yield* random.uuidV4();
  },
);

export type TokenAndOrigin = {
  readonly expected: string;
  readonly provided: string | null;
  /** The request's `Origin` header; `null` when the client sent none. */
  readonly origin: string | null;
};

const LOOPBACK_ORIGIN = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/u;

/**
 * The one token-and-origin predicate. A missing `Origin` is a same-origin
 * navigation; a present one must be loopback, so a page served from elsewhere
 * cannot read the document even if it learns the token.
 */
export const tokenAndOriginMatch = (input: TokenAndOrigin): boolean =>
  input.expected !== "" &&
  input.provided === input.expected &&
  (input.origin === null || LOOPBACK_ORIGIN.test(input.origin));
