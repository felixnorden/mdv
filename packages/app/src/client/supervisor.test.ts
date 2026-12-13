// @effect-diagnostics unstableApiUsage:off
/**
 * The supervisor's evidence: every connect opens a fresh subscription and the
 * frames keep their order; a persisted `pageshow` restarts the same path, so the
 * snapshot's values replace the graph's; and a version mismatch is one banner,
 * after which nothing resubscribes.
 */
import { it } from "@effect/vitest";
import { Array as Arr, Duration, Effect, Fiber, Stream } from "effect";
import { describe, expect } from "vitest";

import { PageVersionMismatch } from "@mdv/core/page-rpc";
import type { ServerMessage } from "@mdv/core/protocol";

import { supervise, type SubscriptionError } from "./supervisor.ts";
import { RpcClientDefect, RpcClientError } from "effect/rpc/RpcClientError";

const ready: ServerMessage = {
  _tag: "ready",
  protocolVersion: 1,
  title: "Notes",
  fileName: "notes.md",
};

const snapshot = (seq: number, title: string): ServerMessage => ({
  _tag: "snapshot",
  seq,
  title,
  blocks: [],
});

/** The transport's own failure, as the client reports a closed socket. */
const dropped = (): RpcClientError =>
  RpcClientError.make({
    reason: RpcClientDefect.make({ cause: new Error("the socket dropped"), message: "dropped" }),
  });

type Harness = {
  readonly calls: number[];
  readonly reads: ServerMessage[];
  readonly fire: () => void;
  readonly run: Effect.Effect<void>;
};

/** One page's supervisor, as a harness: a fake transport and a fake window. */
const harness = (
  open: (call: number) => Stream.Stream<ServerMessage, SubscriptionError>,
): Harness => {
  const calls: number[] = [];
  const reads: ServerMessage[] = [];
  let listener: (() => void) | null = null;
  return {
    calls,
    reads,
    fire: () => listener?.(),
    run: supervise({
      open: () => {
        const call = calls.length;
        calls.push(call);
        return open(call);
      },
      read: (message) => {
        reads.push(message);
      },
      listenPageShow: (run) => {
        listener = run;
        return () => {
          listener = null;
        };
      },
      restartDelay: Duration.millis(1),
    }),
  };
};

/** Runs a supervisor for a while, then stops it. */
const observe = (run: Effect.Effect<void>, millis: number): Effect.Effect<void> =>
  Effect.gen(function* () {
    const fiber = yield* Effect.forkChild(run);
    yield* Effect.sleep(Duration.millis(millis));
    yield* Fiber.interrupt(fiber);
  });

describe("the document supervisor", () => {
  it.live("restarts the subscription on every connect, in order", () =>
    Effect.gen(function* () {
      const seen = harness((call) =>
        Stream.concat(
          Stream.fromIterable([ready, snapshot(call + 1, `Doc ${String(call)}`)]),
          Stream.fail(dropped()),
        ),
      );

      yield* observe(seen.run, 40);

      expect(seen.calls.length).toBeGreaterThanOrEqual(2);
      const tags = Arr.map(seen.reads, (message) => message._tag);
      // Each subscription's frames arrive in the order the wire sent them.
      expect(tags.slice(0, 4)).toEqual(["ready", "snapshot", "ready", "snapshot"]);
      expect(seen.reads[1]).toEqual(snapshot(1, "Doc 0"));
      expect(seen.reads[3]).toEqual(snapshot(2, "Doc 1"));
    }),
  );

  it.live("resubscribes on a persisted pageshow on the first load's path", () =>
    Effect.gen(function* () {
      const seen = harness((call) =>
        Stream.concat(Stream.make(snapshot(call + 1, `Doc ${String(call)}`)), Stream.never),
      );

      const fiber = yield* Effect.forkChild(seen.run);
      yield* Effect.sleep(Duration.millis(10));
      // One subscription is open; the restore asks for the same path again.
      expect(seen.calls).toEqual([0]);
      seen.fire();
      yield* Effect.sleep(Duration.millis(10));
      yield* Fiber.interrupt(fiber);

      expect(seen.calls).toEqual([0, 1]);
      // The second snapshot is a snapshot, not a patch: the values replaced.
      expect(Arr.map(seen.reads, (message) => message._tag)).toEqual(["snapshot", "snapshot"]);
      expect(seen.reads[1]).toEqual(snapshot(2, "Doc 1"));
    }),
  );

  it.live("says the mismatch once and subscribes no more", () =>
    Effect.gen(function* () {
      const seen = harness(() =>
        Stream.fail(PageVersionMismatch.make({ clientVersion: 2, serverVersion: 1 })),
      );

      yield* observe(seen.run, 30);

      expect(seen.calls).toEqual([0]);
      const banner = seen.reads.at(0);
      expect(banner?._tag).toBe("error");
      if (banner?._tag === "error") {
        expect(banner.message).toBe("protocol version mismatch: client 2, server 1");
      }
    }),
  );
});
