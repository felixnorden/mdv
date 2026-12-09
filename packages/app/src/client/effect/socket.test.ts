// @effect-diagnostics asyncFunction:off
/**
 * The ported socket edge's order: one decoded frame reaches the ingest edge,
 * and both connection edges run before any frame of that connection is folded.
 * The marks belong to the edge and `ingest.test.ts` asserts them there.
 */
import { encodeServerMessage, type ServerMessage } from "@mdv/core/protocol";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { connectPort } from "./socket.ts";

type Listener = (event: { readonly data?: string }) => void;

/** The browser timers the shared client schedules its retry with. */
beforeAll(() => {
  vi.stubGlobal("window", { setTimeout, clearTimeout });
});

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
  it("hands each decoded frame to the ingest edge, and both edges to the page", () => {
    const socket = fakeSocket();
    const read: ServerMessage[] = [];
    const edges: string[] = [];

    connectPort(
      (frame) => {
        read.push(frame);
      },
      { url: "ws://test/ws", factory: () => socket as unknown as WebSocket },
      {
        onOpen: () => edges.push("open"),
        onClose: () => edges.push("close"),
      },
    );

    socket.fire("open");
    expect(edges).toEqual(["open"]);

    socket.fire("message", { data: encodeServerMessage(message) });
    expect(read).toEqual([message]);

    socket.fire("close");
    expect(edges).toEqual(["open", "close"]);
  });
});
