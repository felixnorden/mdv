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
import { Array as Arr, Effect, Exit, Layer, Option, Record as Rec, Schema, Stream } from "effect";
import { Digest } from "effect/crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { APPEARANCE_SEED_TOKEN } from "./appearance-seed.ts";
import { testPlatform } from "./test-platform.ts";

import { createClientHub } from "./client-hub.ts";
import { BlockIdSchema } from "@mdv/core/model";
import { LinkRejected } from "@mdv/core/page-rpc";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";
import { pageRpcHandlers } from "./page-rpc-route.ts";
import { startServer } from "./server.ts";

const drain = (response: Response): Promise<void> => response.body?.cancel() ?? Promise.resolve();

const snapshotMessage: ServerMessage = {
  _tag: "snapshot",
  seq: 1,
  title: "Kitchen Sink",
  blocks: [],
};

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
    clientFiles: Readonly<Record<string, string>> = {},
  ): Promise<A> => {
    const clientDir = makeRoot();
    writeFileSync(join(clientDir, "index.html"), "page");
    for (const [name, contents] of Rec.toEntries(clientFiles)) {
      writeFileSync(join(clientDir, name), contents);
    }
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

  it("serves a client asset with the type the browser must not guess", async () => {
    const response = await withServer(
      null,
      (url) => Effect.promise(() => fetch(new URL("favicon.svg", url))),
      null,
      { "favicon.svg": '<svg xmlns="http://www.w3.org/2000/svg"/>' },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/svg+xml");
    await drain(response);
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
    stream.pipe(Stream.take(count), Stream.runCollect, Effect.provide(testPlatform)),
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

    expect(Arr.map(await read, (frame) => frame._tag)).toEqual(["ready", "snapshot", "cursor"]);
  });

  it("document refuses a protocol the server does not speak", async () => {
    const handlers = pageRpcHandlers(rpcDeps());
    const exit = await Effect.runPromiseExit(
      handlers
        .document({ protocolVersion: PROTOCOL_VERSION + 1 })
        .pipe(Stream.runCollect, Effect.provide(testPlatform)),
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
    expect(Arr.map(first, (frame) => frame._tag)).toEqual(["ready", "snapshot", "cursor"]);
    expect(first[2]).toEqual(rpcCursor(1));

    const level = rpcDeps({ currentCursor: Effect.succeed(rpcCursor(1)) });
    const second = await takeFrames(
      pageRpcHandlers(level).document({ protocolVersion: PROTOCOL_VERSION }),
      2,
    );
    expect(Arr.map(second, (frame) => frame._tag)).toEqual(["ready", "snapshot"]);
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
      link: (href) => Effect.fail(LinkRejected.make({ href })),
    });
    const exit = await Effect.runPromiseExit(
      pageRpcHandlers(rejecting)
        .followLink({ href: "../../etc/passwd" })
        .pipe(Effect.provide(testPlatform)),
    );
    expect(Exit.isFailure(exit)).toBe(true);
    if (Exit.isFailure(exit)) {
      const found = Exit.findErrorOption(exit).pipe(
        Option.map((error) => error),
        Option.getOrNull,
      );
      expect(found).toBeInstanceOf(LinkRejected);
    }
  });
});
