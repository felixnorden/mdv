// @effect-diagnostics asyncFunction:off
// @effect-diagnostics unstableApiUsage:off
import { mkdtempSync, mkdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import path from "node:path";
import { Effect } from "effect";

import { testPlatform } from "./test-platform.ts";
import { clientBuildStale, isCompiled, newestMtime, resolveClientDir } from "./client-assets.ts";

const existsOnly = (candidate: string) => (file: string) => Effect.succeed(file === candidate);

describe("client assets", () => {
  it("prefers the client directory beside a compiled binary", async () => {
    const root = "/opt/mdv/bin";
    const dir = await Effect.runPromise(
      resolveClientDir({
        exists: existsOnly(path.join(root, "client", "index.html")),
        execPath: path.join(root, "mdv-darwin-arm64"),
        importMetaUrl: "file:///$bunfs/root/mdv-darwin-arm64",
      }).pipe(Effect.provide(testPlatform)),
    );

    expect(dir).toBe(path.join(root, "client"));
  });

  it("falls back to the checkout build when no client sits beside the executable", async () => {
    const dir = await Effect.runPromise(
      resolveClientDir({
        exists: () => Effect.succeed(false),
        execPath: "/Users/me/.bun/bin/bun",
        importMetaUrl: "file:///repo/packages/app/src/main.ts",
      }).pipe(Effect.provide(testPlatform)),
    );

    expect(dir).toBe("/repo/packages/app/dist/client");
  });

  it("detects the compiled virtual filesystem", () => {
    expect(isCompiled("file:///$bunfs/root/mdv-darwin-arm64")).toBe(true);
    expect(isCompiled("file:///repo/packages/app/src/main.ts")).toBe(false);
  });
});

describe("client build staleness", () => {
  it("reads the newest mtime under a tree and skips build output", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "mdv-client-assets-"));
    try {
      writeFileSync(path.join(root, "old.ts"), "");
      mkdirSync(path.join(root, "nested"));
      writeFileSync(path.join(root, "nested", "new.ts"), "");
      mkdirSync(path.join(root, "dist"));
      const future = path.join(root, "dist", "built.ts");
      writeFileSync(future, "");
      utimesSync(future, new Date(), new Date(Date.now() + 60_000));

      const newest = await Effect.runPromise(newestMtime(root).pipe(Effect.provide(testPlatform)));
      const missing = await Effect.runPromise(
        newestMtime(path.join(root, "missing")).pipe(Effect.provide(testPlatform)),
      );

      const nestedMtime = Math.floor(statSync(path.join(root, "nested", "new.ts")).mtimeMs);

      expect(newest).toBeGreaterThanOrEqual(nestedMtime);
      expect(newest).toBeLessThan(statSync(future).mtimeMs);
      expect(missing).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("rebuilds a missing index and a source newer than the index", () => {
    expect(clientBuildStale({ indexMtime: null, newestSourceMtime: 10 })).toBe(true);
    expect(clientBuildStale({ indexMtime: 10, newestSourceMtime: 11 })).toBe(true);
    expect(clientBuildStale({ indexMtime: 10, newestSourceMtime: 10 })).toBe(false);
    expect(clientBuildStale({ indexMtime: 10, newestSourceMtime: 9 })).toBe(false);
  });
});
