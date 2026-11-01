import { existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** A compiled Bun binary serves the client from the directory beside it. */
export const isCompiled = (importMetaUrl: string): boolean => importMetaUrl.includes("/$bunfs/");

export const resolveClientDir = (deps: {
  readonly exists: (path: string) => boolean;
  readonly execPath: string;
  readonly importMetaUrl: string;
}): string => {
  const besideBinary = join(dirname(deps.execPath), "client");
  if (deps.exists(join(besideBinary, "index.html"))) return besideBinary;
  return fileURLToPath(new URL("../dist/client", deps.importMetaUrl));
};

export const defaultClientDir = (): string =>
  resolveClientDir({
    exists: existsSync,
    execPath: process.execPath,
    importMetaUrl: import.meta.url,
  });

/** Directories a build never reads, so their mtimes never matter. */
const SKIPPED = new Set([".git", "dist", "node_modules"]);

/**
 * The newest modification time at or under one path, or 0 when it is missing.
 * Directory mtimes count: adding or deleting a file changes the tree.
 */
export const newestMtime = (path: string): number => {
  let stats: ReturnType<typeof statSync>;
  try {
    stats = statSync(path);
  } catch {
    return 0;
  }

  if (!stats.isDirectory()) return stats.mtimeMs;

  let newest = stats.mtimeMs;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (SKIPPED.has(entry.name)) continue;
    newest = Math.max(newest, newestMtime(join(path, entry.name)));
  }
  return newest;
};

/**
 * The client build is stale when its index is missing or any input is newer.
 * A rebuild is cheaper than shipping a stylesheet from a previous slice.
 */
export const clientBuildStale = (deps: {
  readonly indexMtime: number | null;
  readonly newestSourceMtime: number;
}): boolean => deps.indexMtime === null || deps.newestSourceMtime > deps.indexMtime;
