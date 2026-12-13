// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { Effect, Fiber, Layer, Queue, Stream } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";
import { describe, expect } from "vitest";

import { saveEventsOf, watchDirectory } from "./watch.ts";

const ScriptedFileSystemLayer = (
  watch: (path: string) => Stream.Stream<FileSystem.WatchEvent, PlatformError.PlatformError>,
) => Layer.succeed(FileSystem.FileSystem, FileSystem.makeNoop({ watch }));

const notFound = (): PlatformError.PlatformError =>
  PlatformError.systemError({
    _tag: "NotFound",
    module: "FileSystem",
    method: "watch",
    description: "no such directory",
  });

describe("saveEventsOf", () => {
  it.effect("maps the platform's three events onto the coalescer's one shape", () => {
    const events: ReadonlyArray<FileSystem.WatchEvent> = [
      { _tag: "Create", path: "/docs/a.md" },
      { _tag: "Update", path: "/docs/b.md" },
      { _tag: "Remove", path: "/docs/c.md" },
    ];

    return saveEventsOf(Stream.fromIterable(events), "/docs").pipe(
      Stream.runCollect,
      Effect.map((saved) => {
        expect(saved).toEqual([
          { path: "/docs/a.md", event: "Create" },
          { path: "/docs/b.md", event: "Update" },
          { path: "/docs/c.md", event: "Remove" },
        ]);
      }),
    );
  });
});

describe("watchDirectory", () => {
  it.effect("emits one save event when the file system reports an update", () =>
    Effect.gen(function* () {
      const queue = yield* Queue.unbounded<FileSystem.WatchEvent>();

      const saved = yield* Effect.gen(function* () {
        const fiber = yield* watchDirectory("/docs").pipe(
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild,
        );

        yield* Effect.yieldNow;
        yield* Queue.offer(queue, { _tag: "Update", path: "/docs/a.md" });

        return yield* Fiber.join(fiber);
      }).pipe(Effect.provide(ScriptedFileSystemLayer(() => Stream.fromQueue(queue))));

      expect(saved).toEqual([{ path: "/docs/a.md", event: "Update" }]);
    }),
  );

  it.effect(
    "reports a missing directory as one WatchError when the platform reports NotFound",
    () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(watchDirectory("/docs").pipe(Stream.runCollect));

        expect(error._tag).toBe("WatchError");
        expect(error.path).toBe("/docs");
        expect(error.reason).toBe("missing");
        expect(error.message).toContain("no such directory");
      }).pipe(Effect.provide(ScriptedFileSystemLayer(() => Stream.fail(notFound())))),
  );
});
