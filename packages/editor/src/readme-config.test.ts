// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { Array as Arr, Effect, String as Str } from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect } from "vitest";

import { configKeys } from "@mdv/core/config";

import { PlatformTestLayer } from "./test-platform.ts";

/** `packages/editor`, one directory above this file. */
const readmePath = `${import.meta.dirname}/../README.md`;

type Cell = {
  readonly setupPath: string;
  readonly variable: string;
  readonly values: readonly string[];
  readonly fallback: string;
};

/** One row of the README's configuration table, as a copy-paste reader sees it. */
const cells = (line: string): Cell => {
  const parts = Arr.map(Str.split(line, "|"), (part) => Str.trim(part));
  const unquote = (cell: string): string => Str.replaceAll(cell, "`", "");
  return {
    setupPath: unquote(parts[1] ?? ""),
    variable: unquote(parts[2] ?? ""),
    values: Arr.map([...Str.matchAll(parts[3] ?? "", /`([^`]+)`/g)], (match) => match[1] ?? ""),
    fallback: unquote(parts[4] ?? ""),
  };
};

/** The table the README ships, read once per test. */
const documentedRows = Effect.fnUntraced(function* (): Effect.fn.Return<
  ReadonlyArray<Cell>,
  never,
  FileSystem.FileSystem
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const readme = yield* fileSystem.readFileString(readmePath).pipe(Effect.orDie);
  return Arr.map(
    Arr.filter(Str.split(readme, "\n"), (line) => /^\| `(?:theme|preview|export)\./u.test(line)),
    cells,
  );
});

const declared = new Map(Arr.map(configKeys(), (key) => [key.name, key]));

describe("the README's configuration table", () => {
  it.effect("documents at least the appearance and export keys", () =>
    Effect.gen(function* () {
      const documented = yield* documentedRows();
      expect(documented.length).toBeGreaterThanOrEqual(10);
      for (const name of [
        "theme.mode",
        "theme.page_light",
        "theme.page_dark",
        "theme.code_light",
        "theme.code_dark",
        "export.format",
      ]) {
        expect(Arr.map(documented, (cell) => cell.setupPath)).toContain(name);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("names a variable and a key that both exist", () =>
    Effect.gen(function* () {
      const documented = yield* documentedRows();
      for (const cell of documented) {
        const key = declared.get(cell.setupPath);
        expect(key, cell.setupPath).toBeDefined();
        expect(key?.vimName, cell.setupPath).toBe(cell.variable);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("lists the admitted names exactly, so a reader cannot copy a refused one", () =>
    Effect.gen(function* () {
      const documented = yield* documentedRows();
      for (const cell of documented) {
        const values = declared.get(cell.setupPath)?.values ?? [];
        if (values.length === 0) continue;
        expect(cell.values, cell.setupPath).toEqual([...values]);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("states the declared default wherever the table states one", () =>
    Effect.gen(function* () {
      const documented = yield* documentedRows();
      for (const cell of documented) {
        const key = declared.get(cell.setupPath);
        const declaredDefault = key?.default;
        const spelled = typeof declaredDefault === "string" ? declaredDefault : null;
        if (cell.fallback === "" || Str.includes(cell.fallback, " ")) continue;
        expect(cell.fallback, cell.setupPath).toBe(spelled ?? String(declaredDefault));
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
