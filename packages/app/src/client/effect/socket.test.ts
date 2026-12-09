// @effect-diagnostics asyncFunction:off
/**
 * The ported socket edge's order: one message to the root per decoded frame, and
 * the reader — the ingest edge plus the atom read — runs before that send, so the
 * frame paints the document the fold produced. The marks belong to the edge and
 * `ingest.test.ts` asserts them there.
 */
import { encodeServerMessage, type ServerMessage } from "@mdv/core/protocol";
import { describe, expect, it } from "vitest";

import { emptyPreviewState, type PreviewState } from "../store.ts";
import type { FrameRoot } from "./mount.ts";
import { connectPort } from "./socket.ts";

type Listener = (event: { readonly data?: string }) => void;

/** The smallest socket double: it records listeners and fires them on demand. */
const fakeSocket = () => {
  const listeners = new Map<string, Listener[]>();
  const socket = {
    readyState: 1,
    send: (): void => {},
    close: (): void => {},
    addEventListener: (name: string, listener: Listener): void => {
      listeners.set(name, [...(listeners.get(name) ?? []), listener]);
    },
    fire: (name: string, event: { readonly data?: string } = {}): void => {
      for (const listener of listeners.get(name) ?? []) listener(event);
    },
  };
  return socket;
};

const message: ServerMessage = {
  _tag: "session",
  fileName: "doc.md",
  title: "Doc",
  showFileName: true,
  width: "640px",
  fontSize: "16px",
  markdownCss: null,
  codeCss: null,
  scrollMode: "middle",
  smoothScroll: true,
  themeMode: "light",
};

describe("the ported socket edge", () => {
  it("sends one message per decoded frame, carrying what the reader folded", () => {
    const socket = fakeSocket();
    const sent: unknown[] = [];
    const read: ServerMessage[] = [];
    const folded: PreviewState = { ...emptyPreviewState, order: [], blocks: new Map() };
    const root = {
      send: (outgoing: unknown): void => {
        sent.push(outgoing);
      },
    } as unknown as FrameRoot;

    connectPort(
      root,
      (frame) => {
        read.push(frame);
        return { message: frame, document: folded };
      },
      { url: "ws://test/ws", factory: () => socket as unknown as WebSocket },
    );

    socket.fire("open");
    expect(sent).toHaveLength(1); // the connection is its own message

    socket.fire("message", { data: encodeServerMessage(message) });

    // The reader ran for the frame, and the root paints the document it returned.
    expect(read).toEqual([message]);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ _tag: "Received", message, document: folded });
  });
});
