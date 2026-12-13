// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
import { it } from "@effect/vitest";
import { validateConfiguration, type NormalizedConfiguration } from "@mdv/core/config";
import { NodeHttpServer } from "@effect/platform-node";
import { Array as Arr, Deferred, Effect, Layer, Ref, Result } from "effect";
import { describe, expect } from "vitest";

import { PlatformTestLayer } from "../test-platform.ts";
import { ExportFailure, type ExportFailureStage } from "./build.ts";
import type { ExportBuildOutput, RunningExport } from "./job.ts";
import { runExportSlot, type ExportObservation, type ExportSlotDeps } from "./slot.ts";
import { deadlineMsFor, fractionFor } from "./stages.ts";

const configuration = (): NormalizedConfiguration => {
  const validated = validateConfiguration([]);
  if (Result.isFailure(validated)) throw new Error("the declaration produced no defaults");
  return validated.success;
};

type Harness = {
  readonly deps: ExportSlotDeps;
  readonly reports: ExportObservation[];
  readonly writes: readonly { readonly destination: string; readonly bytes: Uint8Array }[];
  readonly state: Ref.Ref<RunningExport | null>;
};

const harness = (
  build: ExportSlotDeps["build"],
  overrides: Partial<ExportSlotDeps> = {},
): Effect.Effect<Harness> =>
  Effect.gen(function* () {
    const state = yield* Ref.make<RunningExport | null>(null);
    const reports: ExportObservation[] = [];
    const writes: { readonly destination: string; readonly bytes: Uint8Array }[] = [];

    const unused = () => Effect.die(new Error("this test never reaches the PDF branch"));
    const deps: ExportSlotDeps = {
      state,
      build,
      write: (input) =>
        Effect.sync(() => {
          writes.push(input);
          return { bytes: input.bytes.byteLength };
        }),
      teardown: Effect.void,
      now: Effect.succeed(0),
      deadlineOf: deadlineMsFor,
      discover: unused,
      origin: unused,
      token: unused,
      print: unused,
      ...overrides,
    };

    return { deps, reports, writes, state };
  });

const request = (
  overrides: Partial<{ destination: string | null; format: "pdf" | "html" }> = {},
) => ({
  source: "# hello\n",
  sourcePath: "/docs/a.md",
  format: overrides.format ?? ("html" as const),
  destination: overrides.destination ?? null,
  options: [],
  browser: null,
  configuration: configuration(),
});

/** The slot's service set, including the two HTTP services the PDF branch needs. */
const SlotTestLayer = Layer.mergeAll(PlatformTestLayer, NodeHttpServer.layerTest.pipe(Layer.orDie));

const buildOnce =
  (output: ExportBuildOutput = { bytes: new Uint8Array([1, 2, 3]), fetchedRemote: false }) =>
  (_input: Parameters<ExportSlotDeps["build"]>[0], stage: Parameters<ExportSlotDeps["build"]>[1]) =>
    Effect.gen(function* () {
      yield* stage("build");
      return output;
    });

describe("export slot", () => {
  it.effect("derives the destination beside the source when the request names none", () =>
    Effect.gen(function* () {
      const h = yield* harness(buildOnce());
      const reports: ExportObservation[] = [];

      const result = yield* runExportSlot(h.deps, request(), (observation) =>
        Effect.sync(() => {
          reports.push(observation);
        }),
      );

      expect(Arr.map(h.writes, (write) => write.destination)).toEqual(["/docs/a.html"]);
      expect(result).toEqual({
        _tag: "result",
        outcome: "written",
        fileName: "a.html",
        format: "html",
      });
      expect(reports.at(-1)).toEqual(result);
    }).pipe(Effect.provide(SlotTestLayer)),
  );

  it.effect("reports the exporter's stages as neutral progress", () =>
    Effect.gen(function* () {
      const h = yield* harness((_input, stage) =>
        Effect.gen(function* () {
          yield* stage("discover");
          yield* stage("print");
          return { bytes: new Uint8Array([1]), fetchedRemote: false };
        }),
      );
      const reports: ExportObservation[] = [];

      yield* runExportSlot(h.deps, request(), (observation) =>
        Effect.sync(() => {
          reports.push(observation);
        }),
      );

      expect(reports.slice(0, 2)).toEqual([
        { _tag: "progress", stage: "discover", fraction: fractionFor("discover") },
        { _tag: "progress", stage: "print", fraction: fractionFor("print") },
      ]);
      expect(Arr.filter(reports, (observation) => observation._tag === "result")).toHaveLength(1);
    }).pipe(Effect.provide(SlotTestLayer)),
  );

  it.effect("refuses a second request with the busy stage while naming the running export", () =>
    Effect.gen(function* () {
      const h = yield* harness(buildOnce());
      yield* Ref.set(h.state, { destination: "/docs/a.html", format: "html" as const });

      const failure = yield* Effect.flip(runExportSlot(h.deps, request(), () => Effect.void));

      expect(failure).toBeInstanceOf(ExportFailure);
      const stage: ExportFailureStage = failure.stage;
      expect(stage).toBe("busy");
      expect(failure.message).toContain("/docs/a.html");
      expect(failure.message).toContain("html");
    }).pipe(Effect.provide(SlotTestLayer)),
  );

  it.effect("answers one cancelled result and never writes when the cancel wins", () =>
    Effect.gen(function* () {
      const cancel = yield* Deferred.make<void>();
      yield* Deferred.succeed(cancel, undefined);
      const h = yield* harness((_input, stage) =>
        Effect.gen(function* () {
          yield* stage("build");
          return yield* Effect.never;
        }),
      );

      const result = yield* runExportSlot(
        h.deps,
        request(),
        () => Effect.void,
        Deferred.await(cancel),
      );

      expect(result).toEqual({
        _tag: "result",
        outcome: "cancelled",
        fileName: "a.html",
        format: "html",
      });
      expect(h.writes).toEqual([]);
      const running = yield* Ref.get(h.state);
      expect(running).toBeNull();
    }).pipe(Effect.provide(SlotTestLayer)),
  );

  it.effect("refuses a request whose source path is empty", () =>
    Effect.gen(function* () {
      const h = yield* harness(buildOnce());

      const failure = yield* Effect.flip(
        runExportSlot({ ...h.deps }, { ...request(), sourcePath: "" }, () => Effect.void),
      );

      expect(failure.message).toContain("no name");
      expect(h.writes).toEqual([]);
    }).pipe(Effect.provide(SlotTestLayer)),
  );
});
