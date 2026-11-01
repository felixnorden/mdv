import { mkdtempSync, mkdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import path from "node:path";

import { clientBuildStale, isCompiled, newestMtime, resolveClientDir } from "./client-assets.ts";

describe("client assets", () => {
  it("prefers the client directory beside a compiled binary", () => {
    const root = "/opt/mdv/bin";
    const dir = resolveClientDir({
      exists: (candidate) => candidate === path.join(root, "client", "index.html"),
      execPath: path.join(root, "mdv-darwin-arm64"),
      importMetaUrl: "file:///$bunfs/root/mdv-darwin-arm64",
    });

    expect(dir).toBe(path.join(root, "client"));
  });

  it("falls back to the checkout build when no client sits beside the executable", () => {
    const dir = resolveClientDir({
      exists: () => false,
      execPath: "/Users/me/.bun/bin/bun",
      importMetaUrl: "file:///repo/packages/app/src/main.ts",
    });

    expect(dir).toBe("/repo/packages/app/dist/client");
  });

  it("detects the compiled virtual filesystem", () => {
    expect(isCompiled("file:///$bunfs/root/mdv-darwin-arm64")).toBe(true);
    expect(isCompiled("file:///repo/packages/app/src/main.ts")).toBe(false);
  });
});

describe("client build staleness", () => {
  it("reads the newest mtime under a tree and skips build output", () => {
    const root = mkdtempSync(path.join(tmpdir(), "mdv-client-assets-"));
    try {
      writeFileSync(path.join(root, "old.ts"), "");
      mkdirSync(path.join(root, "nested"));
      writeFileSync(path.join(root, "nested", "new.ts"), "");
      mkdirSync(path.join(root, "dist"));
      const future = path.join(root, "dist", "built.ts");
      writeFileSync(future, "");
      utimesSync(future, new Date(), new Date(Date.now() + 60_000));

      const newest = newestMtime(root);
      expect(newest).toBeGreaterThanOrEqual(statSync(path.join(root, "nested", "new.ts")).mtimeMs);
      expect(newest).toBeLessThan(statSync(future).mtimeMs);
      expect(newestMtime(path.join(root, "missing"))).toBe(0);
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
