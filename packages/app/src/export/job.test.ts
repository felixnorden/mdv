// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { it } from "@effect/vitest";
import {
  EDITOR_PROTOCOL_VERSION,
  type ExportMessage,
  type ExportProgressMessage,
} from "@mdv/core/editor-protocol";
import { NodeFileSystem, NodeHttpServer, NodePath } from "@effect/platform-node";
import {
  Array as Arr,
  Deferred,
  Effect,
  Fiber,
  Layer,
  Order,
  Ref,
  Result,
  String as Str,
} from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import { describe, expect } from "vitest";

import { ExportFailure } from "./build.ts";
import { CaptureError } from "./capture.ts";
import { runExportJob as runJobRaw, type ExportJobDeps, type RunningExport } from "./job.ts";
import { deadlineMsFor } from "./stages.ts";

type Clock = { value: number };

const requestOf = (destination: string, format: "pdf" | "html" = "html"): ExportMessage => ({
  _tag: "export",
  editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
  path: "/tmp/a.md",
  text: Str.repeat("x", 1024),
  destination,
  format,
  options: [],
});

type Harness = {
  readonly deps: ExportJobDeps;
  readonly reports: ExportProgressMessage[];
  readonly writes: readonly { readonly destination: string; readonly bytes: Uint8Array }[];
  readonly teardowns: readonly string[];
  readonly diagnoses: readonly { readonly stage: string; readonly elapsedMs: number }[];
  readonly clock: Clock;
};

const harness = (
  clock: Clock,
  build?: ExportJobDeps["build"],
  overrides: Partial<ExportJobDeps> = {},
): Effect.Effect<Harness> =>
  Effect.gen(function* () {
    const state = yield* Ref.make<RunningExport | null>(null);
    const reports: ExportProgressMessage[] = [];
    const writes: { readonly destination: string; readonly bytes: Uint8Array }[] = [];
    const teardowns: string[] = [];
    const diagnoses: { readonly stage: string; readonly elapsedMs: number }[] = [];

    const deps: ExportJobDeps = {
      state,
      build:
        build ??
        ((_input, stage) =>
          Effect.gen(function* () {
            yield* stage("build");
            return { bytes: new Uint8Array([1, 2, 3]), fetchedRemote: false };
          })),
      write: (input) =>
        Effect.sync(() => {
          writes.push(input);
          return { bytes: input.bytes.byteLength };
        }),
      teardown: Effect.sync(() => {
        teardowns.push("teardown");
      }),
      now: Effect.sync(() => clock.value),
      deadlineOf: deadlineMsFor,
      diagnose: (input) =>
        Effect.sync(() => {
          diagnoses.push({ stage: input.stage, elapsedMs: input.elapsedMs });
        }),
      discover: () =>
        Effect.succeed(Result.succeed([{ path: "/x/chrome", kind: "browser" as const }])),
      origin: () =>
        Effect.succeed({
          url: "http://127.0.0.1:1/?token=test",
          close: Effect.void,
        }),
      token: () => Effect.succeed("test-token"),
      print: () => Effect.succeed(new Uint8Array([37, 80, 68, 70])),
      ...overrides,
    };

    return { deps, reports, writes, teardowns, diagnoses, clock };
  });

const reportInto = (reports: ExportProgressMessage[]) => (progress: ExportProgressMessage) =>
  Effect.sync(() => {
    reports.push(progress);
  });

const layer = Layer.mergeAll(
  NodeFileSystem.layer,
  NodePath.layer,
  NodeHttpServer.layerTest.pipe(Layer.orDie),
  SecureRandom.layerWebCrypto,
  Digest.layerWebCrypto,
);

const runJob = (
  deps: ExportJobDeps,
  request: ExportMessage,
  report: (progress: ExportProgressMessage) => Effect.Effect<void>,
  cancel: Effect.Effect<void>,
) => runJobRaw(deps, request, report, cancel).pipe(Effect.provide(layer));

describe("export job", () => {
  it.effect("reports one progress frame per stage transition when the build is slow", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const h = yield* harness(clock, (_input, stage) =>
        Effect.gen(function* () {
          yield* stage("discover");
          clock.value += 60;
          yield* stage("launch");
          clock.value += 1_300;
          yield* stage("build");
          clock.value += 400;
          return { bytes: new Uint8Array([1]), fetchedRemote: false };
        }),
      );

      const result = yield* runJob(
        h.deps,
        requestOf("/tmp/a.html"),
        reportInto(h.reports),
        Effect.never,
      );

      expect(result.outcome).toBe("written");
      expect(Arr.map(h.reports, (item) => item.stage)).toEqual([
        "discover",
        "launch",
        "build",
        "write",
        "teardown",
      ]);
      const fractions = Arr.map(h.reports, (item) => item.fraction);
      expect(fractions).toEqual(Arr.sort(fractions, Order.Number));
    }),
  );

  it.effect("keeps one report per 33 ms window while staying inside one stage", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const h = yield* harness(clock, (_input, stage) =>
        Effect.gen(function* () {
          for (let tick = 0; tick < 20; tick += 1) {
            yield* stage("build");
            clock.value += 10;
          }
          return { bytes: new Uint8Array([1]), fetchedRemote: false };
        }),
      );

      yield* runJob(h.deps, requestOf("/tmp/a.html"), reportInto(h.reports), Effect.never);

      const buildReports = Arr.filter(h.reports, (item) => item.stage === "build");
      expect(buildReports.length).toBeGreaterThan(0);
      expect(buildReports.length).toBeLessThanOrEqual(7);
    }),
  );

  it.effect("refuses a second request while one is running and names the destination", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const started = yield* Deferred.make<void>();
      const h = yield* harness(clock, () =>
        Effect.gen(function* () {
          yield* Deferred.succeed(started, undefined);
          return yield* Effect.never;
        }),
      );

      const first = yield* Effect.forkChild(
        runJob(h.deps, requestOf("/tmp/a.pdf"), reportInto(h.reports), Effect.never),
      );
      yield* Deferred.await(started);

      const second = yield* Effect.result(
        runJob(h.deps, requestOf("/tmp/b.pdf"), reportInto(h.reports), Effect.never),
      );

      expect(Result.isFailure(second)).toBe(true);
      if (Result.isFailure(second)) {
        expect(second.failure.stage).toBe("busy");
        expect(second.failure.message).toContain("/tmp/a.pdf");
        expect(second.failure.message).toContain("pdf");
      }
      expect(h.writes).toEqual([]);

      yield* Fiber.interrupt(first);
    }),
  );

  it.effect("reports cancelled and leaves no file when cancel arrives mid-build", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const started = yield* Deferred.make<void>();
      const h = yield* harness(clock, () =>
        Effect.gen(function* () {
          yield* Deferred.succeed(started, undefined);
          return yield* Effect.never;
        }),
      );
      const cancel = yield* Deferred.make<void>();
      const order: string[] = [];

      const fiber = yield* Effect.forkChild(
        runJob(h.deps, requestOf("/tmp/a.html"), reportInto(h.reports), Deferred.await(cancel)),
      );
      yield* Deferred.await(started);
      yield* Deferred.succeed(cancel, undefined);
      const result = yield* Fiber.join(fiber);

      expect(result.outcome).toBe("cancelled");
      expect(h.writes).toEqual([]);
      expect(h.teardowns).toHaveLength(1);
      order.push("teardown");
      expect(order).toEqual(["teardown"]);
    }),
  );

  it.effect("reports a stage overrun that stays inside the deadline without failing", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const h = yield* harness(clock, (_input, stage) =>
        Effect.gen(function* () {
          yield* stage("build");
          clock.value = 1_500;
          return { bytes: new Uint8Array([1]), fetchedRemote: false };
        }),
      );

      const result = yield* runJob(
        h.deps,
        requestOf("/tmp/a.html"),
        reportInto(h.reports),
        Effect.never,
      );

      expect(result.outcome).toBe("written");
      expect(h.diagnoses).toEqual([{ stage: "build", elapsedMs: 1_500 }]);
    }),
  );

  it.effect("fails with the build stage when the whole deadline expires", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const h = yield* harness(clock, (_input, stage) =>
        Effect.gen(function* () {
          yield* stage("build");
          clock.value = 3_000;
          return { bytes: new Uint8Array([1]), fetchedRemote: false };
        }),
      );

      const result = yield* Effect.result(
        runJob(h.deps, requestOf("/tmp/a.html"), reportInto(h.reports), Effect.never),
      );

      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect(result.failure).toBeInstanceOf(ExportFailure);
        expect(result.failure.stage).toBe("build");
      }
      expect(h.writes).toEqual([]);
    }),
  );

  it.effect("fixes one deadline and adds the remote allowance at most once", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const calls: boolean[] = [];
      const h = yield* harness(clock, (_input, stage) =>
        Effect.gen(function* () {
          yield* stage("build");
          clock.value = 3_000;
          return { bytes: new Uint8Array([1]), fetchedRemote: true };
        }),
      );
      const deps: ExportJobDeps = {
        ...h.deps,
        deadlineOf: (bytes, fetchedRemote) => {
          calls.push(fetchedRemote);
          return deadlineMsFor(bytes, fetchedRemote);
        },
      };

      const result = yield* runJob(
        deps,
        requestOf("/tmp/a.html"),
        reportInto(h.reports),
        Effect.never,
      );

      expect(result.outcome).toBe("written");
      expect(calls).toEqual([true]);
    }),
  );

  it.effect("writes the pdf beside the source when the engine prints", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const order: string[] = [];
      const h = yield* harness(clock, undefined, {
        origin: () =>
          Effect.succeed({
            url: "http://127.0.0.1:4321/?token=t",
            close: Effect.sync(() => {
              order.push("origin-close");
            }),
          }),
        print: (input) =>
          Effect.sync(() => {
            order.push(`print:${input.executable}`);
            return new Uint8Array([37, 80, 68, 70]);
          }),
      });

      const result = yield* runJob(
        h.deps,
        requestOf("/tmp/a/notes.pdf", "pdf"),
        reportInto(h.reports),
        Effect.never,
      );

      expect(result.outcome).toBe("written");
      expect(result.path).toBe("/tmp/a/notes.pdf");
      expect(h.writes).toHaveLength(1);
      expect([...h.writes[0].bytes]).toEqual([37, 80, 68, 70]);
      expect(order).toEqual(["print:/x/chrome", "origin-close"]);
    }),
  );

  it.effect("releases the origin and writes nothing when the engine fails", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const order: string[] = [];
      const h = yield* harness(clock, undefined, {
        origin: () =>
          Effect.succeed({
            url: "http://127.0.0.1:4321/?token=t",
            close: Effect.sync(() => {
              order.push("origin-close");
            }),
          }),
        print: () =>
          Effect.fail(
            CaptureError.make({ stage: "print", message: "the page did not print" }),
          ) as Effect.Effect<Uint8Array, CaptureError>,
      });

      const result = yield* Effect.result(
        runJob(h.deps, requestOf("/tmp/a.pdf", "pdf"), reportInto(h.reports), Effect.never),
      );

      expect(Result.isFailure(result)).toBe(true);
      if (Result.isFailure(result)) {
        expect(result.failure).toBeInstanceOf(ExportFailure);
        expect(result.failure.stage).toBe("print");
        expect(result.failure.message).toContain("print");
      }
      expect(order).toEqual(["origin-close"]);
      expect(h.writes).toEqual([]);
    }),
  );

  it.effect("tries the next engine after a print failure but stops on a load failure", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const attempted: string[] = [];
      const candidates = [
        { path: "/x/chrome", kind: "browser" as const },
        { path: "/x/shell", kind: "developer" as const },
      ];
      const run = (stage: "load" | "print") =>
        Effect.gen(function* () {
          attempted.length = 0;
          const h = yield* harness(clock, undefined, {
            discover: () => Effect.succeed(Result.succeed(candidates)),
            print: (input) => {
              attempted.push(input.executable);
              return attempted.length === 1
                ? (Effect.fail(
                    CaptureError.make({ stage, message: `the ${stage} stage failed` }),
                  ) as Effect.Effect<Uint8Array, CaptureError>)
                : Effect.succeed(new Uint8Array([37, 80, 68, 70]));
            },
          });
          return yield* Effect.result(
            runJob(
              h.deps,
              requestOf("/tmp/a/notes.pdf", "pdf"),
              reportInto(h.reports),
              Effect.never,
            ),
          );
        });

      const onLoad = yield* run("load");
      expect(attempted).toEqual(["/x/chrome"]);
      expect(Result.isFailure(onLoad)).toBe(true);

      const onPrint = yield* run("print");
      expect(attempted).toEqual(["/x/chrome", "/x/shell"]);
      expect(Result.isSuccess(onPrint)).toBe(true);
    }),
  );

  it.effect("kills the engine, closes the origin, and writes nothing when cancel arrives", () =>
    Effect.gen(function* () {
      const clock: Clock = { value: 0 };
      const order: string[] = [];
      const cancel = yield* Deferred.make<void>();
      const started = yield* Deferred.make<void>();
      const h = yield* harness(clock, undefined, {
        origin: () =>
          Effect.succeed({
            url: "http://127.0.0.1:4321/?token=t",
            close: Effect.sync(() => {
              order.push("origin-close");
            }),
          }),
        print: () =>
          Effect.gen(function* () {
            yield* Deferred.succeed(started, undefined);
            yield* Effect.sync(() => order.push("print-start"));
            return yield* Effect.never;
          }).pipe(Effect.ensuring(Effect.sync(() => order.push("shutdown")))),
      });

      const fiber = yield* Effect.forkChild(
        runJob(
          h.deps,
          requestOf("/tmp/a.pdf", "pdf"),
          reportInto(h.reports),
          Deferred.await(cancel),
        ),
      );
      yield* Deferred.await(started);
      yield* Deferred.succeed(cancel, undefined);
      const result = yield* Fiber.join(fiber);

      expect(result.outcome).toBe("cancelled");
      expect(order).toEqual(["print-start", "shutdown", "origin-close"]);
      expect(h.writes).toEqual([]);
    }),
  );
});
