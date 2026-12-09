// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics asyncFunction:off
// @effect-diagnostics runEffectInsideEffect:off
import {
  ErrorMessageSchema,
  decodeClientMessage,
  PROTOCOL_VERSION,
  type CursorMessage,
  type ServerMessage,
  type SessionMessage,
} from "@mdv/core/protocol";
import { Effect, Exit, Fiber, Layer, Option, Path, Queue, Result, Scope, Stream } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpPlatform from "effect/http/HttpPlatform";
import * as Socket from "effect/socket/Socket";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { stylesheetAddress } from "@mdv/core/config";
import { PageRpc } from "@mdv/core/page-rpc";

import { appearanceSeedOf, seedHtml, type AppearanceSeed } from "./appearance-seed.ts";
import { localAssetResponse, resolveAsset } from "./assets.ts";
import { createClientHub, encodedClient, type Client, type ClientHub } from "./client-hub.ts";
import { pageRpcHandlers } from "./page-rpc-route.ts";
import type { PageExportHandlers } from "./editor-session.ts";

/** One configured stylesheet: the resolved file the slot may serve. */
export type StylesheetFile = {
  readonly path: string;
};

export type StylesheetMap = Readonly<Record<"markdown" | "code", StylesheetFile | null>>;

const STYLESHEET_PATH = /^\/stylesheet\/(markdown|code)\/([0-9a-f]{16})$/u;

export type ClientFrameDeps = {
  readonly hub: ClientHub;
  readonly client: Client;
  readonly title: string | null;
  readonly fileName: string;
  readonly currentSnapshot: Effect.Effect<ServerMessage | null>;
  readonly currentSession: Effect.Effect<
    SessionMessage | null,
    never,
    FileSystem.FileSystem | Path.Path
  >;
  /** The last resolved cursor, replayed after a snapshot so a reload restores it. */
  readonly currentCursor: Effect.Effect<CursorMessage | null>;
  /** SS-7: the sink that decides what a route means. Absent in preview mode. */
  readonly link?: (href: string) => Effect.Effect<void, never, FileSystem.FileSystem | Path.Path>;
  /** The page's face of the export slot. Absent in preview mode and before a bind. */
  readonly pageExport?: Effect.Effect<PageExportHandlers | null>;
};

/** The page wire's one error shape; the editor's `errorFrame` is not reused. */
const pageError = (message: string, failureStage?: string): ServerMessage =>
  ErrorMessageSchema.make({
    stage: "export",
    message,
    ...(failureStage === undefined ? {} : { failureStage }),
  });

const notAttached =
  "Markdown Viewer: this page is not attached to a document, so there is nothing to export.";

const exportFailed = "Markdown Viewer: the export failed.";

/**
 * The frame dispatch is a pure function over an abstract `Client` so the Node
 * test pool can exercise it without a socket.
 */
export const handleClientFrame = (
  deps: ClientFrameDeps,
  frame: string,
): Effect.Effect<void, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const decoded = decodeClientMessage(frame);

    if (Result.isFailure(decoded)) {
      deps.client.send(ErrorMessageSchema.make({ stage: "protocol", message: "invalid frame" }));
      return;
    }

    const message = decoded.success;

    if (message._tag === "hello") {
      // A new page on this connection has no snapshot or cursor yet.
      deps.client.lastSnapshotSeq = undefined;
      if (message.protocolVersion !== PROTOCOL_VERSION) {
        deps.client.send(
          ErrorMessageSchema.make({
            stage: "protocol",
            message: `protocol version mismatch: client ${message.protocolVersion}, server ${PROTOCOL_VERSION}`,
          }),
        );
        deps.client.close();
        return;
      }

      deps.client.send({
        _tag: "ready",
        protocolVersion: PROTOCOL_VERSION,
        title: deps.title,
        fileName: deps.fileName,
      });
      const session = yield* deps.currentSession;
      if (session !== null) deps.client.send(session);
      return;
    }

    if (message._tag === "ack") return;

    // A route is an intent, not a document change: it never triggers a snapshot.
    if (message._tag === "link") {
      const link = deps.link;
      if (link !== undefined) yield* link(message.href);
      return;
    }

    // The export conversation is per connection and never touches a document.
    if (message._tag === "export" || message._tag === "exportCancel") {
      const handlers = deps.pageExport === undefined ? null : yield* deps.pageExport;
      if (handlers === null) {
        deps.client.send(pageError(notAttached));
        return;
      }

      // One flag per branch, closed over this connection's own `send`: a handler
      // that already answered gets no second frame, and one that died before
      // answering gets exactly one.
      let answered = false;
      const sendOnce = (out: ServerMessage): void => {
        answered = true;
        deps.client.send(out);
      };

      const exit =
        message._tag === "export"
          ? yield* Effect.exit(
              handlers.request({
                format: message.format,
                codeThemeLight: message.codeThemeLight,
                codeThemeDark: message.codeThemeDark,
                send: sendOnce,
              }),
            )
          : yield* Effect.exit(handlers.cancel(sendOnce));

      if (Exit.isFailure(exit) && !answered) sendOnce(pageError(exportFailed));
      return;
    }

    const snapshot = yield* deps.currentSnapshot;
    if (snapshot === null) return;
    deps.client.send(snapshot);

    // A page is stranded only before its first snapshot on this connection, or
    // when the last cursor is older than the snapshot's document. The replay
    // carries the snapshot's seq so the page's stale-seq guard keeps it.
    if (snapshot._tag !== "snapshot") return;
    const firstSnapshot = deps.client.lastSnapshotSeq === undefined;
    const cursor = yield* deps.currentCursor;
    if (cursor !== null && (firstSnapshot || cursor.seq < snapshot.seq)) {
      deps.client.send({ ...cursor, seq: snapshot.seq });
    }
    deps.client.lastSnapshotSeq = snapshot.seq;
  });

/** Containment: no `..` segment, no backslash escape, no path outside the root. */
export const resolveStaticPath = (
  root: string,
  urlPath: string,
): Effect.Effect<string | null, never, Path.Path> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const withoutQuery = urlPath.split("?")[0]?.split("#")[0] ?? "/";

    const attempted = yield* Effect.option(
      Effect.try({ try: () => decodeURIComponent(withoutQuery), catch: () => null }),
    );
    if (Option.isNone(attempted) || attempted.value === null) return null;
    const decoded = attempted.value;

    const segments = decoded.replaceAll("\\", "/").split("/");
    if (segments.some((segment) => segment === "..")) return null;

    const relative = segments.filter((segment) => segment !== "" && segment !== ".").join("/");
    const resolvedRoot = path.resolve(root);
    const resolved = path.resolve(resolvedRoot, relative === "" ? "index.html" : relative);

    if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
      return null;
    }
    return resolved;
  });

/** The raw request path, before the URL parser folds `..` or decodes `%2e`. */
const rawPathOf = (url: string): string => url.split("?")[0] ?? "/";

export type ServerOptions = {
  readonly clientDir: string;
  /** The initial source directory; `null` means the route answers 404. */
  readonly localRoot: string | null;
  /** The displayed member's directory; overrides `localRoot` on every request. */
  readonly currentLocalRoot?: Effect.Effect<string | null>;
  /** The one configured image root; `null` means the route exists but answers 404. */
  readonly imageRoot: string | null;
  readonly fileName: string;
  readonly title: string | null;
  readonly currentSnapshot: Effect.Effect<ServerMessage | null>;
  readonly currentSession: Effect.Effect<
    SessionMessage | null,
    never,
    FileSystem.FileSystem | Path.Path
  >;
  readonly currentCursor: Effect.Effect<CursorMessage | null>;
  /** Composed by the editor entrypoint; preview mode omits it. */
  readonly link?: (href: string) => Effect.Effect<void, never, FileSystem.FileSystem | Path.Path>;
  /** The page's face of the export slot; preview mode omits it. */
  readonly pageExport?: Effect.Effect<PageExportHandlers | null>;
  /** The resolved configured sheets; only a hash-matching address is served. */
  readonly stylesheets: Effect.Effect<StylesheetMap>;
  readonly updates: Stream.Stream<ServerMessage>;
};

export type ServerHandle = {
  readonly url: string;
  readonly broadcast: (message: ServerMessage) => void;
  readonly close: Effect.Effect<void>;
};

const notFound = (): HttpServerResponse.HttpServerResponse =>
  HttpServerResponse.text("Not found", { status: 404 });

/** One route per allowed root: the prefix names the root, the resolver guards it. */
const serveFromRoot = (
  root: string,
  rawPath: string,
  prefix: string,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  HttpPlatform.HttpPlatform | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const resolved = yield* Effect.result(resolveAsset(root, rawPath, prefix));
    if (Result.isFailure(resolved)) {
      return HttpServerResponse.text(resolved.failure.message, {
        status: resolved.failure.status,
      });
    }
    return yield* localAssetResponse(resolved.success).pipe(Effect.orElseSucceed(() => notFound()));
  });

/**
 * The page carries the configured appearance in its own head, because a value
 * the page cannot read yet is a value it cannot paint: without the seed the
 * first frame shows the shipped pair and the first `session` frame repaints.
 */
const serveStatic = (
  clientDir: string,
  pathname: string,
  seed: Effect.Effect<AppearanceSeed | null, never, FileSystem.FileSystem | Path.Path>,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  HttpPlatform.HttpPlatform | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const filePath = yield* resolveStaticPath(clientDir, pathname);
    if (filePath === null) return HttpServerResponse.text("Forbidden", { status: 403 });

    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const exists = yield* fs.exists(filePath).pipe(Effect.orElseSucceed(() => false));
    if (!exists) return notFound();

    if (path.basename(filePath) !== "index.html") {
      return yield* HttpServerResponse.file(filePath).pipe(Effect.orElseSucceed(() => notFound()));
    }

    const html = yield* fs.readFileString(filePath).pipe(Effect.orElseSucceed(() => null));
    if (html === null) return notFound();
    const appearance = yield* seed;
    return HttpServerResponse.text(seedHtml(html, appearance), {
      contentType: "text/html; charset=utf-8",
      headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" },
    });
  });

const serveStylesheet = (
  stylesheets: Effect.Effect<StylesheetMap>,
  slot: "markdown" | "code",
  hash: string,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  FileSystem.FileSystem | Digest.Digest
> =>
  Effect.gen(function* () {
    const file = (yield* stylesheets)[slot];
    if (file === null) return notFound();

    const fs = yield* FileSystem.FileSystem;
    const bytes = yield* fs.readFile(file.path).pipe(Effect.orElseSucceed(() => null));
    if (bytes === null) return notFound();
    const address = yield* stylesheetAddress(slot, bytes);
    if (address.slice(`/stylesheet/${slot}/`.length) !== hash) {
      return notFound();
    }

    return HttpServerResponse.text(new TextDecoder().decode(bytes), {
      contentType: "text/css; charset=utf-8",
      headers: { "cache-control": "no-store" },
    });
  });

/**
 * One upgraded connection: writes are queued so the frame dispatch stays
 * synchronous, and the writer fiber drains the queue in order.
 */
const serveWebSocket = (
  request: HttpServerRequest.HttpServerRequest,
  hub: ClientHub,
  frameDeps: Omit<ClientFrameDeps, "client">,
): Effect.Effect<
  HttpServerResponse.HttpServerResponse,
  never,
  Scope.Scope | FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const upgraded = yield* Effect.result(request.upgrade);
    if (Result.isFailure(upgraded)) {
      return HttpServerResponse.text("upgrade failed", { status: 400 });
    }

    const socket = upgraded.success;
    const outgoing = yield* Queue.unbounded<string | Socket.CloseEvent>();
    const client = encodedClient({
      frame: (frame) => {
        Queue.offerUnsafe(outgoing, frame);
      },
      close: () => {
        Queue.offerUnsafe(outgoing, new Socket.CloseEvent(1000, ""));
      },
    });

    hub.add(client);
    const writerResult = yield* Effect.result(socket.writer);
    if (Result.isFailure(writerResult)) {
      return HttpServerResponse.text("upgrade failed", { status: 400 });
    }
    const writer = writerResult.success;
    yield* Effect.forkScoped(
      Stream.fromQueue(outgoing).pipe(
        Stream.runForEach((frame) => writer.write(frame).pipe(Effect.ignore)),
        Effect.ignore,
      ),
    );

    const readerResult = yield* Effect.result(socket.reader);
    if (Result.isFailure(readerResult)) {
      return HttpServerResponse.text("upgrade failed", { status: 400 });
    }
    yield* readerResult.success.pull.pipe(
      Effect.flatMap((frames) =>
        Effect.forEach(
          frames,
          (frame) => handleClientFrame({ ...frameDeps, client }, String(frame)),
          { concurrency: 1, discard: true },
        ),
      ),
      Effect.forever,
      Effect.ignore,
      Effect.ensuring(
        Effect.gen(function* () {
          hub.remove(client);
          yield* Queue.shutdown(outgoing);
        }),
      ),
    );

    return HttpServerResponse.empty({ status: 101 });
  });

/**
 * One loopback origin: static page assets, the `/ws` upgrade, and the update
 * fan-out. The transport comes from the platform layer chosen at the
 * entrypoint, so the same app runs under Bun and under the Node test server.
 */
export const startServer = (
  options: ServerOptions,
): Effect.Effect<
  ServerHandle,
  never,
  | HttpServer.HttpServer
  | HttpPlatform.HttpPlatform
  | FileSystem.FileSystem
  | Path.Path
  | Digest.Digest
> =>
  Effect.gen(function* () {
    const hub = createClientHub();
    const frameDeps = {
      hub,
      fileName: options.fileName,
      title: options.title,
      currentSnapshot: options.currentSnapshot,
      currentSession: options.currentSession,
      currentCursor: options.currentCursor,
      ...(options.link === undefined ? {} : { link: options.link }),
      ...(options.pageExport === undefined ? {} : { pageExport: options.pageExport }),
    };

    // One long-lived scope for the RPC protocol servers: the protocol outlives
    // the response that performed the upgrade, so it cannot live in a per-
    // request scope.
    const serveScope = yield* Scope.make();
    const rpcHandlers = pageRpcHandlers({
      hub,
      title: options.title,
      fileName: options.fileName,
      currentSnapshot: options.currentSnapshot,
      currentSession: options.currentSession,
      currentCursor: options.currentCursor,
      ...(options.link === undefined ? {} : { link: options.link }),
      ...(options.pageExport === undefined ? {} : { pageExport: options.pageExport }),
    });

    // One layer for the route: the handlers, the JSON framing, and the scope
    // the protocol outlives its upgrade response in.
    const rpcLayer = Layer.mergeAll(
      PageRpc.toLayer(rpcHandlers),
      RpcSerialization.layerJson,
      Layer.succeed(Scope.Scope, serveScope),
    );

    const app = Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest;
      const rawPath = rawPathOf(request.url);

      if (rawPath === "/ws") return yield* serveWebSocket(request, hub, frameDeps);
      if (rawPath === "/rpc") {
        // The HTTP effect that upgrades one request; the protocol it built is
        // forked into `serveScope`, so it survives this response.
        const upgrade = yield* RpcServer.toHttpEffectWebsocket(PageRpc).pipe(
          // @effect-diagnostics-next-line strictEffectProvide:off
          Effect.provide(rpcLayer),
        );
        return yield* upgrade;
      }
      const stylesheet = STYLESHEET_PATH.exec(rawPath);
      if (stylesheet !== null) {
        const slot = stylesheet[1] === "code" ? "code" : "markdown";
        return yield* serveStylesheet(options.stylesheets, slot, stylesheet[2] ?? "");
      }
      if (rawPath.startsWith("/local/")) {
        const localRoot = yield* options.currentLocalRoot ?? Effect.succeed(options.localRoot);
        if (localRoot === null) return notFound();
        return yield* serveFromRoot(localRoot, rawPath, "/local/");
      }
      if (rawPath.startsWith("/image-root/")) {
        if (options.imageRoot === null) return notFound();
        return yield* serveFromRoot(options.imageRoot, rawPath, "/image-root/");
      }

      return yield* serveStatic(
        options.clientDir,
        rawPath,
        Effect.map(options.currentSession, appearanceSeedOf),
      );
    });

    yield* (yield* HttpServer.HttpServer)
      .serve(app)
      .pipe(Effect.provideService(Scope.Scope, serveScope));

    const updatesFiber = yield* Effect.forkChild(
      Stream.runForEach(options.updates, (message) => Effect.sync(() => hub.broadcast(message))),
    );

    return {
      url: yield* HttpServer.addressFormattedWith((address) => Effect.succeed(address)),
      broadcast: (message) => hub.broadcast(message),
      close: Effect.sync(() => hub.closeAll()).pipe(
        Effect.andThen(Scope.close(serveScope, Exit.void)),
        Effect.andThen(Fiber.interrupt(updatesFiber)),
      ),
    };
  });
