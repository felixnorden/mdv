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
import type { AtomRegistry } from "effect/reactivity";
import { Atom } from "effect/reactivity";
import type { ServerMessage } from "@mdv/core/protocol";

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

/**
 * One message, one fold, one batch. A stale message folds to the same document
 * object, so the batch writes nothing and no reader is notified.
 *
 * `from` is the caller's own copy of the document when it has one — the frame
 * holds the client's transitions (an export request, a connection edge) that no
 * server message carries. Folding from it keeps the two copies one value.
 */
export const ingest = (
  deps: IngestDeps,
  message: ServerMessage,
  from?: PreviewState,
): PreviewState => {
  if (message._tag === "patch") (deps.captureAnchor ?? captureAnchorHere)();
  const before = from ?? deps.registry.get(documentAtom);
  const after = applyServerMessage(before, message);
  Atom.batch(() => {
    if (after !== before) writeDocument(deps.registry, after);
    // A session names the four axes; the environment resolves them, and the
    // batch carries the document and the appearance as one transition.
    if (message._tag === "session") {
      writeAppearance(deps.registry, sessionAppearanceOf(deps.environment, message));
    }
    // The settle facts travel with the fold they belong to; running them is the
    // reading surface's work, never the edge's.
    writeFrame(deps.registry, settleOf(message, after));
    // The job the sheet paints mirrors the wire slice: a progress and a
    // result both arrive through the document the edge just wrote.
    if (message._tag === "exportProgress") {
      // A progress carries the bar, not the request: the sheet's own press
      // recorded that, and the wire's document has no pending of its own.
      const job = deps.registry.get(exportJobAtom);
      writeExportJob(deps.registry, {
        pending: job.pending,
        cancelling: false,
        progress: after.export.progress,
      });
    }
    if (message._tag === "exportResult") {
      writeExportJob(deps.registry, { pending: null, cancelling: false, progress: null });
    }
    // A written result is the one announcement the page makes.
    if (message._tag === "exportResult" && message.outcome === "written") {
      writeExportOutcome(deps.registry, { fileName: message.fileName });
    }
  });
  performance.mark("preview:fold");
  performance.mark("preview:patch");
  return after;
};

/** One frame's settle facts, as the reading surface's own inputs. */
const settleOf = (message: ServerMessage, document: PreviewState): Settle => ({
  anchor: message._tag === "patch",
  cursor:
    message._tag === "cursor"
      ? {
          blockId: message.blockId,
          fraction: message.fraction,
          seq: message.seq,
          appliedSeq: document.lastSeq,
          mode: document.session?.scrollMode ?? "middle",
          smooth: document.session?.smoothScroll ?? true,
        }
      : null,
  diagrams: diagramRegions(document),
});
