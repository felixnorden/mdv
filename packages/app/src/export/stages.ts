import { EXPORT_STAGES, type ExportStage } from "@mdv/core/editor-protocol";
import { Number as Num } from "effect";

export type { ExportStage };

/**
 * The per-stage ceilings label the work; one deadline fails. They do not add up
 * to the deadline, because `build`'s network part is spent only by a document
 * that fetches a remote image.
 */
export const stageCeilingsMs: Readonly<Record<ExportStage, number>> = {
  discover: 50,
  launch: 1_250,
  build: 1_000,
  load: 500,
  print: 350,
  write: 100,
  teardown: 200,
};

/** One document's remote fetch allowance, added once after the render. */
export const REMOTE_ALLOWANCE_MS = 750;

/** PF-8's two anchors: 2 700 ms at 100 KB and 13 500 ms at 1 MB. */
export const DEADLINE_SMALL_MS = 2_700;
export const DEADLINE_LARGE_MS = 13_500;
export const SMALL_BYTES = 100 * 1024;
export const LARGE_BYTES = 1024 * 1024;

/** The stage's fraction is its position in the closed list, never a timer. */
export const fractionFor = (stage: ExportStage): number => {
  const index = EXPORT_STAGES.indexOf(stage);
  return (Math.max(0, index) + 1) / EXPORT_STAGES.length;
};

/** Linear on source bytes, clamped at both ends, plus one remote allowance. */
export const deadlineMsFor = (bytes: number, fetchedRemote: boolean): number => {
  const ratio = Num.clamp({ minimum: 0, maximum: 1 })(
    (bytes - SMALL_BYTES) / (LARGE_BYTES - SMALL_BYTES),
  );
  const base = DEADLINE_SMALL_MS + (DEADLINE_LARGE_MS - DEADLINE_SMALL_MS) * ratio;
  return Math.round(base + (fetchedRemote ? REMOTE_ALLOWANCE_MS : 0));
};
