// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
/**
 * Grilled 20: the compiled graph imports no Node module outside the register.
 *
 * The walk is a source walk, not a bundle one. It resolves relative specifiers
 * and the `@mdv/core` subpaths from `packages/core/package.json`, skips a bare
 * library name, and reports everything else: a `node:` specifier, a bare builtin
 * name, and an `@mdv/*` specifier the exports map cannot resolve. Each module is
 * read as text, so `import("node:fs")` and `require("path")` are found too.
 */
import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, Path, Record as Rec, String as Str, pipe } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { jsonValueOf } from "@mdv/core/json-text";

import { NODE_BUILTINS, PLATFORM_RESIDUALS, type PlatformResidual } from "./platform-residuals.ts";
import { PlatformTestLayer } from "./test-platform.ts";

/** The repository root, three directories above this file. */
const repoRoot = `${import.meta.dirname}/../../..`;

export type Specifier = {
  /** Repository-relative, POSIX separators. */
  readonly module: string;
  readonly specifier: string;
};

const posixOf = (path: Path.Path, file: string): string =>
  Arr.join(Str.split(path.relative(repoRoot, file), path.sep), "/");

/** A comment cannot import anything, and the register names specifiers in prose. */
const withoutComments = (text: string): string =>
  Str.replace(Str.replace(text, /\/\*[\s\S]*?\*\//gu, " "), /(^|[^:])\/\/[^\n]*/gu, "$1");

const SPECIFIER_PATTERNS: readonly RegExp[] = [
  /\bfrom\s*["']([^"']+)["']/gu,
  /\bimport\s*["']([^"']+)["']/gu,
  /\bimport\s*\(\s*["']([^"']+)["']\s*\)/gu,
  /\brequire\s*\(\s*["']([^"']+)["']\s*\)/gu,
];

/** Every specifier a module's text mentions, in source order, without duplicates. */
export const specifiersIn = (text: string): readonly string[] => {
  const source = withoutComments(text);
  const found: string[] = [];
  for (const pattern of SPECIFIER_PATTERNS) {
    for (const match of Str.matchAll(source, pattern)) {
      const specifier = match[1];
      if (specifier !== undefined && !found.includes(specifier)) found.push(specifier);
    }
  }
  return found;
};

/** The `@mdv/core` subpath map, read from its `exports`. */
const coreExports = Effect.fnUntraced(function* (): Effect.fn.Return<
  Readonly<Record<string, string>>,
  never,
  FileSystem.FileSystem | Path.Path
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fileSystem
    .readFileString(`${repoRoot}/packages/core/package.json`)
    .pipe(Effect.orDie);
  const pkg = jsonValueOf(text) as {
    readonly exports: Readonly<Record<string, { readonly default: string }>>;
  };
  const map: Record<string, string> = {};
  for (const [subpath, target] of Rec.toEntries(pkg.exports)) {
    map[subpath] = path.resolve(repoRoot, "packages/core", target.default);
  }
  return map;
});

const CANDIDATE_SUFFIXES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"] as const;

const existingFile = Effect.fnUntraced(function* (
  target: string,
): Effect.fn.Return<string | null, never, FileSystem.FileSystem> {
  const fileSystem = yield* FileSystem.FileSystem;
  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = `${target}${suffix}`;
    const info = yield* Effect.option(fileSystem.stat(candidate));
    if (Option.isSome(info) && info.value.type === "File") return candidate;
  }
  return null;
});

/**
 * The file a specifier names, or `null` for a bare name. A relative specifier
 * that names no file is `null` too: TypeScript owns that error, not this walk.
 */
export const resolveSpecifier = Effect.fnUntraced(function* (
  fromModule: string,
  specifier: string,
): Effect.fn.Return<string | null, never, FileSystem.FileSystem | Path.Path> {
  const path = yield* Path.Path;
  if (Str.startsWith(specifier, ".")) {
    const base = path.resolve(path.dirname(path.resolve(repoRoot, fromModule)), specifier);
    return yield* existingFile(base);
  }
  if (specifier === "@mdv/core" || Str.startsWith(specifier, "@mdv/core/")) {
    const exports = yield* coreExports();
    const target = specifier === "@mdv/core" ? "." : `.${Str.slice(specifier, "@mdv/core".length)}`;
    return yield* existingFile(exports[target] ?? "");
  }
  return null;
});

/**
 * Every unresolved specifier the graph from `entry` carries: a `node:` one, a
 * bare builtin, or an `@mdv/*` subpath the exports map cannot name.
 */
export const unresolvedSpecifiersOf = Effect.fnUntraced(function* (
  entry: string,
): Effect.fn.Return<readonly Specifier[], never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const seen = new Set<string>();
  const found: Specifier[] = [];

  const visit = Effect.fnUntraced(function* (
    module: string,
  ): Effect.fn.Return<void, never, FileSystem.FileSystem | Path.Path> {
    if (seen.has(module)) return;
    seen.add(module);
    const text = yield* fileSystem.readFileString(path.join(repoRoot, module)).pipe(Effect.orDie);
    for (const specifier of specifiersIn(text)) {
      const target = yield* resolveSpecifier(module, specifier);
      if (target === null) {
        found.push({ module, specifier });
      } else {
        yield* visit(posixOf(path, target));
      }
    }
  });

  yield* visit(entry);
  return found;
});

/** The `node:`-shaped and builtin findings, which are the ones a register may permit. */
export const nodeSpecifiersOf = Effect.fnUntraced(function* (
  entry: string,
): Effect.fn.Return<readonly Specifier[], never, FileSystem.FileSystem | Path.Path> {
  const found = yield* unresolvedSpecifiersOf(entry);
  return Arr.filter(
    found,
    (finding) =>
      Str.startsWith(finding.specifier, "node:") || NODE_BUILTINS.includes(finding.specifier),
  );
});

const registered = (register: readonly PlatformResidual[], finding: Specifier): boolean =>
  Arr.some(
    register,
    (residual) => residual.module === finding.module && residual.specifier === finding.specifier,
  );

/**
 * The failures, each naming the module and the specifier. A bare library name is
 * allowed; a builtin name, a `node:` specifier, and an unresolvable `@mdv/*`
 * specifier are not.
 */
export const unregisteredSpecifiers = (
  register: readonly PlatformResidual[],
  found: readonly Specifier[],
): readonly string[] =>
  pipe(
    found,
    Arr.filter((finding) => !registered(register, finding)),
    Arr.filter(
      (finding) =>
        Str.startsWith(finding.specifier, "node:") ||
        Str.startsWith(finding.specifier, "@mdv/") ||
        NODE_BUILTINS.includes(finding.specifier),
    ),
    Arr.map(
      (finding) =>
        `${finding.module} carries ${finding.specifier}; add it to PLATFORM_RESIDUALS with its family, or remove it.`,
    ),
  );

/** The directories the app and core sources live in, so a stray file cannot hide. */
const sourceFilesOf = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly string[],
  never,
  FileSystem.FileSystem | Path.Path
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files: string[] = [];

  const visit = Effect.fnUntraced(function* (
    dir: string,
  ): Effect.fn.Return<void, never, FileSystem.FileSystem | Path.Path> {
    const entries = yield* fileSystem.readDirectoryEntries(dir).pipe(Effect.orDie);
    for (const entry of entries) {
      const target = path.join(dir, entry.name);
      if (entry.type === "Directory") {
        if (entry.name !== "node_modules") yield* visit(target);
      } else if (/\.tsx?$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name)) {
        files.push(posixOf(path, target));
      }
    }
  });

  yield* visit(path.join(repoRoot, "packages/app/src"));
  yield* visit(path.join(repoRoot, "packages/core/src"));
  return files;
});

describe("the runtime graph carries no Node specifier outside the register", () => {
  it.effect("walks the server entry", () =>
    Effect.gen(function* () {
      const found = yield* nodeSpecifiersOf("packages/app/src/main.ts");

      expect(unregisteredSpecifiers(PLATFORM_RESIDUALS, found)).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("walks the client entry and finds nothing unregistered", () =>
    Effect.gen(function* () {
      const found = yield* unresolvedSpecifiersOf("packages/app/src/client/main.ts");

      expect(unregisteredSpecifiers(PLATFORM_RESIDUALS, found)).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it("reports a planted specifier with its module and its specifier", () => {
    const violations = unregisteredSpecifiers(PLATFORM_RESIDUALS, [
      { module: "packages/app/src/nope.ts", specifier: "node:fs" },
    ]);

    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("nope.ts");
    expect(violations[0]).toContain("node:fs");
  });

  it("finds a dynamic import and a require of a builtin", () => {
    const dynamic = specifiersIn('const fs = await import("node:fs");\nconst p = require("path");');
    const staticBare = specifiersIn('import { readFile } from "fs";');

    expect(
      Arr.filter(
        dynamic,
        (specifier) => Str.startsWith(specifier, "node:") || specifier === "path",
      ),
    ).toHaveLength(2);
    expect(
      unregisteredSpecifiers(PLATFORM_RESIDUALS, [{ module: "m.ts", specifier: "fs" }]),
    ).toHaveLength(1);
    expect(staticBare).toEqual(["fs"]);
  });

  it("fails a bare builtin name and an unresolved core subpath, and passes a library", () => {
    const violations = unregisteredSpecifiers(PLATFORM_RESIDUALS, [
      { module: "m.ts", specifier: "crypto" },
      { module: "m.ts", specifier: "react" },
      { module: "m.ts", specifier: "unresolved-thing" },
      { module: "m.ts", specifier: "@mdv/whatever" },
    ]);

    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("crypto");
    expect(violations[1]).toContain("@mdv/whatever");
  });

  it.effect("names a register row that no longer matches a source", () =>
    Effect.gen(function* () {
      const sources = yield* sourceFilesOf();
      const files = new Set(sources);
      const missing = Arr.map(
        Arr.filter(PLATFORM_RESIDUALS, (residual) => !files.has(residual.module)),
        (residual) => `${residual.module} is registered but missing`,
      );

      expect(missing).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
