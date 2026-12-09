// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics asyncFunction:off
// @effect-diagnostics strictEffectProvide:off
import {
  PROTOCOL_VERSION,
  type CursorMessage,
  type ServerMessage,
  type SessionMessage,
} from "@mdv/core/protocol";
import { stylesheetAddress } from "@mdv/core/config";
import { NodeHttpServer } from "@effect/platform-node";
import { Effect, Exit, Layer, Option, Schema, Stream } from "effect";
import { Digest } from "effect/crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { APPEARANCE_SEED_TOKEN } from "./appearance-seed.ts";
import { testPlatform } from "./test-platform.ts";

import { createClientHub, type Client } from "./client-hub.ts";
import type { PageExportHandlers } from "./editor-session.ts";
import { BlockIdSchema } from "@mdv/core/model";
import { LinkRejected } from "@mdv/core/page-rpc";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import { pageRpcHandlers } from "./page-rpc-route.ts";
import { handleClientFrame, resolveStaticPath, startServer } from "./server.ts";

type SpyClient = Client & {
  readonly frames: readonly ServerMessage[];
  readonly closes: number;
};

/** Cancel a body the test does not read, so fetch frees its keep-alive slot. */
const drain = (response: Response): Promise<void> => response.body?.cancel() ?? Promise.resolve();

const spyClient = (): SpyClient => {
  const frames: ServerMessage[] = [];
  let closes = 0;
  return {
    frames,
    get closes() {
      return closes;
    },
    send: (message) => frames.push(message),
    close: () => {
      closes += 1;
    },
  };
};

/**
 * The hub now carries the message, not the bytes: the React adapter encodes,
 * and this recorder stands on the RPC side of that seam.
 */
const decodedFrames = (client: SpyClient): ServerMessage[] => [...client.frames];

const snapshotMessage: ServerMessage = {
  _tag: "snapshot",
  seq: 1,
  title: "Kitchen Sink",
  blocks: [],
};

const staticPath = (root: string, urlPath: string) =>
  Effect.runPromise(resolveStaticPath(root, urlPath).pipe(Effect.provide(testPlatform)));

const handle = (
  client: SpyClient,
  frame: string,
  snapshot: ServerMessage | null = null,
  session: SessionMessage | null = null,
  cursor: CursorMessage | null = null,
  link?: (href: string) => Effect.Effect<void>,
  pageExport?: Effect.Effect<PageExportHandlers | null>,
) =>
  Effect.runPromise(
    handleClientFrame(
      {
        hub: undefined as never,
        client,
        title: "Kitchen Sink",
        fileName: "kitchen-sink.md",
        currentSnapshot: Effect.succeed(snapshot),
        currentSession: Effect.succeed(session),
        currentCursor: Effect.succeed(cursor),
        ...(link === undefined ? {} : { link }),
        ...(pageExport === undefined ? {} : { pageExport }),
      },
      frame,
    ).pipe(Effect.provide(Layer.merge(testPlatform, NodeHttpServer.layerTest))),
  );

const linkSink = () => {
  const links: string[] = [];
  return {
    links,
    sink: (href: string) =>
      Effect.sync(() => {
        links.push(href);
      }),
  };
};

describe("handleClientFrame", () => {
  it("a hello with the current version answers ready", async () => {
    const client = spyClient();

    await handle(client, `{"_tag":"hello","protocolVersion":${PROTOCOL_VERSION}}`);

    const [message] = decodedFrames(client);
    expect(message).toMatchObject({
      _tag: "ready",
      protocolVersion: PROTOCOL_VERSION,
      title: "Kitchen Sink",
      fileName: "kitchen-sink.md",
    });
  });

  it("the session member follows every handshake", async () => {
    const client = spyClient();
    const session: SessionMessage = {
      _tag: "session",
      fileName: "kitchen-sink.md",
      title: "Kitchen Sink",
      showFileName: true,
      width: "900px",
      fontSize: "16px",
      markdownCss: null,
      codeCss: null,
      scrollMode: "middle",
      smoothScroll: true,
      themeMode: "system",
    };

    await handle(client, `{"_tag":"hello","protocolVersion":${PROTOCOL_VERSION}}`, null, session);

    const frames = decodedFrames(client);
    expect(frames.map((frame) => frame._tag)).toEqual(["ready", "session"]);
    expect(frames[1]).toEqual(session);
  });

  it("a hello with a different version answers error naming both versions, then closes", async () => {
    const client = spyClient();

    await handle(client, `{"_tag":"hello","protocolVersion":99}`);

    const [message] = decodedFrames(client);
    expect(message?._tag).toBe("error");
    expect(message?._tag === "error" ? message.message : "").toContain("99");
    expect(message?._tag === "error" ? message.message : "").toContain("1");
    expect(client.closes).toBe(1);
    expect(client.frames).toHaveLength(1);
  });

  it("an undecodable frame answers error with stage protocol", async () => {
    const client = spyClient();

    await handle(client, `{"_tag":"nope"}`);

    const [message] = decodedFrames(client);
    expect(message?._tag === "error" ? message.stage : null).toBe("protocol");
    expect(client.closes).toBe(0);
  });

  it("a requestSnapshot answers with the current snapshot", async () => {
    const client = spyClient();

    await handle(client, `{"_tag":"requestSnapshot"}`, snapshotMessage);

    expect(decodedFrames(client)[0]).toEqual(snapshotMessage);
  });

  it("a snapshot is followed by the last cursor stamped with its seq", async () => {
    const client = spyClient();
    const snapshot: ServerMessage = { _tag: "snapshot", seq: 5, title: null, blocks: [] };
    const cursor: CursorMessage = {
      _tag: "cursor",
      blockId: "b2" as CursorMessage["blockId"],
      line: 7,
      fraction: 0.5,
      seq: 2,
    };

    await handle(client, `{"_tag":"requestSnapshot"}`, snapshot, null, cursor);

    const frames = decodedFrames(client);
    expect(frames.map((frame) => frame._tag)).toEqual(["snapshot", "cursor"]);
    expect(frames[1]).toEqual({ ...cursor, seq: 5 });
  });

  it("a cursor sent since the snapshot is not replayed", async () => {
    const client = spyClient();
    const snapshot: ServerMessage = { _tag: "snapshot", seq: 5, title: null, blocks: [] };
    const cursor: CursorMessage = {
      _tag: "cursor",
      blockId: "b2" as CursorMessage["blockId"],
      line: 7,
      fraction: 0.5,
      seq: 5,
    };

    await handle(client, `{"_tag":"requestSnapshot"}`, snapshot, null, cursor);
    await handle(client, `{"_tag":"requestSnapshot"}`, snapshot, null, cursor);

    expect(decodedFrames(client).filter((frame) => frame._tag === "cursor")).toHaveLength(1);
  });

  it("an older cursor is replayed once", async () => {
    const client = spyClient();
    const snapshot: ServerMessage = { _tag: "snapshot", seq: 5, title: null, blocks: [] };
    const cursor: CursorMessage = {
      _tag: "cursor",
      blockId: "b2" as CursorMessage["blockId"],
      line: 7,
      fraction: 0.5,
      seq: 2,
    };

    await handle(client, `{"_tag":"requestSnapshot"}`, snapshot, null, cursor);

    const cursors = decodedFrames(client).filter((frame) => frame._tag === "cursor");
    expect(cursors).toHaveLength(1);
    expect(cursors[0]?.seq).toBe(5);
  });

  it("a snapshot without a stored cursor sends nothing after it", async () => {
    const client = spyClient();

    await handle(client, `{"_tag":"requestSnapshot"}`, snapshotMessage);

    expect(decodedFrames(client).map((frame) => frame._tag)).toEqual(["snapshot"]);
  });

  it("an ack is readiness only and answers nothing", async () => {
    const client = spyClient();

    await handle(client, `{"_tag":"ack"}`);

    expect(client.frames).toEqual([]);
  });

  it("a link reaches the sink and sends nothing", async () => {
    const client = spyClient();
    const { links, sink } = linkSink();

    await handle(
      client,
      `{"_tag":"link","href":"/local/doc.md"}`,
      snapshotMessage,
      null,
      null,
      sink,
    );

    expect(links).toEqual(["/local/doc.md"]);
    expect(client.frames).toEqual([]);
    expect(client.closes).toBe(0);
  });

  it("a link with no sink sends nothing and closes nothing", async () => {
    const client = spyClient();

    await handle(client, `{"_tag":"link","href":"/local/doc.md"}`, snapshotMessage);

    expect(client.frames).toEqual([]);
    expect(client.closes).toBe(0);
  });

  it("a page export with no published handler answers one error frame at the export stage", async () => {
    const client = spyClient();

    await handle(client, `{"_tag":"export","format":"html"}`, snapshotMessage);

    expect(decodedFrames(client)).toEqual([
      {
        _tag: "error",
        stage: "export",
        message: expect.stringContaining("not attached to a document"),
      },
    ]);
  });

  it("a page export handler that dies before sending is answered once", async () => {
    const client = spyClient();
    const handlers: PageExportHandlers = {
      request: () => Effect.die(new Error("boom")),
      cancel: () => Effect.die(new Error("boom")),
    };

    await handle(
      client,
      `{"_tag":"export","format":"html"}`,
      snapshotMessage,
      null,
      null,
      undefined,
      Effect.succeed(handlers),
    );

    expect(decodedFrames(client)).toEqual([
      { _tag: "error", stage: "export", message: "Markdown Viewer: the export failed." },
    ]);
  });

  it("a page export handler that dies after sending adds no second frame", async () => {
    const client = spyClient();
    const handlers: PageExportHandlers = {
      request: ({ send }) =>
        Effect.sync(() => {
          send({ _tag: "exportResult", outcome: "written", fileName: "a.html", format: "html" });
        }).pipe(Effect.andThen(Effect.die(new Error("boom")))),
      cancel: () => Effect.die(new Error("boom")),
    };

    await handle(
      client,
      `{"_tag":"export","format":"html"}`,
      snapshotMessage,
      null,
      null,
      undefined,
      Effect.succeed(handlers),
    );

    expect(decodedFrames(client)).toEqual([
      { _tag: "exportResult", outcome: "written", fileName: "a.html", format: "html" },
    ]);
  });

  it("a page cancel reaches the published handler and keeps its one frame", async () => {
    const client = spyClient();
    const handlers: PageExportHandlers = {
      request: () => Effect.void,
      cancel: (send) =>
        Effect.sync(() => {
          send({ _tag: "exportResult", outcome: "cancelled", fileName: "a.pdf", format: "pdf" });
        }),
    };

    await handle(
      client,
      `{"_tag":"exportCancel"}`,
      snapshotMessage,
      null,
      null,
      undefined,
      Effect.succeed(handlers),
    );

    expect(decodedFrames(client)).toEqual([
      { _tag: "exportResult", outcome: "cancelled", fileName: "a.pdf", format: "pdf" },
    ]);
  });

  it("a link does not consume the snapshot trigger", async () => {
    const client = spyClient();
    const { sink } = linkSink();

    await handle(
      client,
      `{"_tag":"link","href":"/local/doc.md"}`,
      snapshotMessage,
      null,
      null,
      sink,
    );
    await handle(client, `{"_tag":"ack"}`, snapshotMessage, null, null, sink);
    await handle(client, `{"_tag":"requestSnapshot"}`, snapshotMessage, null, null, sink);

    expect(decodedFrames(client).map((frame) => frame._tag)).toEqual(["snapshot"]);
  });

  it("a link does not replay a cursor", async () => {
    const client = spyClient();
    const { sink } = linkSink();
    const cursor: CursorMessage = {
      _tag: "cursor",
      blockId: "b2" as CursorMessage["blockId"],
      line: 7,
      fraction: 0.5,
      seq: 2,
    };

    await handle(
      client,
      `{"_tag":"link","href":"/local/doc.md"}`,
      snapshotMessage,
      null,
      cursor,
      sink,
    );

    expect(client.frames).toEqual([]);
  });

  it("rejects a traversal path for the page assets", async () => {
    const root = path.resolve("/tmp/client");

    expect(await staticPath(root, "../secret")).toBeNull();
    expect(await staticPath(root, "%2e%2e%2fsecret")).toBeNull();
  });

  it("resolves a nested asset", async () => {
    const root = path.resolve("/tmp/client");

    expect(await staticPath(root, "assets/index-abc.js")).toBe(
      path.resolve(root, "assets/index-abc.js"),
    );
  });

  it("resolves the page root", async () => {
    const root = path.resolve("/tmp/client");

    expect(await staticPath(root, "/")).toBe(path.resolve(root, "index.html"));
    expect(await staticPath(root, "/index.html")).toBe(path.resolve(root, "index.html"));
  });
});

describe("startServer asset routes", () => {
  const roots: string[] = [];

  const makeRoot = (): string => {
    const dir = mkdtempSync(join(tmpdir(), "preview-server-"));
    roots.push(dir);
    return dir;
  };

  afterEach(() => {
    for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const withServer = <A>(
    imageRoot: string | null,
    use: (url: string) => Effect.Effect<A>,
    localRoot?: string | null,
  ): Promise<A> => {
    const clientDir = makeRoot();
    writeFileSync(join(clientDir, "index.html"), "page");
    const boundLocalRoot = localRoot === undefined ? makeRoot() : localRoot;
    if (boundLocalRoot !== null) {
      writeFileSync(join(boundLocalRoot, "pixel.png"), "png");
    }
    return Effect.runPromise(
      Effect.gen(function* () {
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
      }).pipe(Effect.provide(Layer.merge(NodeHttpServer.layerTest, Digest.layerWebCrypto))),
    );
  };

  const withSeededPage = async <A>(
    page: string,
    session: SessionMessage | null,
    use: (url: string) => Effect.Effect<A, never, Digest.Digest>,
  ): Promise<A> => {
    const clientDir = makeRoot();
    writeFileSync(join(clientDir, "index.html"), page);
    return Effect.runPromise(
      Effect.gen(function* () {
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
      }).pipe(Effect.provide(Layer.merge(NodeHttpServer.layerTest, Digest.layerWebCrypto))),
    );
  };

  it("seeds the page with the configured appearance, before any frame", async () => {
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

    const response = await withSeededPage(page, session, (url) =>
      Effect.promise(() => fetch(new URL("/", url))),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe(
      `<script>window.__mdvAppearance = {"mode":"dark","page":{"light":null,"dark":"catppuccin-mocha"},"code":{"light":null,"dark":"dark-plus"}};</script>`,
    );
  });

  it("serves the page unchanged until a session frame arrives", async () => {
    const page = `<script>window.__mdvAppearance = ${APPEARANCE_SEED_TOKEN};</script>`;

    const response = await withSeededPage(page, null, (url) =>
      Effect.promise(() => fetch(new URL("/index.html", url))),
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe(page);
  });

  it("serves an image-root reference from the configured root", async () => {
    const imageRoot = makeRoot();
    writeFileSync(join(imageRoot, "pixel.png"), "png");

    const response = await withServer(imageRoot, (url) =>
      Effect.promise(() => fetch(new URL("image-root/pixel.png", url))),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    await drain(response);
  });

  it("answers 404 when no root is bound and never falls back to the local root", async () => {
    const response = await withServer(null, (url) =>
      Effect.promise(() => fetch(new URL("image-root/pixel.png", url))),
    );

    expect(response.status).toBe(404);
    expect(await response.text()).toBe("Not found");
  });

  it("answers 404 for /local/ when an editor session has no local root", async () => {
    const response = await withServer(
      null,
      (url) => Effect.promise(() => fetch(new URL("local/anything.md", url))),
      null,
    );

    expect(response.status).toBe(404);
    await drain(response);
  });

  it("answers 404 for an unknown root segment", async () => {
    const response = await withServer(makeRoot(), (url) =>
      Effect.promise(() => fetch(new URL("image-root-other/pixel.png", url))),
    );

    expect(response.status).toBe(404);
    await drain(response);
  });

  const withStylesheet = async <A>(
    use: (url: string, address: string, dir: string) => Effect.Effect<A, never, Digest.Digest>,
  ): Promise<A> => {
    const clientDir = makeRoot();
    writeFileSync(join(clientDir, "index.html"), "page");
    const dir = makeRoot();
    const file = join(dir, "custom.css");
    writeFileSync(file, ".custom { color: red }");
    writeFileSync(join(dir, "sibling.css"), ".sibling { color: blue }");
    const address = await Effect.runPromise(
      stylesheetAddress("markdown", new Uint8Array(readFileSync(file))).pipe(
        Effect.provide(Digest.layerWebCrypto),
      ),
    );

    return Effect.runPromise(
      Effect.gen(function* () {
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
      }).pipe(Effect.provide(Layer.merge(NodeHttpServer.layerTest, Digest.layerWebCrypto))),
    );
  };

  it("serves the configured markdown stylesheet by slot and nothing beside it", async () => {
    const result = await withStylesheet((url, address, dir) =>
      Effect.gen(function* () {
        const served = yield* Effect.promise(() => fetch(new URL(address, url)));
        const siblingAddress = yield* stylesheetAddress(
          "markdown",
          new Uint8Array(readFileSync(join(dir, "sibling.css"))),
        );
        const sibling = yield* Effect.promise(() => fetch(new URL(siblingAddress, url)));
        const madeUpSlot = yield* Effect.promise(() =>
          fetch(new URL("/stylesheet/other/aaaaaaaaaaaaaaaa", url)),
        );
        const traversal = yield* Effect.promise(() =>
          fetch(new URL("/stylesheet/markdown/../x", url)),
        );
        yield* Effect.promise(() => drain(sibling));
        yield* Effect.promise(() => drain(madeUpSlot));
        yield* Effect.promise(() => drain(traversal));
        return {
          status: served.status,
          body: yield* Effect.promise(() => served.text()),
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
  });

  it("answers 404 for a stale address of the same slot", async () => {
    const stale = await withStylesheet((url) =>
      Effect.promise(() => fetch(new URL("/stylesheet/markdown/0000000000000000", url))),
    );

    expect(stale.status).toBe(404);
    await drain(stale);
  });
});

const rpcCursor = (seq: number): CursorMessage => ({
  _tag: "cursor",
  blockId: Schema.decodeSync(BlockIdSchema)("b2"),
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
): Promise<ReadonlyArray<ServerMessage>> =>
  Effect.runPromise(
    Stream.runCollect(stream.pipe(Stream.take(count))).pipe(Effect.provide(testPlatform)),
  );

describe("pageRpcHandlers", () => {
  it("document registers a sink with the hub and serves its queue", async () => {
    const deps = rpcDeps();
    const handlers = pageRpcHandlers(deps);
    const stream = handlers.document({ protocolVersion: PROTOCOL_VERSION });

    const read = takeFrames(stream, 3);
    await vi.waitFor(() => {
      expect(deps.hub.size).toBe(1);
    });
    deps.hub.broadcast(rpcCursor(9));

    expect((await read).map((frame) => frame._tag)).toEqual(["ready", "snapshot", "cursor"]);
  });

  it("document refuses a protocol the server does not speak", async () => {
    const handlers = pageRpcHandlers(rpcDeps());
    const exit = await Effect.runPromiseExit(
      Stream.runCollect(handlers.document({ protocolVersion: PROTOCOL_VERSION + 1 })).pipe(
        Effect.provide(testPlatform),
      ),
    );

    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) {
      const error = exit.cause;
      expect(String(error)).toContain("PageVersionMismatch");
    }
  });

  it("document applies the stale-cursor rule before the first snapshot", async () => {
    const fresh = rpcDeps({ currentCursor: Effect.succeed(rpcCursor(0)) });
    const first = await takeFrames(
      pageRpcHandlers(fresh).document({ protocolVersion: PROTOCOL_VERSION }),
      3,
    );
    expect(first.map((frame) => frame._tag)).toEqual(["ready", "snapshot", "cursor"]);
    expect(first[2]).toEqual(rpcCursor(1));

    const level = rpcDeps({ currentCursor: Effect.succeed(rpcCursor(1)) });
    const second = await takeFrames(
      pageRpcHandlers(level).document({ protocolVersion: PROTOCOL_VERSION }),
      2,
    );
    expect(second.map((frame) => frame._tag)).toEqual(["ready", "snapshot"]);
  });

  it("followLink calls the link effect once and types its rejection", async () => {
    const opened: string[] = [];
    const accepting = rpcDeps({
      link: (href) =>
        Effect.sync(() => {
          opened.push(href);
        }),
    });
    await Effect.runPromise(
      pageRpcHandlers(accepting)
        .followLink({ href: "./notes.md" })
        .pipe(Effect.provide(testPlatform)),
    );
    expect(opened).toEqual(["./notes.md"]);

    const rejecting = rpcDeps({
      link: (href) => Effect.fail(new LinkRejected({ href })),
    });
    const exit = await Effect.runPromiseExit(
      pageRpcHandlers(rejecting)
        .followLink({ href: "../../etc/passwd" })
        .pipe(Effect.provide(testPlatform)),
    );
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) {
      const found = Option.getOrNull(Option.map(Exit.findErrorOption(exit), (error) => error));
      expect(found).toBeInstanceOf(LinkRejected);
    }
  });
});
