// @effect-diagnostics unstableApiUsage:off
/**
 * The ported page's route: one typed RPC group over the same hub the React
 * arm's `/ws` uses.
 *
 * The handlers are pure functions over the deps, as `handleClientFrame` is, so
 * the Node test pool exercises them without a socket. Each connection owns its
 * own queue; the hub carries messages and never bytes, so each route encodes
 * its own copy.
 */
import {
  PROTOCOL_VERSION,
  type CursorMessage,
  type ServerMessage,
  type SessionMessage,
} from "@mdv/core/protocol";
import { LinkRejected, PageRpc, PageVersionMismatch } from "@mdv/core/page-rpc";
import { Deferred, Effect, Exit, Match, Queue, Stream } from "effect";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";

import type { Client, ClientHub } from "./client-hub.ts";
import type { PageExportHandlers } from "./editor-session.ts";

export type PageRpcDeps = {
  readonly hub: ClientHub;
  readonly title: string | null;
  readonly fileName: string;
  /** The last document this page may serve; `null` before the first source. */
  readonly currentSnapshot: Effect.Effect<ServerMessage | null>;
  readonly currentSession: Effect.Effect<
    SessionMessage | null,
    never,
    FileSystem.FileSystem | Path.Path
  >;
  readonly currentCursor: Effect.Effect<CursorMessage | null>;
  /** The one content action's effect; absent in preview mode. */
  readonly link?: (
    href: string,
  ) => Effect.Effect<void, LinkRejected, FileSystem.FileSystem | Path.Path>;
  /** The page's face of the export slot; absent in preview mode. */
  readonly pageExport?: Effect.Effect<PageExportHandlers | null>;
};

const notAttached = "Markdown Viewer: the export is not attached to an editor.";
const exportFailed = "Markdown Viewer: the export failed.";

const pageError = (message: string): ServerMessage => ({
  _tag: "error",
  stage: "protocol",
  message,
});

/**
 * The wire's JSON boundary: a block's `hast` is opaque to the page and may hold
 * an `undefined` member, which the serializer refuses; one round trip per frame
 * makes every frame plain JSON, at the arm's own boundary.
 */
const jsonFrame = (message: ServerMessage): ServerMessage => JSON.parse(JSON.stringify(message));

/** One queued connection: the stream reads what the hub writes. */
const sinkOf = (hub: ClientHub, queue: Queue.Queue<ServerMessage>): Client => ({
  send: (message) => {
    Queue.offerUnsafe(queue, message);
  },
  close: () => {
    Queue.shutdownUnsafe(queue);
  },
});

/**
 * The stream's first frames are the ones a `hello` plus a snapshot request
 * answers today: ready, the configured session, then the document and its
 * cursor. The stale-cursor rule is the same one `handleClientFrame` applies: a
 * page is stranded only before its first snapshot, or behind it.
 */
const firstFrames = (
  deps: PageRpcDeps,
): Effect.Effect<ReadonlyArray<ServerMessage>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const session = yield* deps.currentSession;
    const snapshot = yield* deps.currentSnapshot;
    const frames: ServerMessage[] = [
      {
        _tag: "ready",
        protocolVersion: PROTOCOL_VERSION,
        title: deps.title,
        fileName: deps.fileName,
      },
    ];
    if (session !== null) frames.push(session);
    if (snapshot === null) return frames;
    frames.push(snapshot);
    // Only a snapshot replays a cursor; a patch on a fresh page has none.
    const stamped = Match.value(snapshot).pipe(
      Match.tag("snapshot", (current) => current),
      Match.orElse(() => null),
    );
    if (stamped === null) return frames;
    const cursor = yield* deps.currentCursor;
    if (cursor === null || cursor.seq >= stamped.seq) return frames;
    frames.push({ ...cursor, seq: stamped.seq });
    return frames;
  });

/** A frame after which no further frame of the same export can arrive. */
const isTerminal = (message: ServerMessage): boolean =>
  Match.value(message).pipe(
    Match.tag("exportResult", () => true),
    Match.tag("error", () => true),
    Match.orElse(() => false),
  );

/**
 * One export's frames, narrowed to the two the member declares: a progress and
 * its one result are the successes, and the page's error frame is the failure.
 */
const exportStream = (queue: Queue.Queue<ServerMessage>) =>
  Stream.fromQueue(queue).pipe(
    // The request returns before its job does: the stream ends at the frame the
    // export answers with, not when the request effect completes.
    Stream.takeUntil(isTerminal),
    Stream.mapEffect((message) =>
      Match.value(message).pipe(
        Match.tag("error", (error) => Effect.fail(error)),
        Match.tag("exportProgress", (progress) => Effect.succeed(progress)),
        Match.tag("exportResult", (result) => Effect.succeed(result)),
        Match.orElse(() => Effect.die(new Error("the export stream carries only its own frames"))),
      ),
    ),
  );

/** The export conversation, as the frames the page already speaks. */
const exportFrames = (
  handlers: PageExportHandlers,
  input: {
    readonly format: "pdf" | "html";
    readonly codeThemeLight: string | null;
    readonly codeThemeDark: string | null;
  },
  queue: Queue.Queue<ServerMessage>,
): Effect.Effect<void> =>
  Effect.gen(function* () {
    // The request starts the job and returns; its frames arrive later, on the
    // connection that asked. The exporter forks its job as a child of the
    // caller, so this fiber stays alive until the export's terminal frame, and
    // the stream ends at that same frame.
    const done = yield* Deferred.make<void>();
    const send = (message: ServerMessage): void => {
      Queue.offerUnsafe(queue, message);
      if (isTerminal(message)) Deferred.doneUnsafe(done, Exit.void);
    };
    yield* handlers
      .request({
        format: input.format,
        codeThemeLight: input.codeThemeLight,
        codeThemeDark: input.codeThemeDark,
        send,
      })
      .pipe(
        // The stream's cancellation is the page's Cancel: the job stops, and its
        // own result answers a requester that is already gone.
        Effect.onInterrupt(() => handlers.cancel(send).pipe(Effect.ignore, Effect.asVoid)),
        // A defect is the export's failure: the page prints its sentence.
        Effect.catchCause(() => Effect.sync(() => send(pageError(exportFailed)))),
      );
    yield* Deferred.await(done);
  });

/**
 * The group's handlers. `document` registers a sink and serves its queue;
 * `exportDocument` runs one export into its own queue; `followLink` calls the
 * one content effect.
 */
export const pageRpcHandlers = (deps: PageRpcDeps) =>
  PageRpc.of({
    document: (payload) =>
      Stream.unwrap(
        Effect.gen(function* () {
          if (payload.protocolVersion !== PROTOCOL_VERSION) {
            return yield* new PageVersionMismatch({
              clientVersion: payload.protocolVersion,
              serverVersion: PROTOCOL_VERSION,
            });
          }
          const queue = yield* Queue.unbounded<ServerMessage>();
          const client = sinkOf(deps.hub, queue);
          deps.hub.add(client);
          for (const frame of yield* firstFrames(deps)) Queue.offerUnsafe(queue, frame);
          return Stream.fromQueue(queue).pipe(
            Stream.map(jsonFrame),
            Stream.ensuring(Effect.sync(() => deps.hub.remove(client))),
          );
        }),
      ),

    exportDocument: (input) =>
      Stream.unwrap(
        Effect.gen(function* () {
          const queue = yield* Queue.unbounded<ServerMessage>();
          const handlers = deps.pageExport === undefined ? null : yield* deps.pageExport;
          if (handlers === null) {
            Queue.offerUnsafe(queue, pageError(notAttached));
            return exportStream(queue);
          }
          yield* Effect.forkScoped(exportFrames(handlers, input, queue));
          return exportStream(queue);
        }),
      ),

    followLink: ({ href }) =>
      Effect.gen(function* () {
        const link = deps.link;
        if (link === undefined) return;
        yield* link(href);
      }),
  });
