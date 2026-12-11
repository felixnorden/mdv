import {
  Array as Arr,
  Cache,
  Clock,
  Config,
  Context,
  Duration,
  Effect,
  Layer,
  Option,
  Ref,
  String as Str,
} from "effect";

import {
  MENTION_ADAPTERS,
  rolesMapOf,
  type InstantStyle,
  type MentionKind,
  type MentionTokenShape,
} from "./adapters.ts";
import {
  MENTION_CACHE_CAPACITY,
  MENTION_FAILURE_TTL_MS,
  MENTION_SUCCESS_TTL_MS,
  createMentionCache,
} from "./cache.ts";
import { formatInstant } from "./instant.ts";
import type { MentionProfile } from "./profile.ts";
import type { DiagnosticReason } from "./reasons.ts";
import type { MentionLookupRequest, MentionTransport } from "./transport.ts";

/** The one aggregate lookup budget, in milliseconds. */
export const FANOUT_BUDGET_MS = 1_500;

/** The most lookups in flight at once. */
export const FANOUT_CONCURRENCY = 8;

/** What an occurrence shows once it has an answer. */
export type MentionChip =
  | { readonly _tag: "text"; readonly text: string }
  | { readonly _tag: "emoji"; readonly name: string }
  | { readonly _tag: "handle"; readonly handle: string };

export type MentionOutcome =
  | { readonly _tag: "resolved"; readonly chip: MentionChip }
  | { readonly _tag: "pending" }
  | { readonly _tag: "unresolved"; readonly reason: DiagnosticReason };

/** One deduplicated occurrence key; offline shapes carry what the answer needs. */
export type MentionKey = {
  readonly provider: string;
  readonly kind: MentionKind;
  readonly id: string;
  /** The guild a role lookup reads; absent when the profile omitted it. */
  readonly scope?: string;
  readonly name?: string;
  readonly animated?: boolean;
  readonly instant?: number;
  readonly style?: InstantStyle;
};

export const mentionKeyOf = (token: MentionTokenShape, profile: MentionProfile): MentionKey => ({
  provider: profile.provider,
  kind: token.kind,
  id: token.id,
  ...(profile.scope === undefined ? {} : { scope: profile.scope }),
  ...(token.name === undefined ? {} : { name: token.name }),
  ...(token.animated === undefined ? {} : { animated: token.animated }),
  ...(token.instant === undefined ? {} : { instant: token.instant }),
  ...(token.style === undefined ? {} : { style: token.style }),
});

/** The cache key: the four provider facts and nothing an answer could change. */
export const mentionKeyId = (key: MentionKey): string =>
  Arr.join([key.provider, key.kind, key.id, key.scope ?? ""], "\u0000");

/**
 * The batch and assembly key. Offline shapes carry what their answer shows, so a
 * timestamp with a style and one without stay two occurrences with two answers.
 */
export const mentionKeySignature = (key: MentionKey): string =>
  Arr.join(
    [
      mentionKeyId(key),
      key.name ?? "",
      key.animated === true ? "animated" : "",
      key.instant === undefined ? "" : String(key.instant),
      key.style ?? "",
    ],
    "\u0000",
  );

/** Kinds answered from the token and arithmetic, never from a provider. */
export const isOfflineKind = (kind: MentionKind): boolean =>
  kind === "emoji" || kind === "timestamp";

const adapterOf = (key: MentionKey) => MENTION_ADAPTERS[key.provider];

export const unresolved = (reason: DiagnosticReason): MentionOutcome => ({
  _tag: "unresolved",
  reason,
});

export const resolved = (chip: MentionChip): MentionOutcome => ({ _tag: "resolved", chip });

/** A printing surface's answer for a lookup key: it has no transport at all. */
export const OFFLINE_EXPORT = unresolved("offline_export");

const offlineOutcome = (key: MentionKey, nowMillis: number): MentionOutcome => {
  if (key.kind === "emoji") {
    return resolved({ _tag: "emoji", name: key.name ?? key.id });
  }
  if (key.kind === "timestamp") {
    return resolved({
      _tag: "text",
      text: formatInstant({
        instant: key.instant ?? 0,
        style: key.style ?? "f",
        nowMillis,
      }),
    });
  }
  return OFFLINE_EXPORT;
};

/** The non-blocking first pass: offline shapes resolve now, lookups stay pending. */
export const deferredOutcome = (key: MentionKey, nowMillis: number): MentionOutcome =>
  isOfflineKind(key.kind) ? offlineOutcome(key, nowMillis) : { _tag: "pending" };

const nonBlank = (value: string): string | null => {
  const trimmed = Str.trim(value);
  return trimmed === "" ? null : trimmed;
};

export type MentionResolve = (
  batch: readonly MentionKey[],
) => Effect.Effect<readonly MentionOutcome[]>;

/**
 * One total service: a resolution never fails a render, and an offline surface
 * answers lookup keys itself instead of being handed a transport it may not use.
 */
export class MentionResolver extends Context.Service<
  MentionResolver,
  { readonly resolve: MentionResolve }
>()("@mdv/core/mention/resolver/MentionResolver") {
  /** No `Config` import and no transport on this path: the printing tier cannot look up. */
  static readonly layerOffline: Layer.Layer<MentionResolver> = Layer.succeed(
    MentionResolver,
    MentionResolver.of({
      resolve: Effect.fnUntraced(function* (batch) {
        const nowMillis = yield* Clock.currentTimeMillis;
        return Arr.map(batch, (key) => offlineOutcome(key, nowMillis));
      }),
    }),
  );

  /** The interactive tier: reads `DISCORD_TOKEN` through `Config`, once per batch. */
  static readonly layerOf = (options: {
    readonly transport: MentionTransport;
    readonly now?: () => number;
    /** The one aggregate deadline. Tests pass a few milliseconds; production 1.5 s. */
    readonly budgetMillis?: number;
  }): Layer.Layer<MentionResolver> =>
    Layer.unwrap(
      Effect.gen(function* () {
        const pinnedNow = options.now;
        /**
         * The runtime's clock, unless the caller pinned one. The seam stays a
         * plain function, so a test's `now: () => NOW` reads as it always did.
         */
        const readNow = (): Effect.Effect<number> =>
          pinnedNow === undefined ? Clock.currentTimeMillis : Effect.sync(pinnedNow);
        const budget = options.budgetMillis ?? FANOUT_BUDGET_MS;
        const transport = options.transport;
        // The token is read once per batch and before any cache read, so a chip
        // answered by an earlier credentialled render never appears without it.
        const state: {
          credential: string | null;
          roleMaps: Map<string, Map<string, string>>;
        } = { credential: null, roleMaps: new Map() };

        const lookupOne = (key: MentionKey): Effect.Effect<MentionOutcome> => {
          const adapter = adapterOf(key);
          if (adapter === undefined) return Effect.succeed(unresolved("lookup_failed"));

          if (key.kind === "role") {
            const scope = key.scope;
            if (scope === undefined) return Effect.succeed(unresolved("scope_missing"));
            const roles = state.roleMaps.get(scope);
            return Effect.succeed(
              roles === undefined
                ? unresolved("lookup_failed")
                : adapter.mapResponse(key, { _tag: "answer", payload: roles }),
            );
          }
          if (isOfflineKind(key.kind))
            return readNow().pipe(Effect.map((millis) => offlineOutcome(key, millis)));

          const credential = state.credential;
          if (credential === null) return Effect.succeed(unresolved("credentials_missing"));

          return transport
            .lookup(adapter.request(key, credential))
            .pipe(Effect.map((response) => adapter.mapResponse(key, response)));
        };

        const cache = yield* createMentionCache({
          lookup: lookupOne,
          capacity: MENTION_CACHE_CAPACITY,
          successTtlMillis: MENTION_SUCCESS_TTL_MS,
          failureTtlMillis: MENTION_FAILURE_TTL_MS,
        });

        const lookupAll = Effect.fnUntraced(function* (
          batch: readonly MentionKey[],
          indexes: readonly number[],
          credential: string,
        ): Effect.fn.Return<ReadonlyMap<number, MentionOutcome>> {
          const settled = yield* Ref.make(new Map<number, MentionOutcome>());
          const record = (index: number, outcome: MentionOutcome) =>
            Ref.update(settled, (map) => {
              const next = new Map(map);
              next.set(index, outcome);
              return next;
            });
          const distinct = new Set(Arr.map(indexes, (index) => mentionKeyId(batch[index]))).size;

          const work = Effect.gen(function* () {
            // The guild map is a pre-pass inside the one deadline and outside
            // the eight-slot pool: one call per distinct scope.
            const rolesByScope = new Map<string, number[]>();
            for (const index of indexes) {
              const key = batch[index];
              if (key === undefined || key.kind !== "role" || key.scope === undefined) continue;
              const list = rolesByScope.get(key.scope) ?? [];
              list.push(index);
              rolesByScope.set(key.scope, list);
            }

            for (const [scope, roleIndexes] of rolesByScope) {
              const first = batch[roleIndexes[0] ?? -1];
              const adapter = first === undefined ? undefined : adapterOf(first);
              if (adapter === undefined) continue;

              const request: MentionLookupRequest = {
                ...adapter.rolesRequest(scope, credential),
                count: distinct,
              };
              const response = yield* transport.roles(request);
              if (response._tag === "answer") {
                state.roleMaps.set(scope, rolesMapOf(response.payload));
                continue;
              }
              for (const index of roleIndexes) {
                const key = batch[index];
                if (key === undefined) continue;
                const outcome = adapter.mapResponse(key, response);
                yield* Cache.set(cache, key, outcome);
                yield* record(index, outcome);
              }
            }

            const requests = Arr.map(indexes, (index) => {
              const key = batch[index];
              return Cache.get(cache, key).pipe(Effect.tap((outcome) => record(index, outcome)));
            });
            yield* Effect.all(requests, {
              concurrency: FANOUT_CONCURRENCY,
              discard: true,
            });
          });

          yield* work.pipe(Effect.timeout(Duration.millis(budget)), Effect.ignore);

          const reached = yield* Ref.get(settled);
          const missed = Arr.filter(indexes, (index) => !reached.has(index));
          yield* Effect.forEach(
            missed,
            (index) => Cache.set(cache, batch[index], unresolved("lookup_failed")),
            { concurrency: 1, discard: true },
          );

          return new Map(
            Arr.map(indexes, (index) => [index, reached.get(index) ?? unresolved("lookup_failed")]),
          );
        });

        const resolve: MentionResolve = Effect.fnUntraced(function* (batch) {
          const nowMillis = yield* readNow();
          const answers = new Map<number, MentionOutcome>();
          const lookupIndexes: number[] = [];

          for (const [index, key] of batch.entries()) {
            if (isOfflineKind(key.kind)) answers.set(index, offlineOutcome(key, nowMillis));
            else if (key.kind === "role" && key.scope === undefined)
              answers.set(index, unresolved("scope_missing"));
            else lookupIndexes.push(index);
          }

          if (lookupIndexes.length > 0) {
            const token = yield* Config.option(Config.String("DISCORD_TOKEN")).pipe(
              // A provider that cannot answer is a missing credential, not a
              // failed render: the resolver's contract is total.
              Effect.orElseSucceed(() => Option.none<string>()),
            );
            const credential = Option.isSome(token) ? nonBlank(token.value) : null;

            if (credential === null) {
              for (const index of lookupIndexes) {
                answers.set(index, unresolved("credentials_missing"));
              }
            } else {
              state.credential = credential;
              const outcomes = yield* lookupAll(batch, lookupIndexes, credential);
              for (const [index, outcome] of outcomes) answers.set(index, outcome);
            }
          }

          return Arr.map(batch, (_key, index) => answers.get(index) ?? unresolved("lookup_failed"));
        });

        return Layer.succeed(MentionResolver, MentionResolver.of({ resolve }));
      }),
    );

  // Declared after the builder it calls: a field declared above reads
  // `layerOffline` as `undefined` and throws at module load.
  /** The printing tier: offline answers only, every lookup key `offline_export`. */
  static readonly layer: Layer.Layer<MentionResolver> = MentionResolver.layerOffline;
}
