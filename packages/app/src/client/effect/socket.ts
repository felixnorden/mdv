/**
 * The ported page's socket edge. It reuses the React arm's `connectClient`
 * unchanged — same handshake, same retry schedule, same close handling — and
 * sends one message to the mounted root per decoded frame.
 *
 * The `preview:patch` mark is the shared edge's own, written after `onMessage`
 * returns, which is after the fold ran and before the next paint. That window
 * is what the rule compares, so it must not be re-written here.
 */
import type { ServerMessage } from "@mdv/core/protocol";

import type { SessionAppearance } from "./model.ts";
import { connectClient, type ClientSocket, type ConnectOptions } from "../socket.ts";
import { FrameMessage, type FrameRoot } from "./mount.ts";

/**
 * One socket for one mounted root; the caller keeps it for the page's life. The
 * connect seams pass through so a test can drive the edge without a server.
 */
export const connectPort = (
  root: FrameRoot,
  options: Omit<ConnectOptions, "onClose" | "onMessage" | "onOpen"> = {},
  afterMessage?: (frame: ServerMessage) => void,
  /**
   * The appearance a frame resolves, if any. Read before the fold so the model
   * takes it in the same render: a session that changed a theme must not paint
   * once with the old one.
   */
  resolveAppearance?: (frame: ServerMessage) => SessionAppearance | null,
  /**
   * Runs before the frame folds: a patch is measured here, so the correction
   * after the paint compares the reader's block against where it now sits.
   */
  beforeMessage?: (frame: ServerMessage) => void,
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
      beforeMessage?.(message);
      const appearance = resolveAppearance?.(message) ?? null;
      root.send(
        FrameMessage.Received({
          message,
          ...(appearance === null ? {} : { appearance }),
        }),
      );
      // The frame is not the whole page: the head's sheets follow the session,
      // and the reading surface's own measurement follows the blocks.
      afterMessage?.(message);
      // The fold has run when `send` returns; this mark opens the paint window
      // the shared edge closes with `preview:patch`, so a browser can order the
      // fold against the paint instead of only against "some later frame".
      performance.mark("preview:fold");
    },
  });
