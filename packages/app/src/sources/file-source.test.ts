// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect, Fiber, Layer, Path, Queue, Stream, String as Str } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";
import { TestClock } from "effect/testing";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";

import { fileSource, hashSource, readSnapshot } from "./file-source.ts";

/** A fresh directory for one test's source, removed with its scope. */
const root = Effect.fnUntraced(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* Effect.acquireRelease(
    fileSystem.makeTempDirectory({ prefix: "mdv-file-source-" }).pipe(Effect.orDie),
    (dir) => fileSystem.remove(dir, { recursive: true }).pipe(Effect.ignore),
  );
});

/** A digest double answering one fixed hex. */
const FixedDigestLayer = (hex: string) =>
  Layer.mock(Digest.Digest)({
    digest: () => Effect.succeed(new Uint8Array()),
    digestHex: () => Effect.succeed(hex),
  });

const permissionDenied = (): PlatformError.PlatformError =>
  PlatformError.systemError({
    _tag: "PermissionDenied",
    module: "FileSystem",
    method: "readFileString",
    description: "permission denied",
  });

describe("hashSource", () => {
  it.effect("hashes the same source identically and different sources apart", () =>
    Effect.gen(function* () {
      const first = yield* hashSource("# a\n");
      const again = yield* hashSource("# a\n");
      const other = yield* hashSource("# b\n");
      const empty = yield* hashSource("");

      expect(first).toBe(again);
      expect(first).not.toBe(other);
      expect(empty).toMatch(/^[0-9a-f]{64}$/);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});

describe("readSnapshot", () => {
  it.effect("reads the file and hashes its source", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* root();
      const file = path.join(dir, "a.md");
      yield* fileSystem.writeFileString(file, "# hello\n").pipe(Effect.orDie);

      const snapshot = yield* readSnapshot(file);

      expect(snapshot.source).toBe("# hello\n");
      const contentHash = yield* hashSource("# hello\n");

      expect(snapshot.contentHash).toBe(contentHash);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("maps a missing file to a missing watch error", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const dir = yield* root();
      const file = path.join(dir, "missing.md");
      const error = yield* Effect.flip(readSnapshot(file));

      expect(error.path).toBe(file);
      expect(error.reason).toBe("missing");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("maps a directory read to an other watch error", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* root();
      const directory = path.join(dir, "nested");
      yield* fileSystem.makeDirectory(directory).pipe(Effect.orDie);

      const error = yield* Effect.flip(readSnapshot(directory));

      expect(error.reason).toBe("other");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});

describe("fileSource", () => {
  it.effect("exposes the file's directory and reads the same file", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* root();
      const file = path.join(dir, "a.md");
      yield* fileSystem.writeFileString(file, "# a\n").pipe(Effect.orDie);

      const source = yield* fileSource(file);
      const snapshot = yield* source.read();

      expect(source.localRoot).toBe(path.dirname(file));
      expect(snapshot.source).toBe("# a\n");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("emits one snapshot when the platform reports a change to the file", () => {
    const hex = Str.repeat("a", 64);

    return Effect.gen(function* () {
      const queue = yield* Queue.unbounded<FileSystem.WatchEvent>();
      const FileSourceTestLayer = Layer.mergeAll(
        NodePath.layer,
        FixedDigestLayer(hex),
        Layer.succeed(
          FileSystem.FileSystem,
          FileSystem.makeNoop({
            watch: () => Stream.fromQueue(queue),
            readFileString: () => Effect.succeed("# hi\n"),
          }),
        ),
      );

      const events = yield* Effect.gen(function* () {
        const source = yield* fileSource("/docs/a.md");
        const fiber = yield* source.events.pipe(
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild,
        );

        yield* Effect.yieldNow;
        yield* Queue.offer(queue, { _tag: "Update", path: "/docs/a.md" });
        yield* TestClock.adjust("40 millis");

        return yield* Fiber.join(fiber);
      }).pipe(Effect.provide(FileSourceTestLayer));

      expect(events).toEqual([
        { _tag: "source", snapshot: { source: "# hi\n", contentHash: hex } },
      ]);
    });
  });

  it.effect("emits a readError when the read fails with a permission fault", () =>
    Effect.gen(function* () {
      const queue = yield* Queue.unbounded<FileSystem.WatchEvent>();
      const FileSourceTestLayer = Layer.mergeAll(
        NodePath.layer,
        Digest.layerWebCrypto,
        Layer.succeed(
          FileSystem.FileSystem,
          FileSystem.makeNoop({
            watch: () => Stream.fromQueue(queue),
            readFileString: () => Effect.fail(permissionDenied()),
          }),
        ),
      );

      const events = yield* Effect.gen(function* () {
        const source = yield* fileSource("/docs/a.md");
        const fiber = yield* source.events.pipe(
          Stream.take(1),
          Stream.runCollect,
          Effect.forkChild,
        );

        yield* Effect.yieldNow;
        yield* Queue.offer(queue, { _tag: "Update", path: "/docs/a.md" });
        yield* TestClock.adjust("40 millis");

        return yield* Fiber.join(fiber);
      }).pipe(Effect.provide(FileSourceTestLayer));

      expect(events).toMatchObject([{ _tag: "readError", error: { reason: "permission" } }]);
    }),
  );
});
