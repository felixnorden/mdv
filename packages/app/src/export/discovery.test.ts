// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { NodeFileSystem, NodePath } from "@effect/platform-node";
import { it } from "@effect/vitest";
import { Effect, Layer, Result } from "effect";
import { describe, expect } from "vitest";

import { discover, engineRows } from "./discovery.ts";

const layer = Layer.merge(NodeFileSystem.layer, NodePath.layer);

const base = {
  platform: "darwin",
  home: "/Users/tester",
  cacheDir: "/Users/tester/Library/Caches/markdown-viewer",
  developerCandidates: () =>
    ["/dev/shell-1255/chrome-headless-shell", "/dev/shell-1248/chrome-headless-shell"] as const,
};

describe("engine discovery", () => {
  it.effect("takes the request's browser first when that path exists", () =>
    Effect.gen(function* () {
      const hint = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
      const result = yield* discover({ ...base, browser: hint, exists: (path) => path === hint });

      expect(Result.isSuccess(result)).toBe(true);
      if (Result.isSuccess(result)) {
        expect(result.success[0]).toEqual({ path: hint, kind: "hint" });
      }
    }).pipe(Effect.provide(layer)),
  );

  it.effect("orders the catalogue as the probe walks it", () =>
    Effect.gen(function* () {
      const rows = (yield* engineRows(base)).map((row) => row.path);

      expect(rows[0]).toBe("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome");
      expect(rows.at(-3)).toBe(
        "/Users/tester/Library/Caches/markdown-viewer/engines/chrome-headless-shell",
      );
      expect(rows.at(-2)).toBe("/dev/shell-1255/chrome-headless-shell");
      expect(rows.at(-1)).toBe("/dev/shell-1248/chrome-headless-shell");
    }).pipe(Effect.provide(layer)),
  );

  it.effect("keeps every existing row so an unprintable one can be skipped", () =>
    Effect.gen(function* () {
      const all = (yield* engineRows(base)).map((row) => row.path);
      const result = yield* discover({ ...base, exists: () => true });

      expect(Result.isSuccess(result)).toBe(true);
      if (Result.isSuccess(result)) {
        expect(result.success.map((row) => row.path)).toEqual(all);
      }
    }).pipe(Effect.provide(layer)),
  );

  it.effect("refuses with every path tried and the two fixes when nothing exists", () =>
    Effect.gen(function* () {
      const result = yield* discover({ ...base, exists: () => false });
      const rows = yield* engineRows(base);

      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        for (const row of rows) expect(result.failure).toContain(row.path);
        expect(result.failure.indexOf(rows[0].path)).toBeLessThan(
          result.failure.indexOf(rows[1].path),
        );
        expect(result.failure).toContain("(missing)");
        expect(result.failure).toContain("install a browser");
        expect(result.failure).toContain("wait for the downloader");
      }
    }).pipe(Effect.provide(layer)),
  );
});
