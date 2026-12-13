// @effect-diagnostics strictEffectProvide:off
// A test is the entry point: it builds the resolver's layer and supplies it once.
import { it } from "@effect/vitest";
import {
  Array as Arr,
  ConfigProvider,
  Deferred,
  Effect,
  Fiber,
  Layer,
  String as Str,
} from "effect";
import { TestClock } from "effect/testing";
import { describe, expect } from "vitest";

import type { MentionKey, MentionOutcome } from "./resolver.ts";
import { MentionResolver, MentionResolverOfflineLayer, MentionResolverLayer } from "./resolver.ts";
import type { MentionLookupRequest, MentionLookupResponse, MentionTransport } from "./transport.ts";

const SCOPE = "123456789012345678";
const TOKEN = "token";
const NOW = 1_712_345_678_000 + 7_200_000;

const userKey = (id = "123456789012345678"): MentionKey => ({
  provider: "discord",
  kind: "user",
  id,
  scope: SCOPE,
});

const channelKey: MentionKey = {
  provider: "discord",
  kind: "channel",
  id: "987654321098765432",
  scope: SCOPE,
};

const roleKey = (id: string): MentionKey => ({
  provider: "discord",
  kind: "role",
  id,
  scope: SCOPE,
});

const emojiKey: MentionKey = {
  provider: "discord",
  kind: "emoji",
  id: "111111111111111111",
  scope: SCOPE,
  name: "blob",
  animated: false,
};

const timestampKey: MentionKey = {
  provider: "discord",
  kind: "timestamp",
  id: "1712345678",
  scope: SCOPE,
  instant: 1712345678,
  style: "R",
};

const keyWithoutScope = (kind: MentionKey["kind"], id: string): MentionKey => ({
  provider: "discord",
  kind,
  id,
});

const DiscordTokenConfigLayer = ConfigProvider.layer(
  ConfigProvider.fromUnknown({ DISCORD_TOKEN: TOKEN }),
);
const NoDiscordTokenConfigLayer = ConfigProvider.layer(ConfigProvider.fromUnknown({}));

const recordingTransport = (answer: (request: MentionLookupRequest) => MentionLookupResponse) => {
  const calls: MentionLookupRequest[] = [];
  const roleCalls: MentionLookupRequest[] = [];
  const transport: MentionTransport = {
    lookup: (request) =>
      Effect.sync(() => {
        calls.push(request);
        return answer(request);
      }),
    roles: (request) =>
      Effect.sync(() => {
        roleCalls.push(request);
        return answer(request);
      }),
  };
  return { calls, roleCalls, transport };
};

const failingTransport = () => recordingTransport(() => ({ _tag: "failed" as const }));

const resolveWith = (
  ResolverTestLayer: Layer.Layer<MentionResolver>,
  batch: readonly MentionKey[],
): Effect.Effect<readonly MentionOutcome[]> =>
  Effect.gen(function* () {
    const resolver = yield* MentionResolver;
    return yield* resolver.resolve(batch);
  }).pipe(Effect.provide(ResolverTestLayer));

describe("MentionResolver", () => {
  it.effect("answers ResolverOfflineLayer-tier kinds without touching the transport", () => {
    const { calls, transport } = failingTransport();

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
        [emojiKey, timestampKey],
      );

      expect(outcomes).toEqual([
        { _tag: "resolved", chip: { _tag: "emoji", name: "blob" } },
        { _tag: "resolved", chip: { _tag: "text", text: "2 hours ago" } },
      ]);
      expect(calls).toEqual([]);
    });
  });

  it.effect(
    "the ResolverOfflineLayer ResolverTestLayer has no transport and answers identity keys itself",
    () => {
      // The static type is the proof: this ResolverTestLayer composes no `MentionTransport`.
      const ResolverOfflineLayer: Layer.Layer<MentionResolver> = MentionResolverOfflineLayer;
      expect(MentionResolverOfflineLayer).toBe(MentionResolverOfflineLayer);

      return Effect.gen(function* () {
        const outcomes = yield* resolveWith(ResolverOfflineLayer, [
          userKey(),
          channelKey,
          roleKey("111222333444555666"),
        ]);

        expect(outcomes).toEqual([
          { _tag: "unresolved", reason: "offline_export" },
          { _tag: "unresolved", reason: "offline_export" },
          { _tag: "unresolved", reason: "offline_export" },
        ]);
      });
    },
  );

  it.effect("resolves a user to a handle and builds the adapter's request", () => {
    const { calls, transport } = recordingTransport(() => ({
      _tag: "answer",
      payload: { global_name: "Ada", username: "ada_old" },
    }));

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
          DiscordTokenConfigLayer,
        ),
        [userKey()],
      );

      expect(outcomes).toEqual([{ _tag: "resolved", chip: { _tag: "handle", handle: "Ada" } }]);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.url).toBe("https://discord.com/api/v10/users/123456789012345678");
      expect(calls[0]?.headers.Authorization).toBe(`Bot ${TOKEN}`);
      expect(calls[0]?.headers["User-Agent"]).toBeDefined();
    });
  });

  it.effect("falls back to the username when there is no global name", () => {
    const { transport } = recordingTransport(() => ({
      _tag: "answer",
      payload: { global_name: null, username: "grace" },
    }));

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
          DiscordTokenConfigLayer,
        ),
        [userKey()],
      );

      expect(outcomes).toEqual([{ _tag: "resolved", chip: { _tag: "handle", handle: "grace" } }]);
    });
  });

  it.effect("a missing credential leaves identity mentions unresolved and sends nothing", () => {
    const { calls, transport } = failingTransport();

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
          NoDiscordTokenConfigLayer,
        ),
        [userKey(), channelKey],
      );

      expect(outcomes).toEqual([
        { _tag: "unresolved", reason: "credentials_missing" },
        { _tag: "unresolved", reason: "credentials_missing" },
      ]);
      expect(calls).toEqual([]);
    });
  });

  it.effect("one deduplicated key is one request, and a second batch reads the cache", () => {
    const { calls, transport } = recordingTransport(() => ({
      _tag: "answer",
      payload: { username: "ada" },
    }));

    return Effect.gen(function* () {
      const resolver = yield* MentionResolver;
      yield* resolver.resolve([userKey()]);
      yield* resolver.resolve([userKey()]);

      expect(calls).toHaveLength(1);
    }).pipe(
      Effect.provide(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
          DiscordTokenConfigLayer,
        ),
      ),
    );
  });

  it.effect(
    "a failed lookup is not re-requested inside the failure window and recovers after it",
    () => {
      const answer = { current: false };
      const { calls, transport } = recordingTransport(() =>
        answer.current ? { _tag: "answer", payload: { username: "ada" } } : { _tag: "failed" },
      );

      return Effect.gen(function* () {
        const resolver = yield* MentionResolver;
        const first = yield* resolver.resolve([userKey()]);
        const second = yield* resolver.resolve([userKey()]);
        yield* TestClock.adjust("31 seconds");
        answer.current = true;
        const third = yield* resolver.resolve([userKey()]);

        expect(first).toEqual([{ _tag: "unresolved", reason: "lookup_failed" }]);
        expect(second).toEqual(first);
        expect(calls).toHaveLength(2);
        expect(third).toEqual([{ _tag: "resolved", chip: { _tag: "handle", handle: "ada" } }]);
      }).pipe(
        Effect.provide(
          Layer.merge(
            MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
            DiscordTokenConfigLayer,
          ),
        ),
      );
    },
  );

  it.effect("one deadline bounds the whole batch and a late key stays unresolved", () => {
    const calls: MentionLookupRequest[] = [];
    let answer = false;
    const transport: MentionTransport = {
      lookup: Effect.fnUntraced(function* (request: MentionLookupRequest) {
        calls.push(request);
        if (!answer) return yield* Effect.never;
        return { _tag: "answer", payload: { username: "ada" } } as const;
      }),
      roles: () => Effect.never,
    };

    return Effect.gen(function* () {
      const resolver = yield* MentionResolver;

      const fiber = yield* resolver.resolve([userKey()]).pipe(Effect.forkChild);
      yield* Effect.yieldNow;
      yield* TestClock.adjust("5 millis");
      const first = yield* Fiber.join(fiber);
      expect(first).toEqual([{ _tag: "unresolved", reason: "lookup_failed" }]);
      expect(calls).toHaveLength(1);

      const second = yield* resolver.resolve([userKey()]);
      expect(second).toEqual(first);
      expect(calls).toHaveLength(1);

      yield* TestClock.adjust("31 seconds");
      answer = true;
      const third = yield* resolver.resolve([userKey()]);
      expect(third).toEqual([{ _tag: "resolved", chip: { _tag: "handle", handle: "ada" } }]);
    }).pipe(
      Effect.provide(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
          DiscordTokenConfigLayer,
        ),
      ),
    );
  });

  it.effect("the deadline keeps the keys that already answered", () => {
    const calls: string[] = [];
    const transport: MentionTransport = {
      lookup: (request) =>
        Str.endsWith(request.url, userKey().id)
          ? Effect.sync(() => {
              calls.push(request.url);
              return { _tag: "answer", payload: { username: "ada" } } as const;
            })
          : Effect.sync(() => {
              calls.push(request.url);
              return { _tag: "rateLimited" } as const;
            }).pipe(Effect.flatMap(() => Effect.never)),
      roles: () => Effect.never,
    };

    return Effect.gen(function* () {
      const resolver = yield* MentionResolver;
      const fiber = yield* resolver.resolve([userKey(), channelKey]).pipe(Effect.forkChild);
      yield* Effect.yieldNow;
      yield* TestClock.adjust("5 millis");
      const outcomes = yield* Fiber.join(fiber);

      expect(outcomes[0]).toEqual({
        _tag: "resolved",
        chip: { _tag: "handle", handle: "ada" },
      });
      expect(outcomes[1]).toEqual({ _tag: "unresolved", reason: "lookup_failed" });
      expect(calls).toHaveLength(2);
    }).pipe(
      Effect.provide(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
          DiscordTokenConfigLayer,
        ),
      ),
    );
  });

  it.effect("a cached answer is not shown without a credential", () => {
    const { calls, transport } = recordingTransport(() => ({
      _tag: "answer",
      payload: { username: "ada" },
    }));

    return Effect.gen(function* () {
      const resolver = yield* MentionResolver;
      const resolved = yield* resolver
        .resolve([userKey()])
        .pipe(
          Effect.provideService(
            ConfigProvider.ConfigProvider,
            ConfigProvider.fromUnknown({ DISCORD_TOKEN: TOKEN }),
          ),
        );
      expect(resolved).toEqual([{ _tag: "resolved", chip: { _tag: "handle", handle: "ada" } }]);

      const empty = yield* resolver
        .resolve([userKey()])
        .pipe(
          Effect.provideService(
            ConfigProvider.ConfigProvider,
            ConfigProvider.fromUnknown({ DISCORD_TOKEN: "" }),
          ),
        );
      expect(empty).toEqual([{ _tag: "unresolved", reason: "credentials_missing" }]);

      const blank = yield* resolver
        .resolve([userKey()])
        .pipe(
          Effect.provideService(
            ConfigProvider.ConfigProvider,
            ConfigProvider.fromUnknown({ DISCORD_TOKEN: "  " }),
          ),
        );
      expect(blank).toEqual([{ _tag: "unresolved", reason: "credentials_missing" }]);
      expect(calls).toHaveLength(1);
    }).pipe(Effect.provide(MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 })));
  });

  it.effect("an answer with no usable name is a failed lookup", () => {
    const { transport } = recordingTransport(() => ({ _tag: "answer", payload: {} }));

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
          DiscordTokenConfigLayer,
        ),
        [userKey()],
      );

      expect(outcomes).toEqual([{ _tag: "unresolved", reason: "lookup_failed" }]);
    });
  });

  it.effect("at most eight lookups are in flight at once", () =>
    Effect.gen(function* () {
      const gate = yield* Deferred.make<void>();
      const inFlight = { current: 0, max: 0 };
      const transport: MentionTransport = {
        lookup: Effect.fnUntraced(function* () {
          inFlight.current += 1;
          inFlight.max = Math.max(inFlight.max, inFlight.current);
          yield* Deferred.await(gate);
          inFlight.current -= 1;
          return { _tag: "answer", payload: { username: "ada" } } as const;
        }),
        roles: () => Effect.never,
      };
      const ResolverTestLayer = Layer.merge(
        MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 1_000 }),
        DiscordTokenConfigLayer,
      );

      return yield* Effect.gen(function* () {
        const resolver = yield* MentionResolver;
        const keys = Array.from({ length: 9 }, (_, index) => userKey(`12345678901234567${index}`));
        const fiber = yield* resolver.resolve(keys).pipe(Effect.forkChild);
        yield* Effect.yieldNow;
        yield* Effect.yieldNow;

        expect(inFlight.max).toBe(8);

        yield* Deferred.succeed(gate, undefined);
        const outcomes = yield* Fiber.join(fiber);

        expect(outcomes).toHaveLength(9);
        expect(Arr.every(outcomes, (outcome) => outcome._tag === "resolved")).toBe(true);
        expect(inFlight.max).toBe(8);
      }).pipe(Effect.provide(ResolverTestLayer));
    }),
  );

  it.effect("a user lookup needs no scope and a role without one is scope_missing", () => {
    const { calls, roleCalls, transport } = recordingTransport(() => ({
      _tag: "answer" as const,
      payload: { username: "ada" },
    }));

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 50 }),
          DiscordTokenConfigLayer,
        ),
        [
          keyWithoutScope("user", "123456789012345678"),
          keyWithoutScope("role", "111222333444555666"),
        ],
      );

      expect(outcomes).toEqual([
        { _tag: "resolved", chip: { _tag: "handle", handle: "ada" } },
        { _tag: "unresolved", reason: "scope_missing" },
      ]);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.url).toBe("https://discord.com/api/v10/users/123456789012345678");
      expect(roleCalls).toEqual([]);
    });
  });

  it.effect("a role without a scope needs no credential", () => {
    const { calls, roleCalls, transport } = failingTransport();

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 50 }),
          NoDiscordTokenConfigLayer,
        ),
        [keyWithoutScope("role", "111222333444555666")],
      );

      expect(outcomes).toEqual([{ _tag: "unresolved", reason: "scope_missing" }]);
      expect(calls).toEqual([]);
      expect(roleCalls).toEqual([]);
    });
  });

  it.effect("role lookups fetch the guild map once per scope", () => {
    const { roleCalls, calls, transport } = recordingTransport((request) =>
      Str.includes(request.url, "/roles")
        ? {
            _tag: "answer",
            payload: [
              { id: "111222333444555666", name: "mods" },
              { id: "222333444555666777", name: "devs" },
              { id: "333444555666777888", name: "ops" },
            ],
          }
        : { _tag: "failed" },
    );

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 50 }),
          DiscordTokenConfigLayer,
        ),
        [
          roleKey("111222333444555666"),
          roleKey("222333444555666777"),
          roleKey("333444555666777888"),
        ],
      );

      expect(outcomes).toEqual([
        { _tag: "resolved", chip: { _tag: "handle", handle: "mods" } },
        { _tag: "resolved", chip: { _tag: "handle", handle: "devs" } },
        { _tag: "resolved", chip: { _tag: "handle", handle: "ops" } },
      ]);
      expect(roleCalls).toHaveLength(1);
      expect(roleCalls[0]?.url).toBe(`https://discord.com/api/v10/guilds/${SCOPE}/roles`);
      expect(roleCalls[0]?.headers.Authorization).toBe(`Bot ${TOKEN}`);
      expect(calls).toEqual([]);
    });
  });

  it.effect("a role id absent from the guild map is a failed lookup", () => {
    const { transport } = recordingTransport((request) =>
      Str.includes(request.url, "/roles")
        ? { _tag: "answer", payload: [{ id: "111222333444555666", name: "mods" }] }
        : { _tag: "failed" },
    );

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 50 }),
          DiscordTokenConfigLayer,
        ),
        [roleKey("999222333444555666")],
      );

      expect(outcomes).toEqual([{ _tag: "unresolved", reason: "lookup_failed" }]);
    });
  });

  it.effect("a rate-limited answer and a rejected credential are different outcomes", () => {
    const transport: MentionTransport = {
      lookup: (request) =>
        Effect.succeed(
          Str.endsWith(request.url, "123456789012345678")
            ? ({ _tag: "rateLimited" } as const)
            : Str.endsWith(request.url, "223456789012345678")
              ? ({ _tag: "rejected" } as const)
              : ({ _tag: "failed" } as const),
        ),
      roles: () => Effect.never,
    };

    return Effect.gen(function* () {
      const outcomes = yield* resolveWith(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 50 }),
          DiscordTokenConfigLayer,
        ),
        [
          userKey("123456789012345678"),
          userKey("223456789012345678"),
          userKey("323456789012345678"),
        ],
      );

      expect(outcomes).toEqual([
        { _tag: "unresolved", reason: "rate_limited" },
        { _tag: "unresolved", reason: "credentials_rejected" },
        { _tag: "unresolved", reason: "lookup_failed" },
      ]);
    });
  });

  it.effect("ResolverOfflineLayer-tier answers bypass the transport entirely", () => {
    const { calls, transport } = failingTransport();

    return Effect.gen(function* () {
      const resolver = yield* MentionResolver;
      const first = yield* resolver.resolve([emojiKey, timestampKey]);
      const second = yield* resolver.resolve([emojiKey, timestampKey]);

      expect(first).toEqual(second);
      expect(calls).toEqual([]);
    }).pipe(
      Effect.provide(
        Layer.merge(
          MentionResolverLayer({ transport, now: () => NOW, budgetMillis: 5 }),
          DiscordTokenConfigLayer,
        ),
      ),
    );
  });
});
