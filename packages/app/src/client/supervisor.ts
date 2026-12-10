// @effect-diagnostics unstableApiUsage:off
/**
 * The document subscription's supervisor: one plain effect that keeps the
 * transport's `document` subscription alive. Each iteration opens a fresh
 * subscription, folds every frame through the ingest edge in order, and starts
 * again when the subscription ends.
 *
 * A version mismatch is the one failure that stops it: the page says the
 * sentence once and waits for a reload. A back-forward restore asks for the
 * same subscription the first load used, so the snapshot's values replace the
 * graph's rather than patching it.
 */
import { Duration, Effect, Queue, Ref, Schema, Stream } from "effect";

import { PageVersionMismatch } from "@mdv/core/page-rpc";
import type { RpcClientError } from "effect/rpc/RpcClientError";
import type { ErrorMessage, ServerMessage } from "@mdv/core/protocol";

import { RETRY_INITIAL_MS } from "./retry.ts";

/** What can end one subscription: the typed mismatch or a transport failure. */
export type SubscriptionError = PageVersionMismatch | RpcClientError;

/** One subscription, as the transport opens it. */
export type OpenSubscription = () => Stream.Stream<ServerMessage, SubscriptionError>;

export type SupervisorDeps = {
  /** The transport's `document` member, bound to this page's version. */
  readonly open: OpenSubscription;
  /** The ingest edge: one message in, one fold, one batch of writes. */
  readonly read: (message: ServerMessage) => void;
  /** The page's `pageshow` seam; the entry binds the window's own. */
  readonly listenPageShow: (run: () => void) => () => void;
  /** The wait before reopening after a dropped subscription. */
  readonly restartDelay?: Duration.Input;
};

/** The mismatch as the wire's own error frame, so the page prints one sentence. */
const mismatchFrame = (mismatch: PageVersionMismatch): ErrorMessage => ({
  _tag: "error",
  stage: "protocol",
  message: mismatch.message,
});

/**
 * One subscription: frames in order, then either a mismatch (which stops the
 * supervisor) or a typed failure (which the schedule retries).
 */
const subscriptionOf = (
  deps: SupervisorDeps,
  halted: Ref.Ref<boolean>,
): Effect.Effect<void, SubscriptionError> =>
  deps.open().pipe(
    Stream.runForEach((message) => Effect.sync(() => deps.read(message))),
    // The mismatch is a banner and the end: no retry, no second sentence.
    Effect.catchIf(
      (error: SubscriptionError): error is PageVersionMismatch =>
        Schema.is(PageVersionMismatch)(error),
      (mismatch) =>
        Effect.sync(() => deps.read(mismatchFrame(mismatch))).pipe(
          Effect.andThen(Ref.set(halted, true)),
        ),
    ),
  );

/**
 * Keeps one subscription alive for the page's life. A `pageshow` with
 * `persisted` interrupts the current subscription and runs the first load's
 * path again; a mismatch ends the loop.
 */
export const supervise = (deps: SupervisorDeps): Effect.Effect<void, never, never> =>
  Effect.scoped(
    Effect.gen(function* () {
      const halted = yield* Ref.make(false);
      const restarts = yield* Queue.unbounded<void>();
      // The listener's lifetime is the supervisor's, so the page's one scope
      // owns both the window binding and the subscription it restarts.
      yield* Effect.acquireRelease(
        Effect.sync(() => deps.listenPageShow(() => Queue.offerUnsafe(restarts, undefined))),
        (stop) => Effect.sync(stop),
      );

      const loop: Effect.Effect<void> = Effect.gen(function* () {
        // A restart interrupts the subscription it replaces; an ended
        // subscription falls through to the next iteration.
        // A restart interrupts the subscription it replaces; an ended or
        // failed subscription waits the ladder's first step and reopens.
        yield* Effect.raceFirst(
          subscriptionOf(deps, halted).pipe(Effect.ignore),
          Queue.take(restarts),
        );
        if (yield* Ref.get(halted)) return;
        yield* Effect.sleep(deps.restartDelay ?? Duration.millis(RETRY_INITIAL_MS));
        yield* loop;
      });

      yield* loop;
    }),
  );
