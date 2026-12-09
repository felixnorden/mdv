/**
 * The ported page's socket edge. It reuses the React arm's `connectClient`
 * unchanged — same handshake, same retry schedule, same close handling — and
 * hands each decoded frame to the reader, which folds it once at the ingest
 * edge and sends the frame what that fold produced.
 *
 * The marks are the ingest edge's, not this file's: `preview:patch` is written
 * after the fold returns and before the frame paints, so the measurement cannot
 * be flattered by work this edge did before the reducer ran.
 */
import type { ServerMessage } from "@mdv/core/protocol";

import type { PreviewState } from "../store.ts";
import { connectClient, type ClientSocket, type ConnectOptions } from "../socket.ts";
import { FrameMessage, type FrameRoot } from "./mount.ts";
import type { SessionAppearance } from "../session-appearance.ts";

/**
 * What the reader hands the frame for one decoded message: the message itself,
 * the document the ingest edge folded, and a session's resolved appearance.
 */
export type PortFrame = {
  readonly message: ServerMessage;
  readonly document: PreviewState;
  readonly appearance?: SessionAppearance | null;
};

/**
 * One socket for one mounted root; the caller keeps it for the page's life. The
 * connect seams pass through so a test can drive the edge without a server, and
 * the reader is injected so this file names no fold of its own.
 */
export const connectPort = (
  root: FrameRoot,
  read: (message: ServerMessage) => PortFrame,
  options: Omit<ConnectOptions, "onClose" | "onMessage" | "onOpen"> = {},
  afterMessage?: (frame: ServerMessage) => void,
): ClientSocket =>
  connectClient({
    ...options,
    // A connection is a fact, not a server frame: the reducer's own
    // `connectionOpened` scopes the stale-seq floor to this connection, and a
    // close is the other edge of the same fact — today's page closes the sheet
    // and counts the attempt from it.
    onOpen: () => root.send(FrameMessage.ConnectionOpened()),
    onClose: () => root.send(FrameMessage.ConnectionClosed()),
    onMessage: (message: ServerMessage) => {
      // The fold already ran when `read` returned; the frame paints the document
      // it produced, so no second fold runs in the component.
      const frame = read(message);
      root.send(
        FrameMessage.Received({
          message: frame.message,
          document: frame.document,
          ...(frame.appearance === undefined || frame.appearance === null
            ? {}
            : { appearance: frame.appearance }),
        }),
      );
      afterMessage?.(message);
    },
  });
