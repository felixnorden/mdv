// @effect-diagnostics unstableApiUsage:off
// effect/reactivity is @stability unstable API: one batch writes the page's state.
/**
 * The ingest edge: one ordered message in, one batch of atom writes out, and the
 * two marks out. It is the ported arm's only fold site — the wire's reducer runs
 * here once, imported from the shared store unmodified — so the fold, the
 * appearance and the anchor capture happen in this one place and nowhere else.
 *
 * `preview:patch` is written after the fold returns and before the caller paints,
 * so it alone defines patch latency. `preview:fold` exists beside it for the
 * browser assertion that orders the fold against the paint.
 */
import { Match } from "effect";
import type { AtomRegistry } from "effect/reactivity";
import { Atom } from "effect/reactivity";
import type { CursorMessage, ServerMessage } from "@mdv/core/protocol";

import { applyServerMessage, type PreviewState } from "../store.ts";
import { writeAppearance, writeDocument, documentAtom, type Settle } from "./atoms.ts";
import { sessionAppearanceOf, type Environment } from "./environment.ts";
import { captureAnchorHere } from "./infrastructure.ts";
import { diagramRegions } from "./diagram-watch.ts";
import { exportJobAtom, writeExportJob, writeExportOutcome, writeFrame } from "./atoms.ts";

export type IngestDeps = {
  readonly registry: AtomRegistry.AtomRegistry;
  readonly environment: Environment;
  /** Runs before a patch folds; a test passes a recorder instead. */
  readonly captureAnchor?: (() => void) | undefined;
};

/** A patch moved blocks above the reader: the anchor is captured before it folds. */
const captureBeforeFold = (deps: IngestDeps, message: ServerMessage): void => {
  Match.value(message).pipe(
    Match.tag("patch", () => (deps.captureAnchor ?? captureAnchorHere)()),
    Match.orElse(() => undefined),
  );
};

/**
 * The writings one frame adds beside the document: a session's resolved axes,
 * the job the sheet paints, and the written outcome the page announces. Each
 * branch is the tag that owns it; the fold stays the one reducer call.
 */
const foldExtras = (deps: IngestDeps, message: ServerMessage, after: PreviewState): void => {
  Match.value(message).pipe(
    Match.tag("session", (session) =>
      writeAppearance(deps.registry, sessionAppearanceOf(deps.environment, session)),
    ),
    // A progress carries the bar, not the request: the sheet's own press
    // recorded that, and the wire's document has no pending of its own.
    Match.tag("exportProgress", () => {
      writeExportJob(deps.registry, {
        pending: deps.registry.get(exportJobAtom).pending,
        cancelling: false,
        progress: after.export.progress,
        failure: null,
      });
    }),
    Match.tag("exportResult", (result) => {
      writeExportJob(deps.registry, {
        pending: null,
        cancelling: false,
        progress: null,
        failure: null,
      });
      // A written result is the one announcement the page makes.
      if (result.outcome === "written") {
        writeExportOutcome(deps.registry, { fileName: result.fileName });
      }
    }),
    Match.orElse(() => undefined),
  );
};

/** One cursor, as the page's own placement rule reads it. */
const cursorSettle = (cursor: CursorMessage, document: PreviewState): Settle["cursor"] => ({
  blockId: cursor.blockId,
  fraction: cursor.fraction,
  seq: cursor.seq,
  appliedSeq: document.lastSeq,
  mode: document.session?.scrollMode ?? "middle",
  smooth: document.session?.smoothScroll ?? true,
});

/** One frame's settle facts, as the reading surface's own inputs. */
const settleOf = (message: ServerMessage, document: PreviewState): Settle =>
  Match.value(message).pipe(
    Match.tag("patch", () => ({
      anchor: true,
      cursor: null,
      diagrams: diagramRegions(document),
    })),
    Match.tag("cursor", (cursor) => ({
      anchor: false,
      cursor: cursorSettle(cursor, document),
      diagrams: diagramRegions(document),
    })),
    Match.orElse(() => ({ anchor: false, cursor: null, diagrams: diagramRegions(document) })),
  );

/**
 * One message, one fold, one batch. A stale message folds to the same document
 * object, so the batch writes nothing and no reader is notified.
 *
 * `from` is the caller's own copy of the document when it has one — the frame
 * holds the client's transitions (an export request, a connection edge) that no
 * server message carries. Folding from it keeps the two copies one value.
 */
export const ingest = (deps: IngestDeps, message: ServerMessage): PreviewState => {
  captureBeforeFold(deps, message);
  // The window the harness reads: the fold and its batch, then the caller's paint.
  performance.mark("preview:fold");
  const before = deps.registry.get(documentAtom);
  const after = applyServerMessage(before, message);
  Atom.batch(() => {
    if (after !== before) writeDocument(deps.registry, after);
    foldExtras(deps, message, after);
    // The settle facts travel with the fold they belong to; running them is the
    // reading surface's work, never the edge's.
    writeFrame(deps.registry, settleOf(message, after));
  });
  performance.mark("preview:patch");
  return after;
};
