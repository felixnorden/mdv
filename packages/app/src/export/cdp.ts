// @effect-diagnostics globalJsonInEffect:off
// @effect-diagnostics strictEffectProvide:off
// @effect-diagnostics unstableApiUsage:off
import {
  Deferred,
  Effect,
  Exit,
  FileSystem,
  Option,
  Path,
  Queue,
  Result,
  Schema,
  Scope,
  String as Str,
} from "effect";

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

/**
 * Line 1 is the port, line 2 the browser path; a half-written file is null.
 * A port is a whole number the URL can carry: the string schema reads the line
 * the way `Number` does — a numeric literal is a number — so the filter states
 * what the file has to hold, an integer between 1 and 65535.
 */
const PortFromString = Schema.FiniteFromString.check(
  Schema.isInt(),
  Schema.isBetween({ minimum: 1, maximum: 65535 }),
);
const portOf = Schema.decodeOption(PortFromString);

export const readActivePort = Effect.fnUntraced(function* (
  profileDir: string,
): Effect.fn.Return<ActivePort | null, never, FileSystem.FileSystem | Path.Path> {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fileSystem
    .readFileString(path.join(profileDir, "DevToolsActivePort"))
    .pipe(Effect.orElseSucceed(() => ""));
  const [portLine, browserPath = ""] = Str.split(text, "\n");
  const port = portOf(portLine);
  if (Option.isNone(port) || Str.trim(browserPath) === "") return null;
  return { port: port.value, browserPath: Str.trim(browserPath) };
});

export const endpointOf = (active: ActivePort): string =>
  `ws://127.0.0.1:${active.port}${active.browserPath}`;

type Reply = {
  readonly id?: number;
  readonly result?: unknown;
  readonly error?: { readonly message?: string };
};

/** The socket's frame, as it arrives: JSON text, decoded where it is read. */
const ReplyJson = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.optionalKey(Schema.Finite),
    result: Schema.optionalKey(Schema.Unknown),
    error: Schema.optionalKey(Schema.Struct({ message: Schema.optionalKey(Schema.String) })),
  }),
);

const decodeReply = Schema.decodeUnknownResult(ReplyJson);

/**
 * One debugging socket with Bun's global WebSocket. Requests carry a numeric
 * id; a reply with that id settles the waiting deferred. The listener runs in
 * the same scope as the session, so closing the session closes the socket.
 */
export const connectCdp = Effect.fnUntraced(function* (
  endpoint: string,
): Effect.fn.Return<CdpSession, CdpError> {
  const queue = yield* Queue.unbounded<Reply>();
  const pending = new Map<number, Deferred.Deferred<unknown, CdpError>>();
  let nextId = 0;

  const socket = yield* Effect.sync(() => new WebSocket(endpoint));
  yield* Effect.callback<void, CdpError>((resume) => {
    socket.addEventListener("open", () => resume(Effect.void));
    socket.addEventListener("error", () =>
      resume(Effect.fail(CdpError.make({ message: "the engine's debugging socket did not open" }))),
    );
  });
  yield* Effect.sync(() => {
    socket.addEventListener("message", (event: MessageEvent) => {
      const reply = decodeReply(String(event.data));
      // A frame that is not a reply is not a reply; the poll will time out.
      if (Result.isSuccess(reply)) Queue.offerUnsafe(queue, reply.success);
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

  const send = Effect.fnUntraced(function* (
    method: string,
    params: Record<string, unknown> = {},
    sessionId?: string,
  ): Effect.fn.Return<unknown, CdpError> {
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
