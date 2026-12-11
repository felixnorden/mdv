// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import {
  EMPTY_MENTION_DIAGNOSTICS,
  type DocumentModel,
  type MentionDiagnostics,
  type RenderError,
  type TocListType,
} from "@mdv/core";
import {
  buildExportDocument,
  drawScript,
  insertDocumentToc,
  printSurface,
  readinessScript,
  type ExportOptions,
} from "@mdv/core/export";
import { Array as Arr, Effect, FileSystem, Path, Result, Schema } from "effect";
import { Digest } from "effect/crypto";

import { resolveDocument, type FetchRemoteImage, type UserSheets } from "./resolver.ts";
import { familyBundlesOf } from "./families.ts";

/** Every stage an export can fail at. The page's copy table is a Record over this. */
export const EXPORT_FAILURE_STAGES = [
  "render",
  "resolve",
  "document",
  "build",
  "write",
  "discover",
  "launch",
  "load",
  "print",
  "teardown",
  // The refusal: another export already holds the session's one slot.
  "busy",
] as const;

export type ExportFailureStage = (typeof EXPORT_FAILURE_STAGES)[number];

export class ExportFailure extends Schema.TaggedError<
  ExportFailure,
  { readonly brand: unique symbol }
>()("ExportFailure", {
  stage: Schema.Literals(EXPORT_FAILURE_STAGES),
  message: Schema.String,
}) {}

export type BuildInput = {
  readonly source: string;
  readonly destination: string;
  readonly options: ExportOptions;
  readonly render: (text: string) => Effect.Effect<DocumentModel, RenderError, Digest.Digest>;
  readonly clientDir: string;
  readonly roots: {
    readonly sourceRoot: string | null;
    readonly imageRoot: string | null;
  };
  readonly allowRemote: boolean;
  /** The renderer's TOC list type, so the option's list matches the preview. */
  readonly tocListType?: TocListType;
  readonly userSheets?: UserSheets;
  readonly fetchImage?: FetchRemoteImage;
};

export type BuildResult = {
  readonly html: string;
  readonly bytes: Uint8Array;
  readonly fetchedRemote: boolean;
  /** The record the printing edge prints; the model itself never leaves the render. */
  readonly mentions: MentionDiagnostics;
};

/**
 * One path from a source string to one self-contained document. The CLI, the
 * session, and the job all call this function.
 */
export const buildHtmlExport = Effect.fnUntraced(function* (
  input: BuildInput,
): Effect.fn.Return<BuildResult, ExportFailure, Path.Path | FileSystem.FileSystem | Digest.Digest> {
  const model = yield* input
    .render(input.source)
    .pipe(
      Effect.mapError((error: RenderError) =>
        ExportFailure.make({ stage: "render", message: error.message }),
      ),
    );

  const resolved = yield* resolveDocument({
    model,
    options: input.options,
    destination: input.destination,
    clientDir: input.clientDir,
    roots: input.roots,
    allowRemote: input.allowRemote,
    ...(input.userSheets === undefined ? {} : { userSheets: input.userSheets }),
    ...(input.fetchImage === undefined ? {} : { fetchImage: input.fetchImage }),
  }).pipe(
    Effect.mapError((error) => ExportFailure.make({ stage: "resolve", message: error.message })),
  );

  const blocks = insertDocumentToc({
    model,
    blocks: resolved.blocks,
    options: input.options,
    ...(input.tocListType === undefined ? {} : { listType: input.tocListType }),
  });

  const families = yield* familyBundlesOf({ model, clientDir: input.clientDir });
  if (Result.isFailure(families)) {
    return yield* ExportFailure.make({
      stage: "build",
      message: `Markdown Viewer: the export's diagram bundle for ${Arr.join(families.failure.missing, ", ")} is missing; run bun run build.`,
    });
  }

  const bundles = families.success;

  const document = buildExportDocument({
    model,
    options: input.options,
    blocks,
    parts: {
      clientCss: resolved.clientCss,
      tokenCss: resolved.tokenCss,
      userCss: resolved.userCss,
      printCss: printSurface(input.options),
      families: bundles.bundles,
      scripts: {
        draw: drawScript({ families: bundles.families }),
        readiness: readinessScript({ families: bundles.families }),
      },
    },
  });

  if (Result.isFailure(document)) {
    return yield* ExportFailure.make({
      stage: "document",
      message: "Markdown Viewer: the document contains a script and cannot be exported.",
    });
  }

  return {
    html: document.success,
    bytes: new TextEncoder().encode(document.success),
    fetchedRemote: resolved.fetchedRemote,
    mentions: model.mentions ?? EMPTY_MENTION_DIAGNOSTICS,
  };
});
