// @effect-diagnostics unstableApiUsage:off
// effect/reactivity is @stability unstable API: the reader reads the atom graph.
/**
 * The interim reader: it folds one decoded message at the ingest edge, then
 * reads the atom graph's current values and hands them to the omnibus frame,
 * which still paints its own model. Slice 4 deletes it when the regions read the
 * atoms themselves.
 *
 * It folds from the frame's own document, because the frame holds the client's
 * transitions — an export request, a connection edge — that no server message
 * carries. Folding from the graph's copy would drop them on the next frame.
 */
import type { AtomRegistry } from "effect/reactivity";
import type { ServerMessage } from "@mdv/core/protocol";

import type { PreviewState } from "../store.ts";
import { appearanceAtom } from "./atoms.ts";
import type { Environment } from "./environment.ts";
import { ingest } from "./ingest.ts";
import type { PortFrame } from "./socket.ts";

export type ReaderDeps = {
  readonly registry: AtomRegistry.AtomRegistry;
  readonly environment: Environment;
  /** The frame's current document, the copy that holds its own transitions. */
  readonly current: () => PreviewState | undefined;
};

/** The frame's reader for the page's life: one message in, one frame value out. */
export const readFrame =
  (deps: ReaderDeps) =>
  (message: ServerMessage): PortFrame => {
    const document = ingest(deps, message, deps.current());
    // A session's axes were resolved into the graph by the same message; every
    // other frame carries none, so the frame keeps the appearance it has.
    const appearance = message._tag === "session" ? deps.registry.get(appearanceAtom) : null;
    return {
      message,
      document,
      ...(appearance === null ? {} : { appearance }),
    };
  };
