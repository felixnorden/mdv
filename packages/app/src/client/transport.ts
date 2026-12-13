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
import { Context, Duration, Effect, Layer, Match, Schedule, Stream } from "effect";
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

import { retryDelay } from "./retry.ts";
import { connectionClosed, connectionOpened } from "./store.ts";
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
    // oxlint-disable-next-line effecttsgo/global-random-in-effect -- the jitter is the shared client's, and `Random` would add a module to a page entry that is 0.5 KB under its budget
    Effect.sync(() => Duration.millis(retryDelay(attempt, Math.random()))),
  ),
);

/**
 * The page's one client, as a service so two layers can share it.
 *
 * Every transport method closes over the name `PageClient`, so the tag derives
 * it. The contract is the RPC client's own generic type: no object literal can
 * express it, which is the rule's documented exception.
 */
// oxlint-disable-next-line @ftrdotdev/effect-conventions/inline-service-shape -- the shape is `RpcClient`'s generic type, not an object literal this module can write
class PageClientService extends Context.Service<
  PageClientService,
  Effect.Success<ReturnType<typeof makeClient>>
>()("@mdv/preview/client/transport/PageClientService") {}

/** The contract named once: the service's own type. */
export type PageClient = PageClientService["Service"];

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
>()("@mdv/preview/client/transport") {}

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
 * The one export conversation the sheet may run at a time. Its body is the
 * export's stream read to the end, so the Command's own run is the lifetime: a
 * cancel interrupts that run, and the RPC protocol cancels the request with it.
 */
export class ExportRun extends Context.Service<
  ExportRun,
  {
    readonly start: (input: ExportInput) => Effect.Effect<void>;
  }
>()("@mdv/preview/client/transport/ExportRun") {}

/** The page's socket address: the same scheme rule the shared client applies. */
export const transportUrl = (): string => {
  const scheme = location.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${location.host}/rpc`;
};

/**
 * The frames the export stream carries are the page's own: a progress and one
 * result fold like any other frame. A page error ends the stream as a typed
 * failure, and the page prints its sentence. A transport failure is the edge's
 * own write, so the run ends quietly.
 */
const foldExport = (
  error: ErrorMessage | RpcClientError,
  read: (message: ServerMessage) => void,
): Effect.Effect<void> =>
  Match.value(error).pipe(
    Match.tag("error", (pageError: ErrorMessage) => Effect.sync(() => read(pageError))),
    Match.orElse(() => Effect.void),
  );

/** The one export run from a client and the page's fold: the sheet's own Command. */
export const exportRunOf = (
  client: PageClient,
  read: (message: ServerMessage) => void,
): ExportRun["Service"] => ({
  start: (input) =>
    client.exportDocument(input).pipe(
      Stream.runForEach((message) => Effect.sync(() => read(message))),
      Effect.matchEffect({
        onFailure: (error) => foldExport(error, read),
        onSuccess: () => Effect.void,
      }),
    ),
});

/**
 * The production layer: one socket-backed protocol, one client, and the page's
 * one export run. A typed RPC failure is not a socket error, so a mismatch never
 * resubscribes.
 */
export const PageClientTransportLayer = (options: {
  readonly url: string;
  readonly registry: AtomRegistry.AtomRegistry;
  /** The ingest edge: export frames fold through it like any other frame. */
  readonly read: (message: ServerMessage) => void;
}): Layer.Layer<Transport | ExportRun> => {
  // The two edges are the protocol's hooks: a connect and a close are the
  // transport's, not a message's.
  const edges = edgesFor(options.registry);
  const HooksLayer = Layer.succeed(RpcClient.ConnectionHooks, {
    onConnect: Effect.sync(edges.onConnect),
    onDisconnect: Effect.sync(edges.onDisconnect),
  });

  const ClientLayer = Layer.effect(PageClientService, makeClient()).pipe(
    Layer.provide(
      RpcClient.layerProtocolSocket({ retryPolicy: retrySchedule }).pipe(
        Layer.provide(Socket.layerWebSocket(options.url)),
        Layer.provide(RpcSerialization.layerJson),
        Layer.provide(Socket.layerWebSocketConstructorGlobal),
        Layer.provide(HooksLayer),
      ),
    ),
  );

  const TransportLayer = Layer.effect(
    Transport,
    PageClientService.pipe(Effect.map((page) => transportOf(page, { registry: options.registry }))),
  );

  const ExportRunLayer = Layer.effect(
    ExportRun,
    PageClientService.pipe(Effect.map((page) => exportRunOf(page, options.read))),
  );

  return Layer.merge(TransportLayer, ExportRunLayer).pipe(Layer.provide(ClientLayer));
};
