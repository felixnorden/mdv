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
import { Effect, Queue, Stream } from "effect";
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
    if (snapshot._tag !== "snapshot") return frames;
    const cursor = yield* deps.currentCursor;
    if (cursor === null || cursor.seq >= snapshot.seq) return frames;
    frames.push({ ...cursor, seq: snapshot.seq });
    return frames;
  });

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
    let answered = false;
    const send = (message: ServerMessage): void => {
      answered = true;
      Queue.offerUnsafe(queue, message);
    };
    const exit = yield* Effect.exit(
      handlers.request({
        format: input.format,
        codeThemeLight: input.codeThemeLight,
        codeThemeDark: input.codeThemeDark,
        send,
      }),
    );
    if (exit._tag === "Failure" && !answered) {
      Queue.offerUnsafe(queue, pageError(exportFailed));
    }
    Queue.shutdownUnsafe(queue);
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
            Queue.shutdownUnsafe(queue);
            return Stream.fromQueue(queue);
          }
          yield* Effect.forkScoped(exportFrames(handlers, input, queue));
          return Stream.fromQueue(queue).pipe(
            Stream.mapEffect((message) =>
              message._tag === "error" ? Effect.fail(message) : Effect.succeed(message),
            ),
          );
        }),
      ),

    followLink: ({ href }) =>
      Effect.gen(function* () {
        const link = deps.link;
        if (link === undefined) return;
        yield* link(href);
      }),
  });
