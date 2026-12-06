/**
 * The ported socket edge's order: one message to the root per decoded frame,
 * and the patch mark written after that call returned. The mark's window is
 * then the fold and the paint, never the decode, so the measurement cannot be
 * flattered by work this edge did before the reducer ran.
 */
import { encodeServerMessage, type ServerMessage } from "@mdv/core/protocol";
import { describe, expect, it } from "vitest";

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

const marksAt = (): number => performance.getEntriesByName("preview:patch").length;

describe("the ported socket edge", () => {
  it("sends one message per decoded frame, and marks after the fold returned", () => {
    const socket = fakeSocket();
    const sent: unknown[] = [];
    const marksAtSend: number[] = [];
    const root = {
      send: (outgoing: unknown): void => {
        sent.push(outgoing);
        // The mark must not exist yet: the fold runs inside this call.
        marksAtSend.push(marksAt());
      },
    } as unknown as FrameRoot;

    const before = marksAt();
    connectPort(root, {
      url: "ws://test/ws",
      factory: () => socket as unknown as WebSocket,
    });

    socket.fire("open");
    expect(sent).toHaveLength(1); // the connection is its own message

    socket.fire("message", { data: encodeServerMessage(message) });
    expect(sent).toHaveLength(2);
    expect(marksAtSend).toEqual([before, before]);
    expect(marksAt()).toBe(before + 1);
  });
});
