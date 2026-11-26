// @effect-diagnostics schemaNumber:off
// @effect-diagnostics schemaStructWithTag:off
import { Schema } from "effect";

import { BlockIdSchema, BlockKindSchema, LineRangeSchema } from "./model.ts";

export type { BlockId, BlockKind, LineRange } from "./model.ts";

/** One version, written before v1 ships. The golden frames pin it. */
export const PROTOCOL_VERSION = 1;

/**
 * A block on the wire. `hast` crosses as an unknown envelope field: the server
 * never re-validates a tree it just built, and the page guards it on arrival.
 */
export const DiagramPayloadSchema = Schema.Struct({
  family: Schema.String,
  syntax: Schema.String,
  source: Schema.String,
  translated: Schema.String,
  // A translated line to its fence line; absent when the source is already Mermaid.
  lines: Schema.Number.pipe(Schema.Array, Schema.optionalKey),
  coverage: Schema.Literals(["covered", "undrawn", "uncovered"]),
});
export type DiagramPayload = typeof DiagramPayloadSchema.Type;

export const WireBlockSchema = Schema.Struct({
  id: BlockIdSchema,
  hash: Schema.String,
  kind: BlockKindSchema,
  // Snapshot-scoped: a patch does not refresh unchanged ranges.
  range: LineRangeSchema,
  hast: Schema.Unknown,
  // Optional so the thirteen earlier kinds decode unchanged (D18).
  diagram: Schema.optionalKey(DiagramPayloadSchema),
});
export type WireBlock = typeof WireBlockSchema.Type;

const ReadySchema = Schema.Struct({
  _tag: Schema.Literal("ready"),
  protocolVersion: Schema.Number,
  title: Schema.NullOr(Schema.String),
  // The display basename comes from the app, the only layer that sees a path.
  fileName: Schema.String,
});

const SnapshotSchema = Schema.Struct({
  _tag: Schema.Literal("snapshot"),
  seq: Schema.Number,
  title: Schema.NullOr(Schema.String),
  blocks: Schema.Array(WireBlockSchema),
});

const PatchSchema = Schema.Struct({
  _tag: Schema.Literal("patch"),
  seq: Schema.Number,
  title: Schema.NullOr(Schema.String),
  // Sent only when the id sequence changed: insert, delete, or reorder.
  order: BlockIdSchema.pipe(Schema.Array, Schema.optionalKey),
  upserts: Schema.Array(WireBlockSchema),
  removed: Schema.Array(BlockIdSchema),
});

const ErrorSchema = Schema.Struct({
  _tag: Schema.Literal("error"),
  stage: Schema.String,
  message: Schema.String,
});

/** Server-to-page only. Field order is pinned by the committed golden frames. */
const SessionSchema = Schema.Struct({
  _tag: Schema.Literal("session"),
  // The live name: the session member supersedes `ready`'s value.
  fileName: Schema.String,
  title: Schema.NullOr(Schema.String),
  showFileName: Schema.Boolean,
  width: Schema.String,
  fontSize: Schema.String,
  markdownCss: Schema.NullOr(Schema.String),
  codeCss: Schema.NullOr(Schema.String),
  scrollMode: Schema.Literals(["middle", "top", "relative"]),
  smoothScroll: Schema.Boolean,
  themeMode: Schema.Literals(["system", "light", "dark"]),
});

/** Server-to-page only. `seq` is the document seq the cursor resolved against. */
const CursorSchema = Schema.Struct({
  _tag: Schema.Literal("cursor"),
  blockId: BlockIdSchema,
  line: Schema.Number,
  fraction: Schema.Number,
  seq: Schema.Number,
});

const HelloSchema = Schema.Struct({
  _tag: Schema.Literal("hello"),
  protocolVersion: Schema.Number,
});

const AckSchema = Schema.Struct({ _tag: Schema.Literal("ack") });

const RequestSnapshotSchema = Schema.Struct({ _tag: Schema.Literal("requestSnapshot") });

// The route the page's mapping rule produced; no path, no line, no options.
// Additive at version 1, listed in protocol.test.ts's PAGE_ADDITIVE.
const LinkSchema = Schema.Struct({
  _tag: Schema.Literal("link"),
  href: Schema.String,
});

export const ServerMessageSchema = Schema.Union([
  ReadySchema,
  SnapshotSchema,
  PatchSchema,
  ErrorSchema,
  SessionSchema,
  CursorSchema,
]);

export const ClientMessageSchema = Schema.Union([
  HelloSchema,
  AckSchema,
  RequestSnapshotSchema,
  LinkSchema,
]);

export type ServerMessage = typeof ServerMessageSchema.Type;
export type ClientMessage = typeof ClientMessageSchema.Type;
export type ReadyMessage = typeof ReadySchema.Type;
export type SnapshotMessage = typeof SnapshotSchema.Type;
export type PatchMessage = typeof PatchSchema.Type;
export type ErrorMessage = typeof ErrorSchema.Type;
export type SessionMessage = typeof SessionSchema.Type;
export type CursorMessage = typeof CursorSchema.Type;
export type LinkMessage = typeof LinkSchema.Type;
export type DocumentUpdate = SnapshotMessage | PatchMessage;

// Re-exported so the page prints the same sentences as the server (C6).
export { DIAGRAM_FAILURES, sentenceFor } from "./diagram/failures.ts";
export type { DiagramFailure } from "./diagram/failures.ts";
export { FAMILY_TABLE } from "./diagram/families.ts";
export type { Coverage, Family } from "./diagram/families.ts";

const serverMessageJson = Schema.fromJsonString(ServerMessageSchema);
const clientMessageJson = Schema.fromJsonString(ClientMessageSchema);

export const encodeServerMessage = Schema.encodeSync(serverMessageJson);
export const decodeServerMessage = Schema.decodeUnknownResult(serverMessageJson);
export const encodeClientMessage = Schema.encodeSync(clientMessageJson);
export const decodeClientMessage = Schema.decodeUnknownResult(clientMessageJson);
