import {
  decodeServerMessage,
  encodeClientMessage,
  PROTOCOL_VERSION,
  type ClientMessage,
  type ServerMessage,
} from "@mdv/core/protocol";
import { Result } from "effect";

export type ClientSocket = {
  readonly send: (message: ClientMessage) => void;
  readonly close: () => void;
  /** SS-8: handshake on a live socket, else cancel the retry and connect. */
  readonly rehandshake: () => void;
};

/**
 * The surface this client uses, so a test double is a socket without a cast:
 * the browser's `WebSocket` satisfies it, and nothing here reads the rest.
 */
export type SocketLike = {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  addEventListener(type: string, listener: (event: { readonly data?: unknown }) => void): void;
};

export type SocketFactory = (url: string) => SocketLike;

export type SocketTimers = {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
};

export type ConnectOptions = {
  readonly onMessage: (message: ServerMessage) => void;
  readonly onClose?: () => void;
  /** PT-6: one call per connection that opened, before any message can arrive. */
  readonly onOpen?: () => void;
  readonly url?: string;
  /** The test seam; production uses the platform WebSocket. */
  readonly factory?: SocketFactory;
  /** The test seam for the retry schedule; production uses the page's timers. */
  readonly timers?: SocketTimers;
  /** The test seam for jitter; production uses `Math.random`. */
  readonly random?: () => number;
};

export const RETRY_INITIAL_MS = 250;
export const RETRY_CAP_MS = 5_000;
/** ±10 % of the computed delay. */
export const RETRY_JITTER = 0.2;

/** Attempt 0 is the first retry. Pure: the schedule is a function, not state. */
export const retryDelay = (attempt: number, random: number): number => {
  const base = Math.min(RETRY_INITIAL_MS * 2 ** attempt, RETRY_CAP_MS);
  return Math.round(base * (1 - RETRY_JITTER / 2 + random * RETRY_JITTER));
};

const defaultUrl = (): string => {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${location.host}/ws`;
};

const browserTimers: SocketTimers = {
  setTimeout: (callback, ms) => window.setTimeout(callback, ms),
  clearTimeout: (handle) => {
    if (typeof handle === "number") window.clearTimeout(handle);
  },
};

/**
 * The page's socket edge. It sends `hello` on open, then `ack` (readiness only)
 * and `requestSnapshot` (the sole snapshot trigger) once mounted. A reload runs
 * the same sequence, and so does every retry and every reported page restore.
 *
 * PT-6: a close the page did not ask for schedules a retry with 250 ms doubling
 * to a 5 s cap. The attempt counter returns to zero only when a connection
 * delivers a decoded message, so a socket that accepts and closes at once still
 * backs off. Liveness is close-only: silence is not detected.
 */
export const connectClient = (options: ConnectOptions): ClientSocket => {
  const timers = options.timers ?? browserTimers;
  const random = options.random ?? Math.random;
  let current: SocketLike | null = null;
  let pending: unknown = null;
  let closing = false;
  let attempt = 0;

  const send = (message: ClientMessage): void => {
    if (current?.readyState === WebSocket.OPEN) current.send(encodeClientMessage(message));
  };

  const handshake = (): void => {
    send({ _tag: "hello", protocolVersion: PROTOCOL_VERSION });
    send({ _tag: "ack" });
    send({ _tag: "requestSnapshot" });
  };

  const cancelRetry = (): void => {
    if (pending === null) return;
    timers.clearTimeout(pending);
    pending = null;
  };

  const open = (): void => {
    // One socket at a time: a restore cannot stack a second connection while one
    // is open or still connecting.
    if (current?.readyState === WebSocket.OPEN || current?.readyState === WebSocket.CONNECTING) {
      return;
    }
    const socket = (options.factory ?? ((url: string) => new WebSocket(url)))(
      options.url ?? defaultUrl(),
    );
    current = socket;

    socket.addEventListener("open", () => {
      handshake();
      // Before any message can arrive, so the reset always precedes the snapshot.
      options.onOpen?.();
    });

    socket.addEventListener("message", (event) => {
      const decoded = decodeServerMessage(String(event.data));
      if (!Result.isSuccess(decoded)) return;
      attempt = 0; // a connection that talks is a healthy one
      options.onMessage(decoded.success);
      // PF-4 reads the last mark to the next paint.
      performance.mark("preview:patch");
    });

    socket.addEventListener("close", () => {
      if (closing) return;
      options.onClose?.();
      const delay = retryDelay(attempt, random());
      attempt += 1;
      pending = timers.setTimeout(() => {
        pending = null;
        open();
      }, delay);
    });
  };

  const rehandshake = (): void => {
    if (current?.readyState === WebSocket.OPEN) {
      handshake();
      return;
    }
    cancelRetry(); // a restore supersedes a scheduled retry
    open(); // the open listener sends the same handshake
  };

  const close = (): void => {
    closing = true;
    cancelRetry();
    current?.close();
  };

  open();
  return { send, close, rehandshake };
};
