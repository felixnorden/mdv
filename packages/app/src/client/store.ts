import type {
  BlockId,
  CursorMessage,
  ExportStage,
  PatchMessage,
  ServerMessage,
  SessionMessage,
  SnapshotMessage,
  WireBlock,
} from "@mdv/core/protocol";
import { Array as Arr, Number as Num } from "effect";

import type { BannerTone } from "./banner-tone.ts";
import { exportedSentence } from "./export-copy.ts";

export type Banner = {
  readonly stage: string;
  readonly message: string;
  /** `error` for a frame, `success` for a written export, `warning` for a reconnect. */
  readonly tone: BannerTone;
  /** The exporter's own stage, on a page export failure only. */
  readonly failureStage?: string;
};

export type ExportFormat = "pdf" | "html";

/** The page's one export task: one sheet, one request in flight, one bar. */
export type ExportSlice = {
  /** Open or not: the chosen format lives beside it, so a close keeps the choice. */
  readonly sheet: boolean;
  readonly format: ExportFormat;
  readonly pending: ExportFormat | null;
  /** Between a cancel press and the frame that answers it: Done and Cancel wait. */
  readonly cancelling: boolean;
  /** Typed by the wire's own stage union, behind `import type`. */
  readonly progress: { readonly stage: ExportStage; readonly fraction: number } | null;
};

export const idleExport: ExportSlice = {
  sheet: false,
  format: "pdf",
  pending: null,
  cancelling: false,
  progress: null,
};

/** Everything the page keeps between server messages. */
export type PreviewState = {
  readonly fileName: string | null;
  readonly title: string | null;
  readonly lastSeq: number;
  readonly order: readonly BlockId[];
  readonly blocks: ReadonlyMap<BlockId, WireBlock>;
  readonly banner: Banner | null;
  /** The newest display values; `null` until the session member arrives. */
  readonly session: SessionMessage | null;
  /** The newest resolved cursor; `null` until the editor sends one. */
  readonly cursor: CursorMessage | null;
  readonly export: ExportSlice;
};

export const emptyPreviewState: PreviewState = {
  fileName: null,
  title: null,
  lastSeq: 0,
  order: [],
  blocks: new Map(),
  banner: null,
  session: null,
  cursor: null,
  export: idleExport,
};

/** The slice back to idle, keeping the reader's format choice (grilled 54, 64). */
const idleWith = (slice: ExportSlice): ExportSlice => ({ ...idleExport, format: slice.format });

/**
 * PT-6/PT-3: a connection opened, so the floor is scoped to this connection and a
 * banner raised before the restart is stale. The retained document and cursor
 * stay behind the banner; no decoded message can reach this transition.
 */
export const connectionOpened = (state: PreviewState): PreviewState => ({
  ...state,
  lastSeq: 0,
  banner: null,
  export: idleWith(state.export),
});

/** The edge's close event: running state cleared, sheet closed, format kept. */
export const connectionClosed = (state: PreviewState): PreviewState => ({
  ...state,
  export: idleWith(state.export),
});

/** Opens the sheet on the format the caller derived from the session member. */
export const openExport = (state: PreviewState, format: ExportFormat): PreviewState => ({
  ...state,
  export: { ...state.export, sheet: true, format },
});

/** Closes the sheet; the format keeps the reader's choice (grilled 51). */
export const closeExport = (state: PreviewState): PreviewState => ({
  ...state,
  export: { ...state.export, sheet: false },
});

/** One request at a time; a cancel press blocks a new request until it settles. */
export const requestExport = (state: PreviewState): PreviewState =>
  state.export.pending !== null || state.export.cancelling
    ? state
    : {
        ...state,
        export: { ...state.export, pending: state.export.format, progress: null },
      };

/**
 * Idle at once, values kept, guard set: the answering frame is applied whenever
 * it arrives, so a written result still closes the sheet and names its file.
 */
export const cancelExport = (state: PreviewState): PreviewState =>
  state.export.pending === null
    ? state
    : {
        ...state,
        export: {
          ...state.export,
          pending: null,
          progress: null,
          cancelling: true,
        },
      };

/** The bar never regresses and never leaves 0–1 (grilled 62). */
const fractionOf = (slice: ExportSlice, frame: number): number => {
  const clamped = Num.clamp({ minimum: 0, maximum: 1 })(frame);
  return Math.max(slice.progress?.fraction ?? 0, clamped);
};

/**
 * The whole client contract is this pure reducer: an optional order, upserts,
 * removals, a stale-seq guard, and the last good document behind a banner.
 */
export const applyServerMessage = (state: PreviewState, message: ServerMessage): PreviewState => {
  if (message._tag === "ready") return { ...state, fileName: message.fileName };

  if (message._tag === "error") {
    const exportFailure = message.stage === "export";
    return {
      ...state,
      banner: {
        stage: message.stage,
        message: message.message,
        tone: "error",
        ...(message.failureStage === undefined ? {} : { failureStage: message.failureStage }),
      },
      export: exportFailure ? { ...state.export, pending: null, cancelling: false } : state.export,
    };
  }

  // Both branches sit before the document stale-seq guard (G-32).
  if (message._tag === "session") {
    return {
      ...state,
      session:
        state.session === null
          ? message
          : { ...state.session, ...message, _tag: "session" as const },
    };
  }
  if (message._tag === "cursor") {
    return message.seq < state.lastSeq ? state : { ...state, cursor: message };
  }

  // A progress before any request is stale; a result is always applied, because
  // the export did finish even when a cancel press already returned the body.
  if (message._tag === "exportProgress") {
    if (state.export.pending === null) {
      // A late progress is stale for the bar, but it is still news that the job
      // is alive, so it settles a cancel press.
      return state.export.cancelling
        ? { ...state, export: { ...state.export, cancelling: false } }
        : state;
    }
    return {
      ...state,
      export: {
        ...state.export,
        cancelling: false,
        progress: {
          // A bar keeps the highest stage it has reported, not the latest frame's.
          stage:
            state.export.progress !== null &&
            fractionOf(state.export, message.fraction) === state.export.progress.fraction
              ? state.export.progress.stage
              : message.stage,
          fraction: fractionOf(state.export, message.fraction),
        },
      },
    };
  }

  if (message._tag === "exportResult") {
    const idle: ExportSlice = {
      ...state.export,
      pending: null,
      cancelling: false,
      progress: null,
    };
    return {
      ...state,
      export: { ...idle, sheet: message.outcome === "written" ? false : idle.sheet },
      banner:
        message.outcome === "written"
          ? {
              stage: "export",
              message: exportedSentence(message.fileName),
              tone: "success",
            }
          : state.banner,
    };
  }

  if (message.seq <= state.lastSeq) return state; // PT-3

  if (message._tag === "snapshot") return applySnapshot(state, message);

  return applyPatch(state, message);
};

/**
 * A document message clears the banner, except the success copy: the export's
 * sentence lives until the next export, error or reconnect, so a save does not
 * take the reader's confirmation away.
 */
const bannerAfterDocument = (banner: Banner | null): Banner | null =>
  banner?.tone === "success" ? banner : null;

const applySnapshot = (state: PreviewState, message: SnapshotMessage): PreviewState => ({
  ...state,
  title: message.title,
  lastSeq: message.seq,
  order: Arr.map(message.blocks, (block) => block.id),
  blocks: new Map(Arr.map(message.blocks, (block) => [block.id, block] as const)),
  banner: null,
});

const applyPatch = (state: PreviewState, message: PatchMessage): PreviewState => {
  const blocks = new Map(state.blocks);
  for (const block of message.upserts) blocks.set(block.id, block);
  for (const id of message.removed) blocks.delete(id);

  return {
    ...state,
    title: message.title,
    lastSeq: message.seq,
    order: message.order ?? state.order,
    blocks,
    banner: bannerAfterDocument(state.banner),
  };
};
