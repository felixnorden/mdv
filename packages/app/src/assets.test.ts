// @effect-diagnostics asyncFunction:off
// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { Effect, Layer, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as PlatformError from "effect/PlatformError";
import { NodePath } from "@effect/platform-node";
import { mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { assetPolicy, resolveAsset } from "./assets.ts";
import { testPlatform } from "./test-platform.ts";

const roots: string[] = [];

const makeRoot = (): string => {
  const root = mkdtempSync(join(tmpdir(), "preview-assets-"));
  roots.push(root);
  return root;
};

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

const outcome = (root: string, urlPath: string, prefix = "/local/") =>
  Effect.runPromise(
    resolveAsset(root, urlPath, prefix).pipe(
      Effect.match({
        onFailure: (error) => ({ ok: false as const, error }),
        onSuccess: (path) => ({ ok: true as const, path }),
      }),
      Effect.provide(testPlatform),
    ),
  );

/** A file system whose real path is scripted, so the escape test sees the double. */
const scriptedRealPath = (realPath: FileSystem.FileSystem["realPath"]) =>
  Layer.succeed(FileSystem.FileSystem, FileSystem.makeNoop({ realPath }));

describe("resolveAsset", () => {
  it("resolves a file inside the root", async () => {
    const root = makeRoot();
    mkdirSync(join(root, "img"));
    writeFileSync(join(root, "img", "a.png"), "png");

    const result = await outcome(root, "/local/img/a.png");

    expect(result.ok).toBe(true);
    expect(result.ok ? result.path : "").toContain("img/a.png");
  });

  it("rejects a .. traversal", async () => {
    const root = makeRoot();

    const result = await outcome(root, "/local/../../secret");

    expect(result).toMatchObject({
      ok: false,
      error: { status: 403, reason: "traversal" },
    });
  });

  it("rejects a percent-encoded traversal", async () => {
    const root = makeRoot();

    const result = await outcome(root, "/local/%2e%2e/secret");

    expect(result).toMatchObject({
      ok: false,
      error: { status: 403, reason: "traversal" },
    });
  });

  it("rejects a symlink that escapes the root", async () => {
    const root = makeRoot();
    const outside = makeRoot();
    writeFileSync(join(outside, "secret.txt"), "secret");
    symlinkSync(join(outside, "secret.txt"), join(root, "link.txt"));

    const result = await outcome(root, "/local/link.txt");

    expect(result).toMatchObject({
      ok: false,
      error: { status: 403, reason: "symlinkEscape" },
    });
  });

  it("rejects an escape the platform's real path reports", async () => {
    const result = await Effect.runPromise(
      resolveAsset("/root", "/local/a.md").pipe(
        Effect.provide([
          scriptedRealPath((path) =>
            Effect.succeed(path === "/root" ? "/root" : "/elsewhere/secret.md"),
          ),
          NodePath.layer,
        ]),
        Effect.match({
          onFailure: (error) => ({ ok: false as const, error }),
          onSuccess: (path) => ({ ok: true as const, path }),
        }),
      ),
    );

    expect(result).toMatchObject({
      ok: false,
      error: { status: 403, reason: "symlinkEscape" },
    });
  });

  it("answers 404 with reason missing when the platform reports NotFound", async () => {
    const result = await Effect.runPromise(
      resolveAsset("/root", "/local/a.md").pipe(
        Effect.provide([
          scriptedRealPath(() =>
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
        Effect.match({
          onFailure: (error) => ({ ok: false as const, error }),
          onSuccess: (path) => ({ ok: true as const, path }),
        }),
      ),
    );

    expect(result).toMatchObject({
      ok: false,
      error: { status: 404, reason: "missing" },
    });
  });

  it("answers 404 for a missing file", async () => {
    const root = makeRoot();

    const result = await outcome(root, "/local/missing.png");

    expect(result).toMatchObject({
      ok: false,
      error: { status: 404, reason: "missing" },
    });
  });

  it("ignores a query string", async () => {
    const root = makeRoot();
    writeFileSync(join(root, "a.png"), "png");

    const bare = await outcome(root, "/local/a.png");
    const queried = await outcome(root, "/local/a.png?v=2");

    expect(queried).toEqual(bare);
  });

  it("is rooted at the source file's directory, not its parent", async () => {
    const parent = makeRoot();
    const root = join(parent, "docs");
    mkdirSync(root);
    writeFileSync(join(parent, "secret.txt"), "secret");

    const result = await outcome(root, "/local/../secret.txt");

    expect(result).toMatchObject({
      ok: false,
      error: { status: 403, reason: "traversal" },
    });
  });
});

describe("assetPolicy", () => {
  const policyOf = (file: string) =>
    Effect.runPromise(assetPolicy(file).pipe(Effect.provide(testPlatform)));

  it("serves raster images inline", async () => {
    expect(await policyOf("a.png")).toEqual({ contentType: "image/png", inline: true });
    expect(await policyOf("a.jpeg")).toEqual({ contentType: "image/jpeg", inline: true });
    expect(await policyOf("a.gif")).toEqual({ contentType: "image/gif", inline: true });
    expect(await policyOf("a.webp")).toEqual({ contentType: "image/webp", inline: true });
  });

  it("serves markdown and plain text inline", async () => {
    expect((await policyOf("a.md")).contentType).toContain("text/markdown");
    expect((await policyOf("a.txt")).contentType).toContain("text/plain");
    expect((await policyOf("a.md")).inline).toBe(true);
  });

  it("serves every other file as an attachment that must not sniff", async () => {
    for (const file of ["a.html", "a.svg", "a.js"]) {
      const policy = await policyOf(file);
      expect(policy.inline).toBe(false);
      expect(policy.contentType).toBe("application/octet-stream");
    }
  });
});

describe("resolveAsset with a route prefix", () => {
  it("resolves a reference inside the image root", async () => {
    const root = makeRoot();
    writeFileSync(join(root, "a.png"), "png");

    const result = await outcome(root, "/image-root/a.png", "/image-root/");

    expect(result.ok).toBe(true);
    expect(result.ok ? result.path : "").toContain("a.png");
    const insideRoot = Str.startsWith(realpathSync(root));
    expect(result.ok ? insideRoot(result.path) : false).toBe(true);
  });

  it("refuses a parent segment inside a root reference", async () => {
    const root = makeRoot();

    const result = await outcome(root, "/image-root/../../secret", "/image-root/");

    expect(result).toMatchObject({
      ok: false,
      error: { status: 403, reason: "traversal" },
    });
  });

  it("refuses an encoded separator inside a root reference", async () => {
    const root = makeRoot();

    const result = await outcome(root, "/image-root/a%2Fb.png", "/image-root/");

    expect(result).toMatchObject({
      ok: false,
      error: { status: 403, reason: "traversal" },
    });
  });

  it("refuses a symlink that leaves the image root", async () => {
    const root = makeRoot();
    const outside = makeRoot();
    writeFileSync(join(outside, "secret.txt"), "secret");
    symlinkSync(join(outside, "secret.txt"), join(root, "link.txt"));

    const result = await outcome(root, "/image-root/link.txt", "/image-root/");

    expect(result).toMatchObject({
      ok: false,
      error: { status: 403, reason: "symlinkEscape" },
    });
  });
});
