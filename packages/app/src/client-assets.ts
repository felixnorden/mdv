// @effect-diagnostics unstableApiUsage:off
import { Effect, Option, Path } from "effect";
import * as FileSystem from "effect/FileSystem";

/** A compiled Bun binary serves the client from the directory beside it. */
export const isCompiled = (importMetaUrl: string): boolean => importMetaUrl.includes("/$bunfs/");

export const resolveClientDir = (deps: {
  readonly exists: (path: string) => Effect.Effect<boolean>;
  /** Residual: `process.execPath`, the one path no service names. */
  readonly execPath: string;
  /** Residual: `import.meta.url`, the module's own address. */
  readonly importMetaUrl: string;
}): Effect.Effect<string, never, Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const besideBinary = path.join(path.dirname(deps.execPath), "client");
    if (yield* deps.exists(path.join(besideBinary, "index.html"))) return besideBinary;

    // `Path.fromFileUrl` is the only correct replacement for `fileURLToPath`:
    // a `URL.pathname` would keep a Windows drive letter's leading slash.
    const checkout = new URL("../dist/client", deps.importMetaUrl);
    return yield* path.fromFileUrl(checkout).pipe(Effect.orElseSucceed(() => checkout.pathname));
  });

export const defaultClientDir: Effect.Effect<string, never, Path.Path | FileSystem.FileSystem> =
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    return yield* resolveClientDir({
      exists: (target) => fileSystem.exists(target).pipe(Effect.orElseSucceed(() => false)),
      execPath: process.execPath,
      importMetaUrl: import.meta.url,
    });
  });

/** Directories a build never reads, so their mtimes never matter. */
const SKIPPED = new Set([".git", "dist", "node_modules"]);

/**
 * The newest modification time at or under one path, or 0 when it is missing.
 * Directory mtimes count: adding or deleting a file changes the tree.
 */
export const newestMtime = (
  target: string,
): Effect.Effect<number, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    const held = yield* Effect.option(fileSystem.stat(target));
    if (Option.isNone(held)) return 0;

    const info = held.value;
    const mtime = Option.match(info.mtime, { onNone: () => 0, onSome: (date) => date.getTime() });
    if (info.type !== "Directory") return mtime;

    const entries = yield* fileSystem.readDirectory(target).pipe(Effect.orElseSucceed(() => []));

    let newest = mtime;
    for (const entry of entries) {
      if (SKIPPED.has(entry)) continue;
      const child = yield* newestMtime(path.join(target, entry));
      newest = Math.max(newest, child);
    }
    return newest;
  });

/**
 * The client build is stale when its index is missing or any input is newer.
 * A rebuild is cheaper than shipping a stylesheet from a previous slice.
 */
export const clientBuildStale = (deps: {
  readonly indexMtime: number | null;
  readonly newestSourceMtime: number;
}): boolean => deps.indexMtime === null || deps.newestSourceMtime > deps.indexMtime;
