// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect } from "vitest";

import { writeOutput, WriteError } from "./writer.ts";

const layer = Layer.merge(NodeFileSystem.layer, NodePath.layer);

const temporary = (): string => mkdtempSync(join(tmpdir(), "mdv-export-writer-"));

describe("output writer", () => {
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
      expect(readdirSync(dir).filter((name) => name.startsWith(".mdv-export-"))).toEqual([]);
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
