// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import type { NormalizedConfiguration } from "@mdv/core/config";
import {
  EDITOR_PROTOCOL_VERSION,
  type ExportMessage,
  type ExportStage,
} from "@mdv/core/editor-protocol";
import { Effect, FileSystem, Path } from "effect";
import { Digest, SecureRandom } from "effect/crypto";
import type * as HttpPlatform from "effect/http/HttpPlatform";
import type * as HttpServer from "effect/http/HttpServer";

import { ExportFailure } from "./build.ts";
import { runExportJob, type ExportBuildOutput, type ExportJobDeps } from "./job.ts";
import { resolveExportTarget } from "./target.ts";

/** Every service the export path needs; the entrypoint provides all six. */
export type ExportServices =
  | Path.Path
  | FileSystem.FileSystem
  | HttpServer.HttpServer
  | HttpPlatform.HttpPlatform
  | SecureRandom.SecureRandom
  | Digest.Digest;

/**
 * The slot's request: neither wire's frame, but the values both carriers can
 * supply. `destination: null` derives the file beside the source from the
 * format, and `configuration` is the live session configuration, read when the
 * request runs so an unsaved edit and a fresh config are what the export uses.
 */
export type ExportSlotRequest = {
  readonly source: string;
  readonly sourcePath: string;
  readonly format: "pdf" | "html";
  readonly destination: string | null;
  /** The carrier's option envelope; the exporter validates it before use. */
  readonly options: unknown;
  /** The page's resolved code slots; the editor supplies none, so it omits them. */
  readonly pageCodeThemes?: { readonly light: string | null; readonly dark: string | null };
  /** The editor's `browser.name`; the page has no such option, so it sends null. */
  readonly browser: string | null;
  readonly configuration: NormalizedConfiguration;
};

/** One observation stream: progress while the job runs, then one terminal result. */
export type ExportObservation =
  | { readonly _tag: "progress"; readonly stage: ExportStage; readonly fraction: number }
  | {
      readonly _tag: "result";
      readonly outcome: "written" | "cancelled";
      readonly fileName: string;
      readonly format: "pdf" | "html";
    };

/**
 * The job's ports, except `build`: the slot hands its own request to the
 * builder, so no caller has to assemble an editor frame.
 */
export type ExportSlotDeps = Omit<ExportJobDeps, "build"> & {
  readonly build: (
    input: { readonly request: ExportSlotRequest; readonly sourceBytes: number },
    stage: (name: ExportStage) => Effect.Effect<void>,
  ) => Effect.Effect<
    ExportBuildOutput,
    ExportFailure,
    Path.Path | FileSystem.FileSystem | Digest.Digest
  >;
};

const frameOf = (request: ExportSlotRequest, destination: string): ExportMessage => ({
  _tag: "export",
  editorProtocolVersion: EDITOR_PROTOCOL_VERSION,
  path: request.sourcePath,
  text: request.source,
  destination,
  format: request.format,
  options: request.options,
  ...(request.browser === null ? {} : { browser: request.browser }),
});

/**
 * The design's wire-to-job boundary: the only place that decides what one
 * export request means. The job keeps its own admission, so a second request is
 * refused there and not here.
 */
export const runExportSlot = (
  deps: ExportSlotDeps,
  request: ExportSlotRequest,
  report: (observation: ExportObservation) => Effect.Effect<void>,
  cancel: Effect.Effect<void> = Effect.never,
): Effect.Effect<ExportObservation, ExportFailure, ExportServices> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    const target = yield* resolveExportTarget({
      argument: request.destination,
      sourcePath: request.sourcePath,
      configuredFormat: request.format,
    });
    if ("message" in target) {
      return yield* ExportFailure.make({ stage: "document", message: target.message });
    }

    const jobDeps: ExportJobDeps = {
      ...deps,
      build: (input, stage) => deps.build({ request, sourceBytes: input.sourceBytes }, stage),
    };

    const result = yield* runExportJob(
      jobDeps,
      frameOf(request, target.destination),
      (progress) =>
        report({ _tag: "progress", stage: progress.stage, fraction: progress.fraction }),
      cancel,
    );

    const observation: ExportObservation = {
      _tag: "result",
      outcome: result.outcome,
      fileName: path.basename(result.path),
      format: result.format,
    };
    yield* report(observation);
    return observation;
  });
