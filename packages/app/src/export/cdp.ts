// @effect-diagnostics globalJsonInEffect:off
// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import { Deferred, Effect, Exit, FileSystem, Path, Queue, Schema, Scope } from "effect";

export class CdpError extends Schema.TaggedError<CdpError, { readonly brand: unique symbol }>()(
  "CdpError",
  {
    message: Schema.String,
  },
) {}

export type CdpSession = {
  /** One method call; a rejected call fails with the engine's own message. */
  readonly send: (
    method: string,
    params?: Record<string, unknown>,
    sessionId?: string,
  ) => Effect.Effect<unknown, CdpError>;
  readonly close: Effect.Effect<void>;
};

export type ActivePort = {
  readonly port: number;
  readonly browserPath: string;
};

/** Line 1 is the port, line 2 the browser path; a half-written file is null. */
export const readActivePort = (
  profileDir: string,
): Effect.Effect<ActivePort | null, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const text = yield* fileSystem
      .readFileString(path.join(profileDir, "DevToolsActivePort"))
      .pipe(Effect.orElseSucceed(() => ""));
    const [portLine, browserPath] = text.split("\n");
    const port = Number.parseInt(portLine ?? "", 10);
    if (!Number.isInteger(port) || port <= 0 || (browserPath ?? "").trim() === "") return null;
    return { port, browserPath: browserPath.trim() };
  });

export const endpointOf = (active: ActivePort): string =>
  `ws://127.0.0.1:${active.port}${active.browserPath}`;

type Reply = {
  readonly id?: number;
  readonly result?: unknown;
  readonly error?: { readonly message?: string };
};

/**
 * One debugging socket with Bun's global WebSocket. Requests carry a numeric
 * id; a reply with that id settles the waiting deferred. The listener runs in
 * the same scope as the session, so closing the session closes the socket.
 */
export const connectCdp = (endpoint: string): Effect.Effect<CdpSession, CdpError> =>
  Effect.gen(function* () {
    const queue = yield* Queue.unbounded<Reply>();
    const pending = new Map<number, Deferred.Deferred<unknown, CdpError>>();
    let nextId = 0;

    const socket = yield* Effect.sync(() => new WebSocket(endpoint));
    yield* Effect.callback<void, CdpError>((resume) => {
      socket.addEventListener("open", () => resume(Effect.void));
      socket.addEventListener("error", () =>
        resume(
          Effect.fail(CdpError.make({ message: "the engine's debugging socket did not open" })),
        ),
      );
    });
    yield* Effect.sync(() => {
      socket.addEventListener("message", (event: MessageEvent) => {
        try {
          // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the reply is decoded by the poller.
          Queue.offerUnsafe(queue, JSON.parse(String(event.data)) as Reply);
        } catch {
          // A frame that is not JSON is not a reply; the poll will time out.
        }
      });
    });

    const scope = yield* Scope.make();
    yield* Effect.gen(function* () {
      while (true) {
        const reply = yield* Queue.take(queue);
        const id = reply.id;
        if (id === undefined) continue;
        const waiting = pending.get(id);
        if (waiting === undefined) continue;
        pending.delete(id);
        yield* Deferred.done(
          waiting,
          reply.error === undefined
            ? Exit.succeed(reply.result)
            : Exit.fail(CdpError.make({ message: reply.error.message ?? "CDP call failed" })),
        );
      }
    }).pipe(Effect.forkIn(scope));

    const send = (
      method: string,
      params: Record<string, unknown> = {},
      sessionId?: string,
    ): Effect.Effect<unknown, CdpError> =>
      Effect.gen(function* () {
        const id = nextId;
        nextId += 1;
        const deferred = yield* Deferred.make<unknown, CdpError>();
        pending.set(id, deferred);
        socket.send(
          JSON.stringify({
            id,
            method,
            params,
            ...(sessionId === undefined ? {} : { sessionId }),
          }),
        );
        return yield* Deferred.await(deferred);
      });

    return {
      send,
      close: Effect.gen(function* () {
        yield* Scope.close(scope, Exit.void);
        yield* Effect.sync(() => socket.close());
      }),
    };
  });
