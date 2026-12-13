// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import { DateTime, Effect, Option, Path } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "./test-platform.ts";
import { clientBuildStale, isCompiled, newestMtime, resolveClientDir } from "./client-assets.ts";

const existsOnly = (candidate: string) => (file: string) => Effect.succeed(file === candidate);

/** The modification time a stat reports, in milliseconds, or 0 when it has none. */
const mtimeMsOf = (info: FileSystem.File.Info): number =>
  Option.match(info.mtime, { onNone: () => 0, onSome: (date) => date.getTime() });

describe("client assets", () => {
  it.effect("prefers the client directory beside a compiled binary", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const root = "/opt/mdv/bin";
      const dir = yield* resolveClientDir({
        exists: existsOnly(path.join(root, "client", "index.html")),
        execPath: path.join(root, "mdv-darwin-arm64"),
        importMetaUrl: "file:///$bunfs/root/mdv-darwin-arm64",
      });

      expect(dir).toBe(path.join(root, "client"));
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("falls back to the checkout build when no client sits beside the executable", () =>
    Effect.gen(function* () {
      const dir = yield* resolveClientDir({
        exists: () => Effect.succeed(false),
        execPath: "/Users/me/.bun/bin/bun",
        importMetaUrl: "file:///repo/packages/app/src/main.ts",
      });

      expect(dir).toBe("/repo/packages/app/dist/client");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("detects the compiled virtual filesystem", () => {
    expect(isCompiled("file:///$bunfs/root/mdv-darwin-arm64")).toBe(true);
    expect(isCompiled("file:///repo/packages/app/src/main.ts")).toBe(false);
  });
});

describe("client build staleness", () => {
  it.effect("reads the newest mtime under a tree and skips build output", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* Effect.acquireRelease(
        fileSystem.makeTempDirectory({ prefix: "mdv-client-assets-" }).pipe(Effect.orDie),
        (dir) => fileSystem.remove(dir, { recursive: true }).pipe(Effect.ignore),
      );

      yield* fileSystem.writeFileString(path.join(root, "old.ts"), "").pipe(Effect.orDie);
      yield* fileSystem.makeDirectory(path.join(root, "nested")).pipe(Effect.orDie);
      yield* fileSystem.writeFileString(path.join(root, "nested", "new.ts"), "").pipe(Effect.orDie);
      yield* fileSystem.makeDirectory(path.join(root, "dist")).pipe(Effect.orDie);
      const future = path.join(root, "dist", "built.ts");
      yield* fileSystem.writeFileString(future, "").pipe(Effect.orDie);
      const now = DateTime.nowUnsafe();
      yield* fileSystem
        .utimes(
          future,
          DateTime.toDate(now),
          now.pipe(DateTime.add({ seconds: 60 }), DateTime.toDate),
        )
        .pipe(Effect.orDie);

      const newest = yield* newestMtime(root);
      const missing = yield* newestMtime(path.join(root, "missing"));

      const nested = yield* fileSystem.stat(path.join(root, "nested", "new.ts")).pipe(Effect.orDie);
      const nestedMtime = Math.floor(mtimeMsOf(nested));
      const built = yield* fileSystem.stat(future).pipe(Effect.orDie);

      expect(newest).toBeGreaterThanOrEqual(nestedMtime);
      expect(newest).toBeLessThan(mtimeMsOf(built));
      expect(missing).toBe(0);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("rebuilds a missing index and a source newer than the index", () => {
    expect(clientBuildStale({ indexMtime: null, newestSourceMtime: 10 })).toBe(true);
    expect(clientBuildStale({ indexMtime: 10, newestSourceMtime: 11 })).toBe(true);
    expect(clientBuildStale({ indexMtime: 10, newestSourceMtime: 10 })).toBe(false);
    expect(clientBuildStale({ indexMtime: 10, newestSourceMtime: 9 })).toBe(false);
  });
});
