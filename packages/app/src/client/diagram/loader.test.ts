// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { FAMILY_TABLE } from "@mdv/core/protocol";
import { Array as Arr, Effect, Order, Record as Rec, String as Str, pipe } from "effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import { describe, expect, vi } from "vitest";

import type { DiagramModule } from "./loader.ts";
import { jsonValueOf } from "@mdv/core/json-text";
import { createLoader, MODULES } from "./loader.ts";
import { PlatformTestLayer } from "../../test-platform.ts";

/** A promise the test releases by hand: the loader's import point is declared as one. */
const gateOf = <A>(): { readonly promise: Promise<A>; readonly release: (value: A) => void } => {
  let release: (value: A) => void = () => undefined;
  const promise = Effect.runPromise(
    Effect.callback<A>((resume) => {
      release = (value) => resume(Effect.succeed(value));
    }),
  );
  return { promise, release };
};

describe("load", () => {
  it.effect("imports a family once when two blocks request it", () =>
    Effect.gen(function* () {
      const { promise: arrival, release } = gateOf<DiagramModule>();
      const module: DiagramModule = { default: { type: "flowchart" } };
      const importFamily = vi.fn(() => arrival);
      const load = createLoader({ importFamily, schedule: (run) => run() });

      const first = load("flowchart");
      const second = load("flowchart");
      release(module);

      const settled = yield* Effect.promise(() => Promise.all([first, second]));
      expect(settled).toEqual([module, module]);
      expect(importFamily).toHaveBeenCalledTimes(1);
      expect(importFamily).toHaveBeenCalledWith("flowchart");
    }),
  );

  it.effect("resolves the same module twice without importing when two callers finish", () =>
    Effect.gen(function* () {
      const module: DiagramModule = { default: {} };
      const importFamily = vi.fn((): Promise<DiagramModule> => Promise.resolve(module));
      const load = createLoader({ importFamily, schedule: (run) => run() });

      const first = yield* Effect.promise(() => load("flowchart"));
      const second = yield* Effect.promise(() => load("flowchart"));

      expect(first).toBe(module);
      expect(second).toBe(module);
      expect(importFamily).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("imports each family once when a document names nine blocks of one family", () =>
    Effect.gen(function* () {
      const { promise: arrival, release } = gateOf<DiagramModule>();
      const importFamily = vi.fn(() => arrival);
      const load = createLoader({ importFamily, schedule: (run) => run() });

      const promises = Array.from({ length: 9 }, () => load("flowchart"));
      release({ default: {} });
      // Every caller of one family holds the loader's own promise; await them all.
      yield* Effect.forEach(promises, (promise) => Effect.promise(() => promise), {
        concurrency: 1,
      });

      expect(importFamily).toHaveBeenCalledTimes(1);
    }),
  );

  it.effect("requests nothing when the family has no module", () =>
    Effect.gen(function* () {
      const load = createLoader({ schedule: (run) => run() });

      yield* Effect.promise(() =>
        expect(load("quadrantChart")).rejects.toThrow("no diagram module for quadrantChart"),
      );
    }),
  );

  it.effect("does not import before the scheduler releases it", () =>
    Effect.gen(function* () {
      const importFamily = vi.fn((): Promise<DiagramModule> => Promise.resolve({ default: {} }));
      const scheduler: { run: (() => void) | null } = { run: null };
      const load = createLoader({
        importFamily,
        schedule: (run) => {
          scheduler.run = run;
        },
      });

      const promise = load("flowchart");
      expect(importFamily).not.toHaveBeenCalled();

      scheduler.run?.();
      const loaded = yield* Effect.promise(() => promise);
      expect(loaded).toEqual({ default: {} });
      expect(importFamily).toHaveBeenCalledTimes(1);
    }),
  );
});

/** Every file under a directory, at any depth. */
const walk = Effect.fnUntraced(function* (
  directory: string,
): Effect.fn.Return<readonly string[], never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const found: string[] = [];
  for (const entry of yield* fileSystem.readDirectoryEntries(directory).pipe(Effect.orDie)) {
    const full = path.join(directory, entry.name);
    if (entry.type === "Directory") {
      found.push(...(yield* walk(full)));
      continue;
    }
    found.push(full);
  }
  return found;
});

const sources = Effect.fnUntraced(function* (): Effect.fn.Return<
  readonly { readonly path: string; readonly source: string }[],
  never,
  FileSystem.FileSystem | Path.Path
> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const clientDir = path.join(import.meta.dirname, "..");
  const files = yield* walk(clientDir);
  const wanted = Arr.filter(
    files,
    (file) =>
      (Str.endsWith(file, ".ts") || Str.endsWith(file, ".tsx")) &&
      !Str.endsWith(file, ".test.ts") &&
      !Str.endsWith(file, ".test.tsx"),
  );
  const found: { readonly path: string; readonly source: string }[] = [];
  for (const file of wanted) {
    found.push({
      path: path.relative(clientDir, file),
      source: yield* fileSystem.readFileString(file).pipe(Effect.orDie),
    });
  }
  return found;
});

describe("the lazy boundary", () => {
  it("registers exactly the table's covered families when both sets are read", () => {
    const covered = Arr.map(
      Arr.filter(FAMILY_TABLE, (row) => row.coverage === "covered"),
      (row) => row.name,
    );

    expect(Arr.sort(Rec.keys(MODULES), Order.String)).toEqual(Arr.sort(covered, Order.String));
  });

  it.effect(
    "names the renderer's diagram entries only in the loader when the client directory is scanned",
    () =>
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const scanned = yield* sources();
        const offenders = pipe(
          scanned,
          Arr.filter((file) => file.path !== path.join("diagram", "loader.ts")),
          Arr.filter((file) => Str.includes(file.source, "pele/diagrams/")),
          Arr.map((file) => file.path),
        );

        expect(offenders).toEqual([]);
      }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("imports the renderer or the sanitiser only from the diagram directory", () =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const scanned = yield* sources();
      const offenders = pipe(
        scanned,
        Arr.filter(
          (file) => !Str.startsWith(file.path, `diagram${path.sep}`) && file.path !== "diagram",
        ),
        Arr.filter((file) =>
          Arr.some(["pele/", "hast-util-from-html", "hast-util-sanitize"], (needle) =>
            Str.includes(file.source, needle),
          ),
        ),
        Arr.map((file) => file.path),
      );

      expect(offenders).toEqual([]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("core declares no renderer dependency when its manifest is read", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const text = yield* fileSystem
        .readFileString(`${import.meta.dirname}/../../../../core/package.json`)
        .pipe(Effect.orDie);
      const manifest = jsonValueOf(text) as {
        readonly dependencies?: Readonly<Record<string, string>>;
        readonly devDependencies?: Readonly<Record<string, string>>;
      };

      expect(manifest.dependencies?.["pele"]).toBeUndefined();
      expect(manifest.devDependencies?.["pele"]).toBeUndefined();
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
