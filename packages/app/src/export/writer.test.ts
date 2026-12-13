// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Path, String as Str } from "effect";
import { SecureRandom } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";

import { writeOutput, WriteError } from "./writer.ts";

/** A fresh directory for one test's destination, removed with its scope. */
const temporary = Effect.fnUntraced(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* Effect.acquireRelease(
    fileSystem.makeTempDirectory({ prefix: "mdv-export-writer-" }).pipe(Effect.orDie),
    (dir) => fileSystem.remove(dir, { recursive: true }).pipe(Effect.ignore),
  );
});

/** A secure-random double: sixteen fixed bytes, so its UUIDv4 is fixed too. */
const fixedRandom = (): SecureRandom.SecureRandom["Service"] =>
  SecureRandom.make(() => Uint8Array.from({ length: 16 }, (_, index) => index));

describe("output writer", () => {
  it.effect("names the temporary file with the id the secure-random service minted", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* temporary();
      const destination = path.join(dir, "a.html");
      const random = fixedRandom();
      const expected = yield* random.uuidV4();
      const written: string[] = [];

      const result = yield* writeOutput({
        destination,
        bytes: new Uint8Array([1, 2, 3]),
        deps: {
          writeFile: (target, bytes) =>
            Effect.sync(() => {
              written.push(target);
            }).pipe(Effect.andThen(fileSystem.writeFile(target, bytes).pipe(Effect.orDie))),
        },
      }).pipe(Effect.provideService(SecureRandom.SecureRandom, random));

      expect(result.bytes).toBe(3);
      expect(path.basename(written[0] ?? "")).toMatch(new RegExp(`^\\.mdv-export-${expected}-`));
      const exists = yield* fileSystem.exists(destination).pipe(Effect.orDie);
      expect(exists).toBe(true);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("renames the temporary file into place only when the bytes are whole", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* temporary();
      const destination = path.join(dir, "a.html");

      const result = yield* Effect.exit(
        writeOutput({
          destination,
          bytes: new Uint8Array([1, 2, 3]),
          deps: {
            writeFile: (target, bytes) =>
              fileSystem
                .writeFile(target, bytes)
                .pipe(
                  Effect.orDie,
                  Effect.andThen(
                    Effect.fail(WriteError.make({ path: target, message: "disk full" })),
                  ),
                ),
          },
        }),
      );

      expect(result._tag).toBe("Failure");
      const exists = yield* fileSystem.exists(destination).pipe(Effect.orDie);
      expect(exists).toBe(false);
      const left = yield* fileSystem.readDirectory(dir).pipe(Effect.orDie);
      expect(Arr.filter(left, (name) => Str.startsWith(name, ".mdv-export-"))).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("writes the bytes and reports their count", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* temporary();
      const destination = path.join(dir, "a.html");

      const result = yield* writeOutput({ destination, bytes: new Uint8Array([1, 2, 3]) });

      expect(result.bytes).toBe(3);
      const written = yield* fileSystem.readFile(destination).pipe(Effect.orDie);
      expect(written).toEqual(Buffer.from([1, 2, 3]));
      const entries = yield* fileSystem.readDirectory(dir).pipe(Effect.orDie);
      expect(entries).toEqual(["a.html"]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("names a missing destination directory instead of creating it", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const dir = yield* temporary();

      const result = yield* Effect.exit(
        writeOutput({
          destination: path.join(dir, "missing", "a.html"),
          bytes: new Uint8Array([1]),
        }),
      );

      expect(result._tag).toBe("Failure");
      const exists = yield* fileSystem.exists(path.join(dir, "missing")).pipe(Effect.orDie);
      expect(exists).toBe(false);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
