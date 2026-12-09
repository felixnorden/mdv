import { describe, expect, it } from "vitest";

import { encodeServerMessage, type ServerMessage } from "@mdv/core/protocol";

import { createClientHub, type Client } from "./client-hub.ts";
import { encodedClient } from "./client-hub.ts";

const ready: ServerMessage = {
  _tag: "ready",
  protocolVersion: 1,
  title: "Notes",
  fileName: "notes.md",
};

type SpyClient = Client & {
  readonly messages: ServerMessage[];
  readonly closes: number;
  readonly throwOnSend: () => void;
  /** Stands in for a route's own outbound queue: one per connection. */
  readonly queue: ServerMessage[];
};

const spyClient = (): SpyClient => {
  const messages: ServerMessage[] = [];
  const queue: ServerMessage[] = [];
  let closes = 0;
  let failing = false;
  const client: SpyClient = {
    messages,
    queue,
    get closes() {
      return closes;
    },
    throwOnSend: () => {
      failing = true;
    },
    send: (message) => {
      if (failing) throw new Error("closed");
      messages.push(message);
      queue.push(message);
    },
    close: () => {
      closes += 1;
    },
  };
  return client;
};

describe("createClientHub", () => {
  it("broadcast hands the same message object to every open client", () => {
    const hub = createClientHub();
    const clients = [spyClient(), spyClient(), spyClient()];
    for (const client of clients) hub.add(client);

    hub.broadcast(ready);

    for (const client of clients) {
      expect(client.messages).toEqual([ready]);
      expect(client.messages[0]).toBe(ready);
    }
  });

  it("send targets one client only", () => {
    const hub = createClientHub();
    const first = spyClient();
    const second = spyClient();
    hub.add(first);
    hub.add(second);

    hub.sendTo(first, ready);

    expect(first.messages).toEqual([ready]);
    expect(second.messages).toEqual([]);
  });

  it("drops a client whose send throws and keeps the rest", () => {
    const hub = createClientHub();
    const failing = spyClient();
    failing.throwOnSend();
    const healthy = spyClient();
    hub.add(failing);
    hub.add(healthy);

    hub.broadcast(ready);

    expect(healthy.messages).toEqual([ready]);
    expect(hub.size).toBe(1);
  });

  it("closeAll closes every client once", () => {
    const hub = createClientHub();
    const clients = [spyClient(), spyClient()];
    for (const client of clients) hub.add(client);

    hub.closeAll();

    for (const client of clients) expect(client.closes).toBe(1);
    expect(hub.size).toBe(0);
  });

  it("each route keeps its own queue and encodes its own copy", () => {
    const hub = createClientHub();
    const react = spyClient();
    const rpc = spyClient();
    hub.add(react);
    hub.add(rpc);

    hub.broadcast(ready);

    // The RPC sink holds the message; the /ws adapter encodes into its queue.
    const written: string[] = [];
    const ws = encodedClient({
      frame: (frame) => written.push(frame),
      close: () => {},
    });
    hub.add(ws);
    hub.sendTo(ws, ready);

    expect(react.queue).not.toBe(rpc.queue);
    expect(rpc.queue).toEqual([ready]);
    expect(react.queue).toEqual([ready]);
    expect(written).toEqual([encodeServerMessage(ready)]);
  });

  it("the /ws adapter's bytes equal encodeServerMessage of the same message", () => {
    const written: string[] = [];
    const ws = encodedClient({
      frame: (frame) => written.push(frame),
      close: () => {},
    });

    ws.send(ready);

    expect(written).toEqual([encodeServerMessage(ready)]);
  });
});
