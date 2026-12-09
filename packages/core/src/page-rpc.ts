// @effect-diagnostics unstableApiUsage:off
/**
 * The ported page's wire, as one typed RPC group.
 *
 * The React arm keeps `/ws` and its byte-identical frames. This group is the
 * second route only: the three members that carry typed request and response
 * halves, over the same `ServerMessage` union the frames already speak. It is
 * deliberately not reachable from `index.ts`, so the React entry closure never
 * carries `effect/rpc`.
 */
import { Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

import {
  EXPORT_FORMATS,
  ErrorMessageSchema,
  ExportProgressSchema,
  ExportResultSchema,
  ServerMessageSchema,
} from "./protocol.ts";

/**
 * A page whose protocol number the server does not speak. The mismatch carries
 * both numbers (D1), because the client is the only one that can name its own.
 */
export class PageVersionMismatch extends Schema.TaggedError<
  PageVersionMismatch,
  { readonly brand: unique symbol }
>()("PageVersionMismatch", {
  clientVersion: Schema.Finite,
  serverVersion: Schema.Finite,
}) {
  get message(): string {
    return `protocol version mismatch: client ${this.clientVersion}, server ${this.serverVersion}`;
  }
}

/** A link the page could not follow, kept as the value it refused. */
export class LinkRejected extends Schema.TaggedError<
  LinkRejected,
  { readonly brand: unique symbol }
>()("LinkRejected", {
  href: Schema.String,
}) {
  get message(): string {
    return `the link is outside every served root: ${this.href}`;
  }
}

/** The page's frame stream: the server's own wire, one element per frame. */
export const Document = Rpc.make("document", {
  payload: {
    protocolVersion: Schema.Finite,
  },
  success: ServerMessageSchema,
  error: PageVersionMismatch,
  stream: true,
});

/** The export conversation: progress frames, then one written element. */
export const ExportDocument = Rpc.make("exportDocument", {
  payload: {
    format: Schema.Literals(EXPORT_FORMATS),
    /** The page's resolved code slots; an older page omits both. */
    codeThemeLight: Schema.NullOr(Schema.String),
    codeThemeDark: Schema.NullOr(Schema.String),
  },
  // A request streams its bar and its answer, never a document frame.
  success: Schema.Union([ExportProgressSchema, ExportResultSchema]),
  // The page's own error frame is the failure shape, as today's wire prints it.
  error: ErrorMessageSchema,
  stream: true,
});

/**
 * The one content action that leaves the page. Unary, because a followed link
 * either opened or it did not, and the page needs no progress for it.
 */
export const FollowLink = Rpc.make("followLink", {
  payload: {
    href: Schema.String,
  },
  error: LinkRejected,
});

export const PageRpc = RpcGroup.make(Document, ExportDocument, FollowLink);
