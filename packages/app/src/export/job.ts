// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import {
  EDITOR_PROTOCOL_VERSION,
  type ExportMessage,
  type ExportProgressMessage,
  type ExportResultMessage,
  type ExportStage,
} from "@mdv/core/editor-protocol";
import { exportOptionsOf } from "@mdv/core/export";
import { Effect, FileSystem, Path, Ref, Result } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import type * as HttpPlatform from "effect/http/HttpPlatform";
import type * as HttpServer from "effect/http/HttpServer";

import { COALESCE_WINDOW } from "../coalesce.ts";
import type { CaptureError } from "./capture.ts";
import type { Discovery } from "./discovery.ts";
import { ExportFailure } from "./build.ts";
import { fractionFor, stageCeilingsMs } from "./stages.ts";
import type { WriteError } from "./writer.ts";

/** The one job a session admits: enough to name the running export. */
export type RunningExport = {
  readonly destination: string;
  readonly format: "pdf" | "html";
};

export type ExportJobState = Ref.Ref<RunningExport | null>;

export type ExportBuildOutput = {
  readonly bytes: Uint8Array;
  readonly fetchedRemote: boolean;
};

export type ExportJobDeps = {
  /** One Ref per session: the second request is refused by name, not queued. */
  readonly state: ExportJobState;
  readonly build: (
    input: { readonly request: ExportMessage; readonly sourceBytes: number },
    stage: (name: ExportStage) => Effect.Effect<void>,
  ) => Effect.Effect<
    ExportBuildOutput,
    ExportFailure,
    Path.Path | FileSystem.FileSystem | Digest.Digest
  >;
  readonly write: (input: {
    readonly destination: string;
    readonly bytes: Uint8Array;
  }) => Effect.Effect<
    { readonly bytes: number },
    WriteError,
    Path.Path | FileSystem.FileSystem | SecureRandom.SecureRandom
  >;
  readonly teardown: Effect.Effect<void>;
  readonly now: Effect.Effect<number>;
  readonly deadlineOf: (bytes: number, fetchedRemote: boolean) => number;
  /** A ceiling overrun inside the deadline is a report, never a failure. */
  readonly diagnose?: (input: {
    readonly stage: ExportStage;
    readonly elapsedMs: number;
    readonly ceilingMs: number;
  }) => Effect.Effect<void>;
  /** The PDF branch's three ports; the job owns their order. */
  readonly discover: (
    browser: string | null,
  ) => Effect.Effect<Discovery, never, Path.Path | FileSystem.FileSystem>;
  readonly origin: (input: {
    readonly document: Uint8Array;
    readonly token: string;
  }) => Effect.Effect<
    { readonly url: string; readonly close: Effect.Effect<void> },
    never,
    HttpServer.HttpServer | HttpPlatform.HttpPlatform
  >;
  readonly token: () => Effect.Effect<string, never, SecureRandom.SecureRandom>;
  readonly print: (input: {
    readonly executable: string;
    readonly url: string;
    readonly deadlineMs: number;
    readonly header: boolean;
    readonly footer: boolean;
    readonly pageName: string;
  }) => Effect.Effect<Uint8Array, CaptureError, Path.Path | FileSystem.FileSystem>;
};

/**
 * One export from admission to result. The deadline is fixed once, after the
 * build reports whether it fetched a remote image, so the remote allowance is
 * added at most once. Reports are coalesced to one per 33 ms window and one per
 * stage change. Cancel is out of band: the writer is never called, and the
 * teardown runs before the result frame.
 */
export const runExportJob = (
  deps: ExportJobDeps,
  request: ExportMessage,
  report: (progress: ExportProgressMessage) => Effect.Effect<void>,
  cancel: Effect.Effect<void>,
): Effect.Effect<
  ExportResultMessage,
  ExportFailure,
  | Path.Path
  | FileSystem.FileSystem
  | HttpServer.HttpServer
  | HttpPlatform.HttpPlatform
  | SecureRandom.SecureRandom
  | Digest.Digest
> =>
  Effect.gen(function* () {
    const running = yield* Ref.get(deps.state);
    if (running !== null) {
      // The message keeps the running destination and format: the editor prints it
      // verbatim, and the page keys its own sentence on the stage.
      return yield* ExportFailure.make({
        stage: "busy",
        message: `Markdown Viewer: an export to ${running.destination} as ${running.format} is already running.`,
      });
    }

    yield* Ref.set(deps.state, { destination: request.destination, format: request.format });

    return yield* Effect.ensuring(
      Effect.gen(function* () {
        const start = yield* deps.now;
        let lastStage: ExportStage | null = null;
        let lastReportAt = Number.NEGATIVE_INFINITY;
        let stageStartedAt = start;

        const emit = (stage: ExportStage): Effect.Effect<void> =>
          Effect.gen(function* () {
            const at = yield* deps.now;
            if (stage === lastStage && at - lastReportAt < COALESCE_WINDOW) return;
            lastStage = stage;
            lastReportAt = at;
            yield* report({
              _tag: "exportProgress",
              editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
              stage,
              fraction: fractionFor(stage),
            });
          });

        const enterStage = (stage: ExportStage): Effect.Effect<void> =>
          Effect.gen(function* () {
            const at = yield* deps.now;
            if (lastStage !== null && deps.diagnose !== undefined) {
              const elapsed = at - stageStartedAt;
              const ceiling = stageCeilingsMs[lastStage];
              if (elapsed > ceiling) {
                yield* deps.diagnose({ stage: lastStage, elapsedMs: elapsed, ceilingMs: ceiling });
              }
            }
            stageStartedAt = at;
            yield* emit(stage);
          });

        const cancelled = (): ExportResultMessage => ({
          _tag: "exportResult" as const,
          editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
          outcome: "cancelled" as const,
          path: request.destination,
          format: request.format,
        });

        const sourceBytes = new TextEncoder().encode(request.text).byteLength;
        const raced = yield* Effect.result(
          Effect.raceFirst(
            deps
              .build({ request, sourceBytes }, enterStage)
              .pipe(Effect.map((value) => ({ _tag: "built" as const, value }))),
            cancel.pipe(Effect.map(() => ({ _tag: "cancelled" as const }))),
          ),
        );

        if (Result.isFailure(raced)) return yield* raced.failure;

        if (raced.success._tag === "cancelled") return cancelled();

        const built = raced.success.value;
        const afterBuild = yield* deps.now;

        const deadline = deps.deadlineOf(sourceBytes, built.fetchedRemote);
        if (afterBuild - start > deadline) {
          return yield* ExportFailure.make({
            stage: "build",
            message: `Markdown Viewer: the export exceeded its ${deadline} ms deadline in the build stage.`,
          });
        }

        let output = built.bytes;
        if (request.format === "pdf") {
          yield* enterStage("discover");
          const found = yield* deps.discover(request.browser ?? null);
          if (!found.ok) {
            return yield* ExportFailure.make({ stage: "discover", message: found.message });
          }

          const parsed = exportOptionsOf(request.options);
          const header = Result.isSuccess(parsed) ? parsed.success.header : false;
          const footer = Result.isSuccess(parsed) ? parsed.success.footer : false;

          yield* enterStage("launch");
          const token = yield* deps.token();
          const printed = yield* Effect.scoped(
            Effect.gen(function* () {
              const origin = yield* Effect.acquireRelease(
                deps.origin({ document: built.bytes, token }),
                (opened) => opened.close,
              );
              const at = yield* deps.now;
              const remaining = Math.max(1, deadline - (at - start));

              const attempts = Effect.gen(function* () {
                let last: CaptureError | null = null;
                for (const candidate of found.candidates) {
                  const attempt = yield* Effect.result(
                    deps.print({
                      executable: candidate.path,
                      url: origin.url,
                      deadlineMs: remaining,
                      header,
                      footer,
                      pageName: request.path.split("/").at(-1) ?? request.path,
                    }),
                  );
                  if (Result.isSuccess(attempt)) return attempt.success;
                  last = attempt.failure;
                  // A load failure is the document's, not the engine's.
                  if (attempt.failure.stage === "load") {
                    return yield* ExportFailure.make({
                      stage: "load",
                      message: attempt.failure.message,
                    });
                  }
                }
                return yield* ExportFailure.make({
                  stage: last?.stage ?? "launch",
                  message: last?.message ?? "Markdown Viewer: no print engine answered.",
                });
              });

              return yield* Effect.raceFirst(
                attempts.pipe(Effect.map((bytes) => ({ _tag: "printed" as const, bytes }))),
                cancel.pipe(Effect.map(() => ({ _tag: "cancelled" as const }))),
              );
            }),
          );

          if (printed._tag === "cancelled") return cancelled();
          output = printed.bytes;
        }

        yield* enterStage("write");
        const written = yield* Effect.result(
          deps.write({ destination: request.destination, bytes: output }),
        );
        if (Result.isFailure(written)) {
          return yield* ExportFailure.make({
            stage: "write",
            message: written.failure.message,
          });
        }

        yield* enterStage("teardown");
        return {
          _tag: "exportResult" as const,
          editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
          outcome: "written" as const,
          path: request.destination,
          format: request.format,
        };
      }),
      Effect.gen(function* () {
        yield* deps.teardown;
        yield* Ref.set(deps.state, null);
      }),
    );
  });
