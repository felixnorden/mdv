import { Cache, Duration, Exit, Match, type Effect } from "effect";

import type { MentionKey, MentionOutcome } from "./resolver.ts";

/** One process-wide memo: 512 entries, success 1 h, failure 30 s. */
export const MENTION_CACHE_CAPACITY = 512;
export const MENTION_SUCCESS_TTL_MS = 60 * 60 * 1000;
export const MENTION_FAILURE_TTL_MS = 30 * 1000;

export const createMentionCache = (options: {
  readonly lookup: (key: MentionKey) => Effect.Effect<MentionOutcome>;
  readonly capacity: number;
  readonly successTtlMillis: number;
  readonly failureTtlMillis: number;
}) =>
  Cache.makeWith(options.lookup, {
    capacity: options.capacity,
    // Entries are outcomes, so every lookup is a successful exit. The TTL reads
    // the value's tag. `Cache.set` applies this same function, which is how a
    // deadline miss is written.
    timeToLive: (exit) => {
      if (!Exit.isSuccess(exit)) return Duration.millis(options.failureTtlMillis);
      return Match.value(exit.value).pipe(
        Match.tag("resolved", () => Duration.millis(options.successTtlMillis)),
        Match.tag("pending", () => Duration.millis(options.failureTtlMillis)),
        Match.tag("unresolved", () => Duration.millis(options.failureTtlMillis)),
        Match.exhaustive,
      );
    },
  });
