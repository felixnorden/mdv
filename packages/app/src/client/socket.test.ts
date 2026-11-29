import { encodeServerMessage, PROTOCOL_VERSION, type ServerMessage } from "@mdv/core/protocol";
import { describe, expect, it } from "vitest";

import { connectClient, retryDelay, type ConnectOptions } from "./socket.ts";

const readyMessage: ServerMessage = {
  _tag: "ready",
  protocolVersion: PROTOCOL_VERSION,
  title: null,
  fileName: "a.md",
};

type Listener = (event: { readonly data?: string }) => void;

/** One fake socket per factory call; the test opens, closes, and messages it. */
const fakeSocket = () => {
  const listeners = new Map<string, Listener[]>();
  const sent: string[] = [];
  const socket = {
    readyState: 0,
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    send: (data: string) => {
      sent.push(data);
    },
    close: () => {
      socket.readyState = 3;
      emit("close", {});
    },
  };

  const emit = (type: string, event: { readonly data?: string }): void => {
    for (const listener of listeners.get(type) ?? []) listener(event);
  };

  return {
    socket,
    sent,
    open: () => {
      socket.readyState = 1;
      emit("open", {});
    },
    close: () => {
      socket.readyState = 3;
      emit("close", {});
    },
    message: (message: ServerMessage) => {
      emit("message", { data: encodeServerMessage(message) });
    },
  };
};

type FakeSocket = ReturnType<typeof fakeSocket>;

const sockets = () => {
  const created: FakeSocket[] = [];
  return {
    created,
    factory: () => {
      const fake = fakeSocket();
      created.push(fake);
      return fake.socket as unknown as WebSocket;
    },
  };
};

const fakeTimers = () => {
  const pending = new Map<number, { readonly callback: () => void; readonly ms: number }>();
  const scheduled: number[] = [];
  let next = 1;
  return {
    pending,
    scheduled,
    timers: {
      setTimeout: (callback: () => void, ms: number) => {
        const handle = next;
        next += 1;
        pending.set(handle, { callback, ms });
        scheduled.push(ms);
        return handle;
      },
      clearTimeout: (handle: unknown) => {
        pending.delete(handle as number);
      },
    },
    fire: () => {
      const entry = [...pending.entries()][0];
      if (entry === undefined) throw new Error("no pending timer");
      pending.delete(entry[0]);
      entry[1].callback();
    },
  };
};

const connect = (
  factory: ConnectOptions["factory"],
  timers: ReturnType<typeof fakeTimers>,
  extra: Partial<ConnectOptions> = {},
) =>
  connectClient({
    onMessage: () => {},
    factory,
    timers: timers.timers,
    random: () => 0.5,
    url: "ws://127.0.0.1:1/ws",
    ...extra,
  });

describe("retryDelay", () => {
  it("returns the jittered first delay and the cap", () => {
    expect(retryDelay(0, 0)).toBe(225);
    expect(retryDelay(0, 0.999_999)).toBe(275);
    expect(retryDelay(9, 0.5)).toBe(5000);
  });
});

describe("connectClient reconnect", () => {
  it("schedules the first retry at 250 ms and reports the close", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    let closes = 0;

    connect(factory, timers, { onClose: () => (closes += 1) });
    created[0].close();

    expect(timers.scheduled).toEqual([250]);
    expect(closes).toBe(1);
  });

  it("doubles each failed retry and stops at 5 s", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    connect(factory, timers);

    for (let index = 0; index < 7; index += 1) {
      created[index].close();
      if (index < 6) timers.fire();
    }

    expect(timers.scheduled).toEqual([250, 500, 1000, 2000, 4000, 5000, 5000]);
  });

  it("resets the counter after a decoded message and re-handshakes", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    connect(factory, timers);

    created[0].close();
    timers.fire();
    created[1].open();
    created[1].message(readyMessage);
    created[1].close();

    expect(created[1].sent.map((frame) => JSON.parse(frame) as { readonly _tag: string })).toEqual([
      { _tag: "hello", protocolVersion: PROTOCOL_VERSION },
      { _tag: "ack" },
      { _tag: "requestSnapshot" },
    ]);
    expect(timers.scheduled).toEqual([250, 250]);
  });

  it("keeps backing off when a connection opens and closes without a message", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    connect(factory, timers);

    for (let index = 0; index < 4; index += 1) {
      created[index].open();
      created[index].close();
      if (index < 3) timers.fire();
    }

    expect(timers.scheduled).toEqual([250, 500, 1000, 2000]);
  });

  it("schedules nothing for a page-initiated close and cancels the pending retry", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    let closes = 0;
    const client = connect(factory, timers, { onClose: () => (closes += 1) });

    created[0].open();
    created[0].close();
    const cleared: unknown[] = [];
    const originalClear = timers.timers.clearTimeout;
    timers.timers.clearTimeout = (handle: unknown) => {
      cleared.push(handle);
      originalClear(handle);
    };

    client.close();

    expect(cleared).toHaveLength(1);
    expect(timers.scheduled).toEqual([250]);
    expect(created).toHaveLength(1);
    expect(closes).toBe(1);
  });

  it("re-handshakes on a restore entry without creating a socket", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    const client = connect(factory, timers);
    created[0].open();

    client.rehandshake();

    expect(created).toHaveLength(1);
    expect(created[0].sent).toHaveLength(6);
  });

  it("cancels a pending retry and connects now on a restore entry", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    const client = connect(factory, timers);
    created[0].close();
    const cleared: unknown[] = [];
    const originalClear = timers.timers.clearTimeout;
    timers.timers.clearTimeout = (handle: unknown) => {
      cleared.push(handle);
      originalClear(handle);
    };

    client.rehandshake();
    created[1].open();

    expect(cleared).toHaveLength(1);
    expect(created).toHaveLength(2);
    expect(created[1].sent).toHaveLength(3);
    expect(timers.scheduled).toEqual([250]);
  });

  it("fires the connection-opened callback once per connection", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    let opens = 0;
    connect(factory, timers, { onOpen: () => (opens += 1) });

    created[0].open();
    created[0].close();
    timers.fire();
    created[1].open();

    expect(opens).toBe(2);
  });

  it("does not treat silence as a close", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    connect(factory, timers);

    created[0].open();

    expect(timers.scheduled).toEqual([]);
    expect(timers.pending.size).toBe(0);
  });
});

describe("export senders", () => {
  it("sends an export request as one frame", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    const client = connect(factory, timers);

    created[0].open();
    client.send({ _tag: "export", format: "pdf" });

    expect(created[0].sent.at(-1)).toBe(`{"_tag":"export","format":"pdf"}`);
  });

  it("drops an export request when the socket is not open", () => {
    const timers = fakeTimers();
    const { created, factory } = sockets();
    const client = connect(factory, timers);

    client.send({ _tag: "export", format: "pdf" });

    expect(created[0].sent).toEqual([]);
  });
});
