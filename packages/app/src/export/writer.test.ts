// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Layer, String as Str } from "effect";
import { SecureRandom } from "effect/crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { describe, expect } from "vitest";

import { writeOutput, WriteError } from "./writer.ts";

const layer = Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, SecureRandom.layerWebCrypto);

const temporary = (): string => mkdtempSync(join(tmpdir(), "mdv-export-writer-"));

/** A secure-random double: sixteen fixed bytes, so its UUIDv4 is fixed too. */
const fixedRandom = (): SecureRandom.SecureRandom["Service"] =>
  SecureRandom.make(() => Uint8Array.from({ length: 16 }, (_, index) => index));

describe("output writer", () => {
  it.effect("names the temporary file with the id the secure-random service minted", () =>
    Effect.gen(function* () {
      const dir = temporary();
      const destination = join(dir, "a.html");
      const random = fixedRandom();
      const expected = yield* random.uuidV4();
      const written: string[] = [];

      const result = yield* writeOutput({
        destination,
        bytes: new Uint8Array([1, 2, 3]),
        deps: {
          writeFile: (path, bytes) =>
            Effect.sync(() => {
              written.push(path);
              writeFileSync(path, bytes);
            }),
        },
      }).pipe(Effect.provideService(SecureRandom.SecureRandom, random));

      expect(result.bytes).toBe(3);
      expect(basename(written[0] ?? "")).toMatch(new RegExp(`^\\.mdv-export-${expected}-`));
      expect(existsSync(destination)).toBe(true);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("renames the temporary file into place only when the bytes are whole", () =>
    Effect.gen(function* () {
      const dir = temporary();
      const destination = join(dir, "a.html");

      const result = yield* Effect.exit(
        writeOutput({
          destination,
          bytes: new Uint8Array([1, 2, 3]),
          deps: {
            writeFile: (path, bytes) =>
              Effect.sync(() => {
                writeFileSync(path, bytes);
              }).pipe(Effect.andThen(Effect.fail(WriteError.make({ path, message: "disk full" })))),
          },
        }),
      );

      expect(result._tag).toBe("Failure");
      expect(existsSync(destination)).toBe(false);
      expect(Arr.filter(readdirSync(dir), (name) => Str.startsWith(name, ".mdv-export-"))).toEqual(
        [],
      );
    }).pipe(Effect.provide(layer)),
  );

  it.effect("writes the bytes and reports their count", () =>
    Effect.gen(function* () {
      const dir = temporary();
      const destination = join(dir, "a.html");

      const result = yield* writeOutput({ destination, bytes: new Uint8Array([1, 2, 3]) });

      expect(result.bytes).toBe(3);
      expect(readFileSync(destination)).toEqual(Buffer.from([1, 2, 3]));
      expect(readdirSync(dir)).toEqual(["a.html"]);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("names a missing destination directory instead of creating it", () =>
    Effect.gen(function* () {
      const dir = temporary();

      const result = yield* Effect.exit(
        writeOutput({ destination: join(dir, "missing", "a.html"), bytes: new Uint8Array([1]) }),
      );

      expect(result._tag).toBe("Failure");
      expect(existsSync(join(dir, "missing"))).toBe(false);
    }).pipe(Effect.provide(layer)),
  );
});
