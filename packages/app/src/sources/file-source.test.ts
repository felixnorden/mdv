import { it } from "@effect/vitest";
import { Effect } from "effect";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect } from "vitest";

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

describe("hashSource", () => {
  it("hashes the same source identically and different sources apart", () => {
    expect(hashSource("# a\n")).toBe(hashSource("# a\n"));
    expect(hashSource("# a\n")).not.toBe(hashSource("# b\n"));
    expect(hashSource("")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("readSnapshot", () => {
  it.effect("reads the file and hashes its source", () => {
    const file = join(root(), "a.md");
    writeFileSync(file, "# hello\n");

    return Effect.gen(function* () {
      const snapshot = yield* readSnapshot(file);

      expect(snapshot.source).toBe("# hello\n");
      expect(snapshot.contentHash).toBe(hashSource("# hello\n"));
    });
  });

  it.effect("maps a missing file to a missing watch error", () =>
    Effect.gen(function* () {
      const file = join(root(), "missing.md");
      const error = yield* Effect.flip(readSnapshot(file));

      expect(error.path).toBe(file);
      expect(error.reason).toBe("missing");
    }),
  );

  it.effect("maps a directory read to an other watch error", () => {
    const directory = join(root(), "nested");
    mkdirSync(directory);

    return Effect.gen(function* () {
      const error = yield* Effect.flip(readSnapshot(directory));

      expect(error.reason).toBe("other");
    });
  });
});

describe("fileSource", () => {
  it.effect("exposes the file's directory and reads the same file", () => {
    const file = join(root(), "a.md");
    writeFileSync(file, "# a\n");
    const source = fileSource(file);

    return Effect.gen(function* () {
      const snapshot = yield* source.read();

      expect(source.localRoot).toBe(dirname(file));
      expect(snapshot.source).toBe("# a\n");
    });
  });
});
