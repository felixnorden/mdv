import type { ExportStage } from "@mdv/core/protocol";

import type { ExportFailureStage } from "../export/build.ts";

/**
 * One short sentence per stage. The page never prints the engine's own
 * diagnostics: a stage is all it maps, and an unknown one falls back to the
 * frame's message in `bannerSentence`.
 */
const FAILURE_SENTENCES: Record<ExportFailureStage, string> = {
  render: "The document could not be rendered for the export.",
  resolve: "A file the export needs could not be resolved.",
  document: "This document cannot be exported.",
  build: "The export page could not be built.",
  write: "The file could not be written.",
  discover: "This export needs a print engine, and none was found on this machine.",
  launch: "The print engine could not be started.",
  load: "The print engine could not load the page.",
  print: "The page could not be printed.",
  teardown: "The export finished, but its cleanup failed.",
  busy: "Another export is already running. Try again when it finishes.",
};

const knownStage = (stage: string): stage is ExportFailureStage => stage in FAILURE_SENTENCES;

/** The reader's sentence for one stage; an unknown value gets the generic one. */
export const failureSentence = (stage: string): string =>
  knownStage(stage) ? FAILURE_SENTENCES[stage] : "The export failed.";

export type BannerCopy = {
  readonly stage: string;
  readonly message: string;
  readonly failureStage?: string;
};

/**
 * The banner's sentence: an export failure names the exporter's stage, and any
 * other frame keeps the stage prefix it has always printed. A frame whose
 * `failureStage` is missing or unknown prints its own message verbatim (grilled
 * 25, 60).
 */
export const bannerSentence = (banner: BannerCopy): string => {
  if (banner.stage !== "export") return `${banner.stage}: ${banner.message}`;
  if (banner.failureStage === undefined || !knownStage(banner.failureStage)) {
    return banner.message;
  }
  return FAILURE_SENTENCES[banner.failureStage];
};

/** One line per stage while the bar runs; the idle body shows no stage. */
const STAGE_SENTENCES: Record<ExportStage, string> = {
  discover: "Looking for a print engine",
  launch: "Starting the print engine",
  build: "Building the page",
  load: "Loading the page",
  print: "Printing",
  write: "Writing the file",
  teardown: "Cleaning up",
};

export const stageSentence = (stage: ExportStage): string => STAGE_SENTENCES[stage];

/** The written result's one sentence: the banner and the polite region print it. */
export const exportedSentence = (fileName: string): string => `Exported to ${fileName}`;
