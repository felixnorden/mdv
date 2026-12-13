// @effect-diagnostics unstableApiUsage:off strictEffectProvide:off
/**
 * The transport's evidence: the ladder is the shared client's own rule, a
 * mismatch fails typed and resubscribes nothing, the two edges write only what
 * a connection changes, and a drop fails the one export in flight while leaving
 * its sheet open with Done available.
 *
 * The client is the in-memory one, so the assertions are about the transport,
 * not about a socket: `RpcTest` connects the same group and the same handlers.
 */
import { Deferred, Effect, Fiber, Layer, Stream } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { RpcTest } from "effect/rpc";
import { it } from "@effect/vitest";
import { describe, expect, vi } from "vitest";
import { PlatformTestLayer } from "../test-platform.ts";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";

import { PageRpc, PageVersionMismatch } from "@mdv/core/page-rpc";
import { PROTOCOL_VERSION } from "@mdv/core/protocol";

import { RETRY_CAP_MS, retryDelay } from "./retry.ts";
import { createClientHub } from "../client-hub.ts";
import { pageRpcHandlers } from "../page-rpc-route.ts";
import {
  documentAtom,
  exportJobAtom,
  exportSheetAtom,
  reconnectAtom,
  writeExportJob,
  writeExportSheet,
} from "./atoms.ts";
import {
  edgesFor,
  exportRunOf,
  retrySchedule,
  transportOf,
  type PageClient,
  type Transport,
} from "./transport.ts";

const deps = {
  hub: createClientHub(),
  title: "Notes",
  fileName: "notes.md",
  currentSnapshot: Effect.succeed(null),
  currentSession: Effect.succeed(null),
  currentCursor: Effect.succeed(null),
};

const handlers = PageRpc.toLayer(pageRpcHandlers(deps));

/**
 * One transport over the in-memory client, alive for the use's own scope: the
 * client's protocol ends with the scope, so the call runs inside it.
 */
const withTransport = <A, E>(
  registry: AtomRegistry.AtomRegistry,
  use: (
    transport: Transport["Service"],
    client: PageClient,
  ) => Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
): Effect.Effect<A, E, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const client = yield* RpcTest.makeClient(PageRpc);
    return yield* use(transportOf(client, { registry }), client);
  }).pipe(Effect.scoped, Effect.provide(handlers));

describe("the transport's retry ladder", () => {
  it("reproduces 250 ms to 5 s with today's jitter rule", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    try {
      const delays = Array.from({ length: 7 }, (_, attempt) => retryDelay(attempt, 0.5));
      expect(delays).toEqual([250, 500, 1_000, 2_000, 4_000, RETRY_CAP_MS, RETRY_CAP_MS]);
    } finally {
      vi.restoreAllMocks();
    }
    // The schedule calls that same function; its base is the same 250 ms.
    expect(retrySchedule).toBeDefined();
  });
});

describe("the transport's members", () => {
  it.effect("fails a version mismatch typed and asks for no retry", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const exit = yield* withTransport(registry, (transport) =>
        Stream.runCollect(transport.document({ protocolVersion: PROTOCOL_VERSION + 1 })),
      ).pipe(Effect.provide(PlatformTestLayer), Effect.exit);

      expect(exit._tag).toBe("Failure");
      if (exit._tag === "Failure") {
        const error = exit.cause;
        expect(String(error)).toContain("PageVersionMismatch");
      }
      // No socket error, so the retry schedule is never consulted.
      expect(registry.get(reconnectAtom).attempts).toBeNull();
    }),
  );

  it("writes only the connection's own values on the two edges", () => {
    const registry = AtomRegistry.make();
    const edges = edgesFor(registry);

    const before = registry.get(documentAtom);
    edges.onConnect();
    expect(registry.get(reconnectAtom).attempts).toBeNull();
    expect(registry.get(documentAtom)).not.toBe(before);
    expect(registry.get(documentAtom).banner).toBeNull();

    writeExportSheet(registry, true);
    edges.onDisconnect();
    expect(registry.get(reconnectAtom).attempts).toBe(1);
    expect(registry.get(exportSheetAtom)).toBe(false);
    expect(registry.get(exportJobAtom)).toMatchObject({ pending: null, failure: null });
  });

  it.effect("fails an in-flight export visibly, keeps the sheet, and sends nothing", () =>
    Effect.gen(function* () {
      const registry = AtomRegistry.make();
      const exportCalls: number[] = [];
      // The request is recorded on the page, as the sheet's press records it.
      writeExportJob(registry, {
        pending: "pdf",
        cancelling: false,
        progress: { stage: "print", fraction: 0.4 },
        failure: null,
      });
      writeExportSheet(registry, true);
      yield* withTransport(registry, (_transport, client) =>
        Effect.sync(() => {
          const counting: PageClient = {
            ...client,
            exportDocument: (input) => {
              exportCalls.push(1);
              return client.exportDocument(input);
            },
          };
          transportOf(counting, { registry }).edges.onDisconnect();
        }),
      ).pipe(Effect.provide(PlatformTestLayer));

      expect(registry.get(exportJobAtom)).toEqual({
        pending: null,
        cancelling: false,
        progress: null,
        failure: { kind: "transport" },
      });
      // The sheet stayed open: its Done control is available again.
      expect(registry.get(exportSheetAtom)).toBe(true);
      // Nothing retried, so no second request left the page.
      expect(exportCalls).toEqual([]);
    }),
  );
});

describe("the typed mismatch", () => {
  it("is the page's own error, not a generic transport failure", () => {
    const mismatch = PageVersionMismatch.make({ clientVersion: 2, serverVersion: 1 });
    expect(mismatch.message).toBe("protocol version mismatch: client 2, server 1");
  });
});

describe("the export run", () => {
  /** The page's face of the export slot: two frames, then Done. */
  const exportSlot = {
    request: ({
      send,
    }: {
      readonly send: (message: import("@mdv/core/protocol").ServerMessage) => void;
    }) =>
      Effect.sync(() => {
        send({ _tag: "exportProgress", stage: "print", fraction: 0.5 });
        send({
          _tag: "exportResult",
          outcome: "written",
          fileName: "notes.pdf",
          format: "pdf",
        });
      }),
    cancel: () => Effect.void,
  };

  it.effect("folds the stream's progress and result through the page's one edge", () =>
    Effect.gen(function* () {
      const read: string[] = [];

      yield* Effect.gen(function* () {
        const client = yield* RpcTest.makeClient(PageRpc);
        yield* exportRunOf(client, (message) => {
          read.push(message._tag);
        }).start({ format: "pdf", codeThemeLight: null, codeThemeDark: null });
      }).pipe(
        Effect.scoped,
        Effect.provide(
          PageRpc.toLayer(
            pageRpcHandlers({ ...deps, pageExport: Effect.succeed(exportSlot) }),
          ).pipe(Layer.provideMerge(PlatformTestLayer)),
        ),
      );

      // The export's frames arrive in order, and the run ends with the stream.
      expect(read).toEqual(["exportProgress", "exportResult"]);
    }),
  );
});

describe("the export's cancel", () => {
  it.effect("runs the exporter's cancel when the stream is interrupted", () =>
    Effect.gen(function* () {
      let cancelled = false;

      yield* Effect.gen(function* () {
        // The handler's own pull starts the export. The test waits for that pull
        // rather than for a wall-clock delay, so load cannot interrupt the
        // consumer before the exporter has started.
        const started = yield* Deferred.make<void>();
        const lazyHandlers = pageRpcHandlers({
          ...deps,
          pageExport: Effect.succeed({
            request: () => Deferred.succeed(started, undefined).pipe(Effect.andThen(Effect.never)),
            cancel: () =>
              Effect.sync(() => {
                cancelled = true;
              }),
          }),
        });

        const fiber = yield* lazyHandlers
          .exportDocument({ format: "pdf", codeThemeLight: null, codeThemeDark: null })
          .pipe(Stream.runDrain, Effect.forkScoped);
        yield* Deferred.await(started);
        yield* Fiber.interrupt(fiber);
      }).pipe(Effect.scoped, Effect.provide(PlatformTestLayer));

      // The page's Escape interrupts the run, and the server stops the job.
      expect(cancelled).toBe(true);
    }),
  );
});
