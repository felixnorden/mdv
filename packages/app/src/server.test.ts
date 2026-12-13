// @effect-diagnostics strictEffectProvide:off unstableApiUsage:off
// A test is the entry point: it supplies the platform layer its reads need.
import { it } from "@effect/vitest";
import {
  PROTOCOL_VERSION,
  type CursorMessage,
  type ServerMessage,
  type SessionMessage,
} from "@mdv/core/protocol";
import { stylesheetAddress } from "@mdv/core/config";
import { NodeHttpServer } from "@effect/platform-node";
import {
  Array as Arr,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Path,
  Record as Rec,
  Result,
  Schema,
  Stream,
} from "effect";
import * as FileSystem from "effect/FileSystem";
import { describe, expect, vi } from "vitest";

import { APPEARANCE_SEED_TOKEN } from "./appearance-seed.ts";
import { fetchResponse } from "./test-http.ts";
import { PlatformTestLayer } from "./test-platform.ts";

import { createClientHub } from "./client-hub.ts";
import { BlockIdSchema } from "@mdv/core/model";
import { LinkRejected } from "@mdv/core/page-rpc";
import { pageRpcHandlers } from "./page-rpc-route.ts";
import { startServer } from "./server.ts";

const drain = (response: Response): Promise<void> => response.body?.cancel() ?? Promise.resolve();

const snapshotMessage: ServerMessage = {
  _tag: "snapshot",
  seq: 1,
  title: "Kitchen Sink",
  blocks: [],
};

/** A fresh directory a server may serve from, removed with its scope. */
const tempDirOf = Effect.fnUntraced(function* (prefix: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* Effect.acquireRelease(
    fileSystem.makeTempDirectory({ prefix }).pipe(Effect.orDie),
    (dir) => fileSystem.remove(dir, { recursive: true }).pipe(Effect.ignore),
  );
});

describe("startServer asset routes", () => {
  const ServerTestLayer = Layer.merge(NodeHttpServer.layerTest, PlatformTestLayer);

  const withServer = Effect.fnUntraced(function* <A, E>(
    imageRoot: string | null,
    use: (url: string) => Effect.Effect<A, E>,
    localRoot?: string | null,
    clientFiles: Readonly<Record<string, string>> = {},
  ) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const clientDir = yield* tempDirOf("preview-server-");
    yield* fileSystem
      .writeFileString(path.join(clientDir, "index.html"), "page")
      .pipe(Effect.orDie);
    for (const [name, contents] of Rec.toEntries(clientFiles)) {
      yield* fileSystem.writeFileString(path.join(clientDir, name), contents).pipe(Effect.orDie);
    }
    let boundLocalRoot = localRoot;
    if (boundLocalRoot === undefined) boundLocalRoot = yield* tempDirOf("preview-server-");
    if (boundLocalRoot !== null) {
      yield* fileSystem
        .writeFileString(path.join(boundLocalRoot, "pixel.png"), "png")
        .pipe(Effect.orDie);
    }
    const running = yield* startServer({
      clientDir,
      localRoot: boundLocalRoot,
      imageRoot,
      fileName: "a.md",
      title: null,
      currentSnapshot: Effect.succeed(null),
      currentSession: Effect.succeed(null),
      currentCursor: Effect.succeed(null),
      stylesheets: Effect.succeed({ markdown: null, code: null }),
      updates: Stream.empty,
    });
    return yield* use(running.url);
  });

  const withSeededPage = Effect.fnUntraced(function* <A, E>(
    page: string,
    session: SessionMessage | null,
    use: (url: string) => Effect.Effect<A, E>,
  ) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const clientDir = yield* tempDirOf("preview-server-");
    yield* fileSystem.writeFileString(path.join(clientDir, "index.html"), page).pipe(Effect.orDie);
    const running = yield* startServer({
      clientDir,
      localRoot: null,
      imageRoot: null,
      fileName: "a.md",
      title: null,
      currentSnapshot: Effect.succeed(null),
      currentSession: Effect.succeed(session),
      currentCursor: Effect.succeed(null),
      stylesheets: Effect.succeed({ markdown: null, code: null }),
      updates: Stream.empty,
    });
    return yield* use(running.url);
  });

  const withStylesheet = Effect.fnUntraced(function* <A, R>(
    use: (url: string, address: string, dir: string) => Effect.Effect<A, never, R>,
  ) {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const clientDir = yield* tempDirOf("preview-server-");
    yield* fileSystem
      .writeFileString(path.join(clientDir, "index.html"), "page")
      .pipe(Effect.orDie);
    const dir = yield* tempDirOf("preview-server-");
    const file = path.join(dir, "custom.css");
    yield* fileSystem.writeFileString(file, ".custom { color: red }").pipe(Effect.orDie);
    yield* fileSystem
      .writeFileString(path.join(dir, "sibling.css"), ".sibling { color: blue }")
      .pipe(Effect.orDie);
    const bytes = yield* fileSystem.readFile(file).pipe(Effect.orDie);
    const address = yield* stylesheetAddress("markdown", bytes);

    const running = yield* startServer({
      clientDir,
      localRoot: null,
      imageRoot: null,
      fileName: "a.md",
      title: null,
      currentSnapshot: Effect.succeed(null),
      currentSession: Effect.succeed(null),
      currentCursor: Effect.succeed(null),
      stylesheets: Effect.succeed({ markdown: { path: file }, code: null }),
      updates: Stream.empty,
    });
    return yield* use(running.url, address, dir);
  });

  it.effect("seeds the page with the configured appearance, before any frame", () =>
    Effect.gen(function* () {
      const page = `<script>window.__mdvAppearance = ${APPEARANCE_SEED_TOKEN};</script>`;
      const session: SessionMessage = {
        _tag: "session",
        fileName: "a.md",
        title: null,
        showFileName: true,
        width: "900px",
        fontSize: "16px",
        markdownCss: null,
        codeCss: null,
        scrollMode: "middle",
        smoothScroll: false,
        themeMode: "dark",
        pageThemeDark: "catppuccin-mocha",
        codeThemeDark: "dark-plus",
      };

      const response = yield* withSeededPage(page, session, (url) =>
        fetchResponse(new URL("/", url)),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
      expect(response.headers.get("cache-control")).toBe("no-store");
      const body = yield* Effect.promise(() => response.text());
      expect(body).toBe(
        `<script>window.__mdvAppearance = {"mode":"dark","page":{"light":null,"dark":"catppuccin-mocha"},"code":{"light":null,"dark":"dark-plus"}};</script>`,
      );
    }).pipe(Effect.provide(ServerTestLayer)),
  );

  it.effect("serves the page unchanged until a session frame arrives", () =>
    Effect.gen(function* () {
      const page = `<script>window.__mdvAppearance = ${APPEARANCE_SEED_TOKEN};</script>`;

      const response = yield* withSeededPage(page, null, (url) =>
        fetchResponse(new URL("/index.html", url)),
      );

      expect(response.status).toBe(200);
      const body = yield* Effect.promise(() => response.text());
      expect(body).toBe(page);
    }).pipe(Effect.provide(ServerTestLayer)),
  );

  it.effect("serves a client asset with the type the browser must not guess", () =>
    Effect.gen(function* () {
      const response = yield* withServer(
        null,
        (url) => fetchResponse(new URL("favicon.svg", url)),
        null,
        { "favicon.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>' },
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/svg+xml");
      yield* Effect.promise(() => drain(response));
    }).pipe(Effect.provide(ServerTestLayer)),
  );

  it.effect("serves an image-root reference from the configured root", () =>
    Effect.gen(function* () {
      const fileSystem = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const imageRoot = yield* tempDirOf("preview-server-");
      yield* fileSystem
        .writeFileString(path.join(imageRoot, "pixel.png"), "png")
        .pipe(Effect.orDie);

      const response = yield* withServer(imageRoot, (url) =>
        fetchResponse(new URL("image-root/pixel.png", url)),
      );

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      yield* Effect.promise(() => drain(response));
    }).pipe(Effect.provide(ServerTestLayer)),
  );

  it.effect("answers 404 when no root is bound and never falls back to the local root", () =>
    Effect.gen(function* () {
      const response = yield* withServer(null, (url) =>
        fetchResponse(new URL("image-root/pixel.png", url)),
      );

      expect(response.status).toBe(404);
      const body = yield* Effect.promise(() => response.text());
      expect(body).toBe("Not found");
    }).pipe(Effect.provide(ServerTestLayer)),
  );

  it.effect("answers 404 for /local/ when an editor session has no local root", () =>
    Effect.gen(function* () {
      const response = yield* withServer(
        null,
        (url) => fetchResponse(new URL("local/anything.md", url)),
        null,
      );

      expect(response.status).toBe(404);
      yield* Effect.promise(() => drain(response));
    }).pipe(Effect.provide(ServerTestLayer)),
  );

  it.effect("answers 404 for an unknown root segment", () =>
    Effect.gen(function* () {
      const imageRoot = yield* tempDirOf("preview-server-");

      const response = yield* withServer(imageRoot, (url) =>
        fetchResponse(new URL("image-root-other/pixel.png", url)),
      );

      expect(response.status).toBe(404);
      yield* Effect.promise(() => drain(response));
    }).pipe(Effect.provide(ServerTestLayer)),
  );

  it.effect("serves the configured markdown stylesheet by slot and nothing beside it", () =>
    Effect.gen(function* () {
      const result = yield* withStylesheet((url, address, dir) =>
        Effect.gen(function* () {
          const fileSystem = yield* FileSystem.FileSystem;
          const path = yield* Path.Path;
          const served = yield* fetchResponse(new URL(address, url));
          const siblingBytes = yield* fileSystem
            .readFile(path.join(dir, "sibling.css"))
            .pipe(Effect.orDie);
          const siblingAddress = yield* stylesheetAddress("markdown", siblingBytes);
          const sibling = yield* fetchResponse(new URL(siblingAddress, url));
          const madeUpSlot = yield* fetchResponse(
            new URL("/stylesheet/other/aaaaaaaaaaaaaaaa", url),
          );
          const traversal = yield* fetchResponse(new URL("/stylesheet/markdown/../x", url));
          yield* Effect.promise(() => drain(sibling));
          yield* Effect.promise(() => drain(madeUpSlot));
          yield* Effect.promise(() => drain(traversal));
          const body = yield* Effect.promise(() => served.text());
          return {
            status: served.status,
            body,
            cache: served.headers.get("cache-control"),
            type: served.headers.get("content-type"),
            sibling: sibling.status,
            madeUpSlot: madeUpSlot.status,
            traversal: traversal.status,
          };
        }),
      );

      expect(result.status).toBe(200);
      expect(result.body).toBe(".custom { color: red }");
      expect(result.cache).toBe("no-store");
      expect(result.type).toBe("text/css; charset=utf-8");
      expect(result.sibling).toBe(404);
      expect(result.madeUpSlot).toBe(404);
      expect([403, 404]).toContain(result.traversal);
    }).pipe(Effect.provide(ServerTestLayer)),
  );

  it.effect("answers 404 for a stale address of the same slot", () =>
    Effect.gen(function* () {
      const stale = yield* withStylesheet((url) =>
        fetchResponse(new URL("/stylesheet/markdown/0000000000000000", url)),
      );

      expect(stale.status).toBe(404);
      yield* Effect.promise(() => drain(stale));
    }).pipe(Effect.provide(ServerTestLayer)),
  );
});

const rpcCursor = (seq: number): CursorMessage => ({
  _tag: "cursor",
  blockId: Result.getOrThrow(Schema.decodeResult(BlockIdSchema)("b2")),
  line: 7,
  fraction: 0.5,
  seq,
});

const rpcDeps = (
  overrides: Partial<Parameters<typeof pageRpcHandlers>[0]> = {},
): Parameters<typeof pageRpcHandlers>[0] => ({
  hub: createClientHub(),
  title: "Notes",
  fileName: "notes.md",
  currentSnapshot: Effect.succeed(snapshotMessage),
  currentSession: Effect.succeed(null),
  currentCursor: Effect.succeed(null),
  ...overrides,
});

/** Run a stream's first n frames; the platform satisfies the session read. */
const takeFrames = <E>(
  stream: Stream.Stream<ServerMessage, E, FileSystem.FileSystem | Path.Path>,
  count: number,
): Effect.Effect<ReadonlyArray<ServerMessage>, E, FileSystem.FileSystem | Path.Path> =>
  stream.pipe(Stream.take(count), Stream.runCollect);

describe("pageRpcHandlers", () => {
  it.effect("document registers a sink with the hub and serves its queue", () =>
    Effect.gen(function* () {
      const deps = rpcDeps();
      const handlers = pageRpcHandlers(deps);
      const stream = handlers.document({ protocolVersion: PROTOCOL_VERSION });

      const fiber = yield* takeFrames(stream, 3).pipe(Effect.forkChild);
      yield* Effect.promise(() =>
        vi.waitFor(() => {
          expect(deps.hub.size).toBe(1);
        }),
      );
      deps.hub.broadcast(rpcCursor(9));

      const frames = yield* Fiber.join(fiber);

      expect(Arr.map(frames, (frame) => frame._tag)).toEqual(["ready", "snapshot", "cursor"]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("document refuses a protocol the server does not speak", () =>
    Effect.gen(function* () {
      const handlers = pageRpcHandlers(rpcDeps());
      const exit = yield* Effect.exit(
        handlers.document({ protocolVersion: PROTOCOL_VERSION + 1 }).pipe(Stream.runCollect),
      );

      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        const error = exit.cause;
        expect(String(error)).toContain("PageVersionMismatch");
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("document applies the stale-cursor rule before the first snapshot", () =>
    Effect.gen(function* () {
      const fresh = rpcDeps({ currentCursor: Effect.succeed(rpcCursor(0)) });
      const first = yield* takeFrames(
        pageRpcHandlers(fresh).document({ protocolVersion: PROTOCOL_VERSION }),
        3,
      );
      expect(Arr.map(first, (frame) => frame._tag)).toEqual(["ready", "snapshot", "cursor"]);
      expect(first[2]).toEqual(rpcCursor(1));

      const level = rpcDeps({ currentCursor: Effect.succeed(rpcCursor(1)) });
      const second = yield* takeFrames(
        pageRpcHandlers(level).document({ protocolVersion: PROTOCOL_VERSION }),
        2,
      );
      expect(Arr.map(second, (frame) => frame._tag)).toEqual(["ready", "snapshot"]);
    }).pipe(Effect.provide(PlatformTestLayer)),
  );

  it.effect("followLink calls the link effect once and types its rejection", () =>
    Effect.gen(function* () {
      const opened: string[] = [];
      const accepting = rpcDeps({
        link: (href) =>
          Effect.sync(() => {
            opened.push(href);
          }),
      });
      yield* pageRpcHandlers(accepting).followLink({ href: "./notes.md" });
      expect(opened).toEqual(["./notes.md"]);

      const rejecting = rpcDeps({
        link: (href) => Effect.fail(LinkRejected.make({ href })),
      });
      const exit = yield* Effect.exit(
        pageRpcHandlers(rejecting).followLink({ href: "../../etc/passwd" }),
      );
      expect(Exit.isFailure(exit)).toBe(true);
      if (Exit.isFailure(exit)) {
        const found = Exit.findErrorOption(exit).pipe(
          Option.map((error) => error),
          Option.getOrNull,
        );
        expect(found).toBeInstanceOf(LinkRejected);
      }
    }).pipe(Effect.provide(PlatformTestLayer)),
  );
});
