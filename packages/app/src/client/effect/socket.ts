/**
 * The ported page's socket edge. It reuses the React arm's `connectClient`
 * unchanged — same handshake, same retry schedule, same close handling — and
 * hands each decoded frame to the ingest edge, which folds it once and writes
 * the atom graph. Nothing is sent to a mounted root: the regions read the
 * graph.
 *
 * The marks are the ingest edge's, not this file's: `preview:patch` is written
 * after the fold returns and before a region paints, so the measurement cannot
 * be flattered by work this edge did before the reducer ran.
 */
import type { ServerMessage } from "@mdv/core/protocol";

import { connectClient, type ClientSocket, type ConnectOptions } from "../socket.ts";

/** The two connection edges, as the ingest edge's own writes. */
export type ConnectEdges = {
  readonly onOpen: () => void;
  readonly onClose: () => void;
};

/**
 * One socket for one page; the caller keeps it for the page's life. The connect
 * seams pass through so a test can drive the edge without a server, and the
 * read function is injected so this file names no fold of its own.
 */
export const connectPort = (
  read: (message: ServerMessage) => void,
  options: Omit<ConnectOptions, "onClose" | "onMessage" | "onOpen"> = {},
  edges: ConnectEdges = { onOpen: () => undefined, onClose: () => undefined },
): ClientSocket =>
  connectClient({
    ...options,
    // A connection is a fact, not a server frame: both edges write the graph
    // before any frame of that connection is folded.
    onOpen: () => edges.onOpen(),
    onClose: () => edges.onClose(),
    onMessage: (message: ServerMessage) => read(message),
  });
