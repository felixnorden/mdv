// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect, Fiber, Layer, Queue, Stream, String as Str } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";
import { TestClock } from "effect/testing";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect } from "vitest";

import { testPlatform } from "../test-platform.ts";

import { fileSource, hashSource, readSnapshot } from "./file-source.ts";

const roots: string[] = [];

const root = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "mdv-file-source-"));
  roots.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A digest double answering one fixed hex. */
const digestOf = (hex: string) =>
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
    }).pipe(Effect.provide(testPlatform)),
  );
});

describe("readSnapshot", () => {
  it.effect("reads the file and hashes its source", () => {
    const file = join(root(), "a.md");
    writeFileSync(file, "# hello\n");

    return Effect.gen(function* () {
      const snapshot = yield* readSnapshot(file);

      expect(snapshot.source).toBe("# hello\n");
      const contentHash = yield* hashSource("# hello\n");

      expect(snapshot.contentHash).toBe(contentHash);
    }).pipe(Effect.provide(testPlatform));
  });

  it.effect("maps a missing file to a missing watch error", () =>
    Effect.gen(function* () {
      const file = join(root(), "missing.md");
      const error = yield* Effect.flip(readSnapshot(file));

      expect(error.path).toBe(file);
      expect(error.reason).toBe("missing");
    }).pipe(Effect.provide(testPlatform)),
  );

  it.effect("maps a directory read to an other watch error", () => {
    const directory = join(root(), "nested");
    mkdirSync(directory);

    return Effect.gen(function* () {
      const error = yield* Effect.flip(readSnapshot(directory));

      expect(error.reason).toBe("other");
    }).pipe(Effect.provide(testPlatform));
  });
});

describe("fileSource", () => {
  it.effect("exposes the file's directory and reads the same file", () => {
    const file = join(root(), "a.md");
    writeFileSync(file, "# a\n");

    return Effect.gen(function* () {
      const source = yield* fileSource(file);
      const snapshot = yield* source.read();

      expect(source.localRoot).toBe(dirname(file));
      expect(snapshot.source).toBe("# a\n");
    }).pipe(Effect.provide(testPlatform));
  });

  it.effect("emits one snapshot when the platform reports a change to the file", () => {
    const hex = Str.repeat("a", 64);

    return Effect.gen(function* () {
      const queue = yield* Queue.unbounded<FileSystem.WatchEvent>();
      const layer = Layer.mergeAll(
        NodePath.layer,
        digestOf(hex),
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
      }).pipe(Effect.provide(layer));

      expect(events).toEqual([
        { _tag: "source", snapshot: { source: "# hi\n", contentHash: hex } },
      ]);
    });
  });

  it.effect("emits a readError when the read fails with a permission fault", () =>
    Effect.gen(function* () {
      const queue = yield* Queue.unbounded<FileSystem.WatchEvent>();
      const layer = Layer.mergeAll(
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
      }).pipe(Effect.provide(layer));

      expect(events).toMatchObject([{ _tag: "readError", error: { reason: "permission" } }]);
    }),
  );
});
