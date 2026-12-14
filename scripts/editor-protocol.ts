#!/usr/bin/env bun
// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
/**
 * Prove the editor protocol document is complete: a second adapter, written
 * from the document alone, starts a real server, opens the page address with the
 * page's own RPC client, and sends one cursor update. A page observer sees the
 * session and the resolved cursor.
 *
 * The directives: this file is the entry point that builds the page client and
 * provides it once, and `effect/rpc`, `effect/socket` and the `RpcClient` layers
 * are the v4 unstable modules the page itself builds.
 */
import { Effect, Layer, Stream } from "effect";
import { RpcClient, RpcSerialization } from "effect/rpc";
import { Socket } from "effect/socket";

import { PageRpc } from "@mdv/core/page-rpc";
import type { ServerMessage } from "@mdv/core/protocol";

import {
  startFrames,
  cursorFrame,
  rejectedFrame,
} from "../packages/editor/tests/protocol-adapter/adapter.ts";

const root = new URL("..", import.meta.url).pathname;
const TIMEOUT_MS = 20_000;

const failure = (message: string): never => {
  console.error(`FAIL editor:protocol: ${message}`);
  process.exit(1);
};

const withTimeout = async <T>(work: Promise<T>, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out`)), TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
};

class Lines {
  private buffer = "";
  private readonly decoder = new TextDecoder();
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;
  private readonly pending: string[] = [];
  private readonly waiting: ((line: string) => void)[] = [];

  constructor(stream: ReadableStream<Uint8Array>) {
    this.reader = stream.getReader();
  }

  private push(text: string): void {
    this.buffer += text;
    const parts = this.buffer.split("\n");
    this.buffer = parts.pop() ?? "";
    for (const line of parts) {
      const waiter = this.waiting.shift();
      if (waiter === undefined) this.pending.push(line);
      else waiter(line);
    }
  }

  async start(): Promise<void> {
    for (;;) {
      const { done, value } = await this.reader.read();
      if (done) return;
      this.push(this.decoder.decode(value, { stream: true }));
    }
  }

  next(): Promise<string> {
    const line = this.pending.shift();
    if (line !== undefined) return Promise.resolve(line);
    return new Promise((resolve) => this.waiting.push(resolve));
  }
}

const startServer = () => {
  const proc = Bun.spawn(
    [
      "bun",
      `${root}packages/app/src/main.ts`,
      "editor",
      "--log-file",
      "/tmp/mdv-protocol-adapter.log",
    ],
    { cwd: root, stdin: "pipe", stdout: "pipe", stderr: "pipe" },
  );
  const lines = new Lines(proc.stdout);
  void lines.start();
  return { proc, lines };
};

const send = async (
  proc: ReturnType<typeof startServer>["proc"],
  frames: readonly Uint8Array[],
): Promise<void> => {
  for (const frame of frames) void proc.stdin.write(frame);
  await Promise.resolve(proc.stdin.flush());
};

const stop = (proc: ReturnType<typeof startServer>["proc"]) => {
  try {
    void proc.stdin.end();
  } catch {
    // Already gone.
  }
  setTimeout(() => proc.kill(), 500);
};

const decode = (line: string): Record<string, unknown> => {
  try {
    return JSON.parse(line) as Record<string, unknown>;
  } catch {
    return failure(`the server wrote a line that is not JSON: ${line.slice(0, 120)}`);
  }
};

const runAdapter = async () => {
  const { proc, lines } = startServer();
  await send(proc, startFrames());
  const ready = decode(await withTimeout(lines.next(), "ready"));
  if (ready._tag !== "ready" || typeof ready.url !== "string") {
    return failure(`expected ready with a URL, received ${JSON.stringify(ready)}`);
  }
  const url = ready.url;
  console.log(`opened ${url}`);

  const seen: ServerMessage[] = [];
  // The page's own wire: one typed RPC group at `/rpc`, the client the page
  // builds, and the cursor frame sent when the session member arrives.
  const socketUrl = `${url.replace(/^http/, "ws").replace(/\/$/, "")}/rpc`;
  const PageClient = RpcClient.layerProtocolSocket().pipe(
    Layer.provide(Socket.layerWebSocket(socketUrl)),
    Layer.provide(RpcSerialization.layerJson),
    Layer.provide(Socket.layerWebSocketConstructorGlobal),
    Layer.provide(
      Layer.succeed(RpcClient.ConnectionHooks, {
        onConnect: Effect.void,
        onDisconnect: Effect.void,
      }),
    ),
  );
  const read = Effect.gen(function* () {
    const client = yield* RpcClient.make(PageRpc);
    yield* client.document({ protocolVersion: 1 }).pipe(
      Stream.tap((message) =>
        Effect.sync(() => {
          seen.push(message);
          if (message._tag === "session") void send(proc, [cursorFrame()]);
        }),
      ),
      Stream.takeUntil((message) => message._tag === "cursor"),
      Stream.runDrain,
    );
  });
  await withTimeout(
    Effect.runPromise(read.pipe(Effect.provide(PageClient), Effect.scoped)),
    "the page cursor",
  );
  stop(proc);

  const session = seen.find((entry) => entry._tag === "session");
  const cursor = seen.find((entry) => entry._tag === "cursor");
  if (session === undefined) return failure("the page never received a session member");
  if (cursor === undefined) return failure("the page never received a cursor member");
  for (const field of ["blockId", "line", "fraction", "seq"]) {
    if (cursor[field] === undefined) return failure(`the cursor member has no ${field}`);
  }
  console.log(
    `session ${String(session.fileName)}; cursor block=${String(cursor.blockId)} line=${String(cursor.line)} fraction=${String(cursor.fraction)} seq=${String(cursor.seq)}`,
  );
  return null;
};

const runRejected = async () => {
  const { proc, lines } = startServer();
  await send(proc, [rejectedFrame()]);
  const error = decode(await withTimeout(lines.next(), "the config error"));
  stop(proc);
  if (error._tag !== "error" || error.stage !== "config") {
    return failure(`expected one config-stage error, received ${JSON.stringify(error)}`);
  }
  const message = String(error.message);
  for (const field of ["preview.width", "string", "received", "setup:preview.width"]) {
    if (!message.includes(field)) return failure(`the config error omits ${field}: ${message}`);
  }
  console.log(`config error: ${message}`);
  return null;
};

await runAdapter();
await runRejected();
console.log("OK editor:protocol");
