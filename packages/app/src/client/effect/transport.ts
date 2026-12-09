// @effect-diagnostics unstableApiUsage:off
// @effect-diagnostics strictEffectProvide:off
/**
 * The ported page's transport: one layer-built service with one method per
 * member of the page's RPC group. It owns the socket, the RPC client and the
 * reconnect schedule, so no view, no atom and no Command names a socket.
 *
 * The two connection edges are the page's own values: a connect resets the
 * stale-seq floor, the banner and the export slice, and a close either keeps
 * today's idle rule or fails the one export in flight, leaving its sheet open
 * with Done enabled. A version mismatch is a typed failure and the end of the
 * subscription, never a retry.
 */
import { Context, Duration, Effect, Layer, Schedule, Stream } from "effect";
import type { AtomRegistry } from "effect/reactivity";
import { RpcClient, RpcSerialization } from "effect/rpc";
import type { RpcClientError } from "effect/rpc/RpcClientError";
import { Socket } from "effect/socket";

import {
  PageRpc,
  PageVersionMismatch,
  type Document as DocumentMember,
  type ExportDocument as ExportMember,
  type FollowLink as FollowMember,
  type LinkRejected,
} from "@mdv/core/page-rpc";
import type { ErrorMessage, ServerMessage } from "@mdv/core/protocol";

import { retryDelay } from "../socket.ts";
import { connectionClosed, connectionOpened } from "../store.ts";
import {
  documentAtom,
  exportJobAtom,
  reconnectAtom,
  writeDocument,
  writeExportJob,
  writeExportSheet,
  writeReconnect,
} from "./atoms.ts";

export type DocumentInput = typeof DocumentMember.payloadSchema.Type;
export type ExportInput = typeof ExportMember.payloadSchema.Type;
export type FollowInput = typeof FollowMember.payloadSchema.Type;

/** The client the layer builds once, and the type every method closes over. */
const makeClient = () => RpcClient.make(PageRpc);

export type PageClient = Effect.Success<ReturnType<typeof makeClient>>;

/** The two edges a connect and a close write, as the page's own values. */
export type TransportEdges = {
  readonly onConnect: () => void;
  readonly onDisconnect: () => void;
};

/** An idle job: no request, no bar, no failure. */
const idleJob = { pending: null, cancelling: false, progress: null, failure: null } as const;

/**
 * Today's ladder, as a `Schedule`: 250 ms doubling, capped at 5 s, and the same
 * ±10 % jitter the shared client applies. The constants are the shared client's,
 * so the two arms cannot drift.
 */
export const retrySchedule = Schedule.exponential(Duration.millis(250)).pipe(
  // The shared client's own rule, so the two arms cannot drift: attempt 0 is the
  // first retry, 250 ms doubling, capped at 5 s, ±10 % jitter.
  Schedule.modifyDelay(({ attempt }) =>
    Effect.sync(() => Duration.millis(retryDelay(attempt, Math.random()))),
  ),
);

/** The page's transport, one method per member. */
export class Transport extends Context.Service<
  Transport,
  {
    readonly document: (
      input: DocumentInput,
    ) => Stream.Stream<ServerMessage, PageVersionMismatch | RpcClientError>;
    readonly exportDocument: (
      input: ExportInput,
    ) => Stream.Stream<ServerMessage, ErrorMessage | RpcClientError>;
    readonly followLink: (input: FollowInput) => Effect.Effect<void, LinkRejected | RpcClientError>;
    readonly edges: TransportEdges;
  }
>()("mdv/Transport") {}

/**
 * The two edges, as writes only the transport makes: a connect starts a new
 * connection's document, and a close names the reconnect. A request in flight
 * fails visibly and keeps its sheet; an idle one closes the sheet as today.
 */
export const edgesFor = (registry: AtomRegistry.AtomRegistry): TransportEdges => ({
  onConnect: () => {
    writeDocument(registry, connectionOpened(registry.get(documentAtom)));
    writeReconnect(registry, { attempts: null });
  },
  onDisconnect: () => {
    const job = registry.get(exportJobAtom);
    writeDocument(registry, connectionClosed(registry.get(documentAtom)));
    writeReconnect(registry, { attempts: (registry.get(reconnectAtom).attempts ?? 0) + 1 });
    if (job.pending === null) {
      writeExportSheet(registry, false);
      writeExportJob(registry, idleJob);
      return;
    }
    // The transport's own failure: no job id crosses the wire, so nothing
    // retries, and Done is available again on the sheet that stayed open.
    writeExportJob(registry, { ...idleJob, failure: { kind: "transport" } });
  },
});

/**
 * The transport from a client and a registry: the methods are the group's and
 * the edges are the page's. The layer supplies the production client; a test
 * supplies the in-memory one and the same edges.
 */
export const transportOf = (
  client: PageClient,
  options: { readonly registry: AtomRegistry.AtomRegistry },
): Transport["Service"] => ({
  document: (input) => client.document(input),
  exportDocument: (input) => client.exportDocument(input),
  followLink: (input) => client.followLink(input),
  edges: edgesFor(options.registry),
});

/**
 * The production layer: one socket-backed protocol, one client, one scope. The
 * protocol's retry is the explicit ladder; a typed RPC failure is not a socket
 * error, so a mismatch never resubscribes.
 */
export const layerTransport = (options: {
  readonly url: string;
  readonly registry: AtomRegistry.AtomRegistry;
}): Layer.Layer<Transport> =>
  Layer.effect(
    Transport,
    Effect.gen(function* () {
      const client = yield* makeClient();
      return transportOf(client, { registry: options.registry });
    }).pipe(
      Effect.provide(
        RpcClient.layerProtocolSocket({ retryPolicy: retrySchedule }).pipe(
          Layer.provide(Socket.layerWebSocket(options.url)),
          Layer.provide(RpcSerialization.layerJson),
          Layer.provide(Socket.layerWebSocketConstructorGlobal),
        ),
      ),
    ),
  );
