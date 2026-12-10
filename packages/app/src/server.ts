// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics asyncFunction:off
// @effect-diagnostics runEffectInsideEffect:off
import { type CursorMessage, type ServerMessage, type SessionMessage } from "@mdv/core/protocol";
import { Effect, Exit, Fiber, Layer, Option, Path, Result, Scope, Stream } from "effect";
import { Digest } from "effect/crypto";
import * as FileSystem from "effect/FileSystem";
import * as HttpServer from "effect/http/HttpServer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import * as HttpPlatform from "effect/http/HttpPlatform";
import { RpcSerialization, RpcServer } from "effect/rpc";

import { stylesheetAddress } from "@mdv/core/config";
import { PageRpc } from "@mdv/core/page-rpc";

import { appearanceSeedOf, seedHtml, type AppearanceSeed } from "./appearance-seed.ts";
import { localAssetResponse, resolveAsset } from "./assets.ts";
import { createClientHub } from "./client-hub.ts";
import { pageRpcHandlers } from "./page-rpc-route.ts";
import type { PageExportHandlers } from "./editor-session.ts";

/** One configured stylesheet: the resolved file the slot may serve. */
export type StylesheetFile = {
  readonly path: string;
};

export type StylesheetMap = Readonly<Record<"markdown" | "code", StylesheetFile | null>>;

const STYLESHEET_PATH = /^\/stylesheet\/(markdown|code)\/([0-9a-f]{16})$/u;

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
 * One loopback origin: static page assets, the `/rpc` upgrade, and the update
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
