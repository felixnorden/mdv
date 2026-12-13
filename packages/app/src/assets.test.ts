// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect, Layer, Path, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";
import { describe, expect } from "vitest";

import { assetPolicy, resolveAsset } from "./assets.ts";
import { PlatformTestLayer } from "./test-platform.ts";

/** A fresh root for one resolution, removed with its scope. */
const makeRoot = Effect.fnUntraced(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* Effect.acquireRelease(
    fileSystem.makeTempDirectory({ prefix: "preview-assets-" }).pipe(Effect.orDie),
    (root) => fileSystem.remove(root, { recursive: true }).pipe(Effect.ignore),
  );
});

/** One resolution's outcome, as the assertions read it. */
const outcomeOf = (root: string, urlPath: string, prefix = "/local/") =>
  resolveAsset(root, urlPath, prefix).pipe(
    Effect.match({
      onFailure: (error) => ({ ok: false as const, error }),
      onSuccess: (path) => ({ ok: true as const, path }),
    }),
  );

/** A file system whose real path is scripted, so the escape test sees the double. */
const ScriptedFileSystemLayer = (realPath: FileSystem.FileSystem["realPath"]) =>
  Layer.succeed(FileSystem.FileSystem, FileSystem.makeNoop({ realPath }));

describe("resolveAsset", () => {
  it.effect("resolves a file inside the root", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* makeRoot();
      yield* fileSystem.makeDirectory(path.join(root, "img")).pipe(Effect.orDie);
      yield* fileSystem.writeFileString(path.join(root, "img", "a.png"), "png").pipe(Effect.orDie);

      const result = yield* outcomeOf(root, "/local/img/a.png");

      expect(result.ok).toBe(true);
      expect(result.ok ? result.path : "").toContain("img/a.png");
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("rejects a .. traversal", () =>
    Effect.gen(function* () {
      const root = yield* makeRoot();

      const result = yield* outcomeOf(root, "/local/../../secret");

      expect(result).toMatchObject({
        ok: false,
        error: { status: 403, reason: "traversal" },
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("rejects a percent-encoded traversal", () =>
    Effect.gen(function* () {
      const root = yield* makeRoot();

      const result = yield* outcomeOf(root, "/local/%2e%2e/secret");

      expect(result).toMatchObject({
        ok: false,
        error: { status: 403, reason: "traversal" },
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("rejects a symlink that escapes the root", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* makeRoot();
      const outside = yield* makeRoot();
      yield* fileSystem
        .writeFileString(path.join(outside, "secret.txt"), "secret")
        .pipe(Effect.orDie);
      yield* fileSystem
        .symlink(path.join(outside, "secret.txt"), path.join(root, "link.txt"))
        .pipe(Effect.orDie);

      const result = yield* outcomeOf(root, "/local/link.txt");

      expect(result).toMatchObject({
        ok: false,
        error: { status: 403, reason: "symlinkEscape" },
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("rejects an escape the platform's real path reports", () =>
    Effect.gen(function* () {
      const result = yield* outcomeOf("/root", "/local/a.md").pipe(
        Effect.provide([
          ScriptedFileSystemLayer((target) =>
            Effect.succeed(target === "/root" ? "/root" : "/elsewhere/secret.md"),
          ),
          NodePath.layer,
        ]),
      );

      expect(result).toMatchObject({
        ok: false,
        error: { status: 403, reason: "symlinkEscape" },
      });
    }),
  );

  it.effect("answers 404 with reason missing when the platform reports NotFound", () =>
    Effect.gen(function* () {
      const result = yield* outcomeOf("/root", "/local/a.md").pipe(
        Effect.provide([
          ScriptedFileSystemLayer(() =>
            Effect.fail(
              PlatformError.systemError({
                _tag: "NotFound",
                module: "FileSystem",
                method: "realPath",
              }),
            ),
          ),
          NodePath.layer,
        ]),
      );

      expect(result).toMatchObject({
        ok: false,
        error: { status: 404, reason: "missing" },
      });
    }),
  );

  it.effect("answers 404 for a missing file", () =>
    Effect.gen(function* () {
      const root = yield* makeRoot();

      const result = yield* outcomeOf(root, "/local/missing.png");

      expect(result).toMatchObject({
        ok: false,
        error: { status: 404, reason: "missing" },
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("ignores a query string", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* makeRoot();
      yield* fileSystem.writeFileString(path.join(root, "a.png"), "png").pipe(Effect.orDie);

      const bare = yield* outcomeOf(root, "/local/a.png");
      const queried = yield* outcomeOf(root, "/local/a.png?v=2");

      expect(queried).toEqual(bare);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("is rooted at the source file's directory, not its parent", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const parent = yield* makeRoot();
      const root = path.join(parent, "docs");
      yield* fileSystem.makeDirectory(root).pipe(Effect.orDie);
      yield* fileSystem
        .writeFileString(path.join(parent, "secret.txt"), "secret")
        .pipe(Effect.orDie);

      const result = yield* outcomeOf(root, "/local/../secret.txt");

      expect(result).toMatchObject({
        ok: false,
        error: { status: 403, reason: "traversal" },
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});

describe("assetPolicy", () => {
  it.effect("serves raster images inline", () =>
    Effect.gen(function* () {
      const png = yield* assetPolicy("a.png");
      const jpeg = yield* assetPolicy("a.jpeg");
      const gif = yield* assetPolicy("a.gif");
      const webp = yield* assetPolicy("a.webp");

      expect(png).toEqual({ contentType: "image/png", inline: true });
      expect(jpeg).toEqual({ contentType: "image/jpeg", inline: true });
      expect(gif).toEqual({ contentType: "image/gif", inline: true });
      expect(webp).toEqual({ contentType: "image/webp", inline: true });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("serves markdown and plain text inline", () =>
    Effect.gen(function* () {
      const markdown = yield* assetPolicy("a.md");
      const text = yield* assetPolicy("a.txt");
      const again = yield* assetPolicy("a.md");

      expect(markdown.contentType).toContain("text/markdown");
      expect(text.contentType).toContain("text/plain");
      expect(again.inline).toBe(true);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("serves every other file as an attachment that must not sniff", () =>
    Effect.gen(function* () {
      for (const file of ["a.html", "a.svg", "a.js"]) {
        const policy = yield* assetPolicy(file);
        expect(policy.inline).toBe(false);
        expect(policy.contentType).toBe("application/octet-stream");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});

describe("resolveAsset with a route prefix", () => {
  it.effect("resolves a reference inside the image root", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* makeRoot();
      yield* fileSystem.writeFileString(path.join(root, "a.png"), "png").pipe(Effect.orDie);

      const result = yield* outcomeOf(root, "/image-root/a.png", "/image-root/");

      expect(result.ok).toBe(true);
      expect(result.ok ? result.path : "").toContain("a.png");
      const real = yield* fileSystem.realPath(root).pipe(Effect.orDie);
      const insideRoot = Str.startsWith(real);
      expect(result.ok ? insideRoot(result.path) : false).toBe(true);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("refuses a parent segment inside a root reference", () =>
    Effect.gen(function* () {
      const root = yield* makeRoot();

      const result = yield* outcomeOf(root, "/image-root/../../secret", "/image-root/");

      expect(result).toMatchObject({
        ok: false,
        error: { status: 403, reason: "traversal" },
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("refuses an encoded separator inside a root reference", () =>
    Effect.gen(function* () {
      const root = yield* makeRoot();

      const result = yield* outcomeOf(root, "/image-root/a%2Fb.png", "/image-root/");

      expect(result).toMatchObject({
        ok: false,
        error: { status: 403, reason: "traversal" },
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("refuses a symlink that leaves the image root", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const root = yield* makeRoot();
      const outside = yield* makeRoot();
      yield* fileSystem
        .writeFileString(path.join(outside, "secret.txt"), "secret")
        .pipe(Effect.orDie);
      yield* fileSystem
        .symlink(path.join(outside, "secret.txt"), path.join(root, "link.txt"))
        .pipe(Effect.orDie);

      const result = yield* outcomeOf(root, "/image-root/link.txt", "/image-root/");

      expect(result).toMatchObject({
        ok: false,
        error: { status: 403, reason: "symlinkEscape" },
      });
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
