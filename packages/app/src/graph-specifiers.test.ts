// @effect-diagnostics asyncFunction:off
/**
 * Grilled 20: the compiled graph imports no Node module outside the register.
 *
 * The walk is a source walk, not a bundle one. It resolves relative specifiers
 * and the `@mdv/core` subpaths from `packages/core/package.json`, skips a bare
 * library name, and reports everything else: a `node:` specifier, a bare builtin
 * name, and an `@mdv/*` specifier the exports map cannot resolve. Each module is
 * read as text, so `import("node:fs")` and `require("path")` are found too.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Array as Arr, Record as Rec, String as Str, pipe } from "effect";
import { describe, expect, it } from "vitest";

import { NODE_BUILTINS, PLATFORM_RESIDUALS, type PlatformResidual } from "./platform-residuals.ts";

const SOURCE_ROOT = fileURLToPath(new URL(".", import.meta.url));
const repoRoot = path.resolve(SOURCE_ROOT, "../../..");
const corePackage = path.join(repoRoot, "packages/core/package.json");

export type Specifier = {
  /** Repository-relative, POSIX separators. */
  readonly module: string;
  readonly specifier: string;
};

const posixOf = (file: string): string =>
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
const coreExports = (): Readonly<Record<string, string>> => {
  const pkg = JSON.parse(readFileSync(corePackage, "utf8")) as {
    readonly exports: Readonly<Record<string, { readonly default: string }>>;
  };
  const map: Record<string, string> = {};
  for (const [subpath, target] of Rec.toEntries(pkg.exports)) {
    map[subpath] = path.join(repoRoot, "packages/core", target.default);
  }
  return map;
};

const CANDIDATE_SUFFIXES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"] as const;

const existingFile = (target: string): string | null => {
  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = `${target}${suffix}`;
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // A missing candidate is the next candidate.
    }
  }
  return null;
};

/**
 * The file a specifier names, or `null` for a bare name. A relative specifier
 * that names no file is `null` too: TypeScript owns that error, not this walk.
 */
export const resolveSpecifier = (fromModule: string, specifier: string): string | null => {
  if (Str.startsWith(specifier, ".")) {
    const base = path.posix.join(path.posix.dirname(fromModule), specifier);
    return existingFile(path.join(repoRoot, base));
  }
  if (specifier === "@mdv/core" || Str.startsWith(specifier, "@mdv/core/")) {
    const target = specifier === "@mdv/core" ? "." : `.${Str.slice(specifier, "@mdv/core".length)}`;
    return existingFile(coreExports()[target] ?? "");
  }
  return null;
};

/**
 * Every unresolved specifier the graph from `entry` carries: a `node:` one, a
 * bare builtin, or an `@mdv/*` subpath the exports map cannot name.
 */
export const unresolvedSpecifiersOf = (entry: string): readonly Specifier[] => {
  const seen = new Set<string>();
  const found: Specifier[] = [];

  const visit = (module: string): void => {
    if (seen.has(module)) return;
    seen.add(module);
    const text = readFileSync(path.join(repoRoot, module), "utf8");
    for (const specifier of specifiersIn(text)) {
      const target = resolveSpecifier(module, specifier);
      if (target === null) {
        found.push({ module, specifier });
      } else {
        visit(posixOf(target));
      }
    }
  };

  visit(entry);
  return found;
};

/** The `node:`-shaped and builtin findings, which are the ones a register may permit. */
export const nodeSpecifiersOf = (entry: string): readonly Specifier[] =>
  Arr.filter(
    unresolvedSpecifiersOf(entry),
    (finding) =>
      Str.startsWith(finding.specifier, "node:") || NODE_BUILTINS.includes(finding.specifier),
  );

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
const sourceFiles = (): readonly string[] => {
  const files: string[] = [];
  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const target = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules") visit(target);
      } else if (/\.tsx?$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name)) {
        files.push(posixOf(target));
      }
    }
  };
  visit(path.join(repoRoot, "packages/app/src"));
  visit(path.join(repoRoot, "packages/core/src"));
  return files;
};

describe("the runtime graph carries no Node specifier outside the register", () => {
  it("walks the server entry", () => {
    const found = nodeSpecifiersOf("packages/app/src/main.ts");

    expect(unregisteredSpecifiers(PLATFORM_RESIDUALS, found)).toEqual([]);
  });

  it("walks the client entry and finds nothing unregistered", () => {
    const found = unresolvedSpecifiersOf("packages/app/src/client/main.ts");

    expect(unregisteredSpecifiers(PLATFORM_RESIDUALS, found)).toEqual([]);
  });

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

  it("names a register row that no longer matches a source", () => {
    const files = new Set(sourceFiles());
    const missing = Arr.map(
      Arr.filter(PLATFORM_RESIDUALS, (residual) => !files.has(residual.module)),
      (residual) => `${residual.module} is registered but missing`,
    );

    expect(missing).toEqual([]);
  });
});
