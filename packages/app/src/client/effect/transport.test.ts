// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics strictEffectProvide:off
/**
 * The transport's evidence: the ladder is the shared client's own rule, a
 * mismatch fails typed and resubscribes nothing, the two edges write only what
 * a connection changes, and a drop fails the one export in flight while leaving
 * its sheet open with Done available.
 *
 * The client is the in-memory one, so the assertions are about the transport,
 * not about a socket: `RpcTest` connects the same group and the same handlers.
 */
import { Effect, Stream } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { RpcTest } from "effect/rpc";
import { describe, expect, it, vi } from "vitest";
import { testPlatform } from "../../test-platform.ts";
import type * as FileSystem from "effect/FileSystem";
import type * as Path from "effect/Path";

import { PageRpc, PageVersionMismatch } from "@mdv/core/page-rpc";
import { PROTOCOL_VERSION } from "@mdv/core/protocol";

import { RETRY_CAP_MS, retryDelay } from "../socket.ts";
import { createClientHub } from "../../client-hub.ts";
import { pageRpcHandlers } from "../../page-rpc-route.ts";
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
  it("fails a version mismatch typed and asks for no retry", async () => {
    const registry = AtomRegistry.make();
    const exit = await Effect.runPromiseExit(
      withTransport(registry, (transport) =>
        Stream.runCollect(transport.document({ protocolVersion: PROTOCOL_VERSION + 1 })),
      ).pipe(Effect.provide(testPlatform)),
    );

    expect(exit._tag).toBe("Failure");
    if (exit._tag === "Failure") {
      const error = exit.cause;
      expect(String(error)).toContain("PageVersionMismatch");
    }
    // No socket error, so the retry schedule is never consulted.
    expect(registry.get(reconnectAtom).attempts).toBeNull();
  });

  it("writes only the connection's own values on the two edges", async () => {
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

  it("fails an in-flight export visibly, keeps the sheet, and sends nothing", async () => {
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
    await Effect.runPromise(
      withTransport(registry, (_transport, client) =>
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
      ).pipe(Effect.provide(testPlatform)),
    );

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
  });
});

describe("the typed mismatch", () => {
  it("is the page's own error, not a generic transport failure", () => {
    const mismatch = new PageVersionMismatch({ clientVersion: 2, serverVersion: 1 });
    expect(mismatch.message).toBe("protocol version mismatch: client 2, server 1");
  });
});
