// @effect-diagnostics schemaNumber:off
// @effect-diagnostics schemaStructWithTag:off
import { Result, Schema } from "effect";

// The exporter's own stage list, so the page wire and the editor wire name the
// same seven stages instead of keeping a second list (grilled 68).
import { EXPORT_STAGES } from "./editor-protocol.ts";
import { BlockIdSchema, BlockKindSchema, LineRangeSchema } from "./model.ts";

export type { BlockId, BlockKind, LineRange } from "./model.ts";
export { EXPORT_STAGES } from "./editor-protocol.ts";
export type { ExportStage } from "./editor-protocol.ts";

/** The closed format pair the page offers and the server builds. */
export const EXPORT_FORMATS = ["pdf", "html"] as const;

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

export const ErrorMessageSchema = Schema.TaggedStruct("error", {
  stage: Schema.String,
  message: Schema.String,
  // The exporter's own stage, on a page export failure only; absent elsewhere.
  failureStage: Schema.optionalKey(Schema.String),
});

/** Server-to-page only. Field order is pinned by the committed golden frames. */
export const SessionSchema = Schema.Struct({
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
  // The configured `export.format`, so the sheet opens on the CLI's default.
  exportFormat: Schema.optionalKey(Schema.Literals(EXPORT_FORMATS)),
  // False for a buffer with no path: the destination cannot be derived.
  canExport: Schema.optionalKey(Schema.Boolean),
  // The configured per-scheme page defaults; absent and null both mean "use the
  // shipped default". Additive at version 1, listed in protocol.test.ts.
  pageThemeLight: Schema.NullOr(Schema.String).pipe(Schema.optionalKey),
  pageThemeDark: Schema.NullOr(Schema.String).pipe(Schema.optionalKey),
  // The configured per-scheme code defaults; absent and null both mean "use the
  // shipped sheet". Additive at version 1, listed in protocol.test.ts.
  codeThemeLight: Schema.NullOr(Schema.String).pipe(Schema.optionalKey),
  codeThemeDark: Schema.NullOr(Schema.String).pipe(Schema.optionalKey),
  // The configured diagnostics verbosity; absent means the declared default.
  // Additive at version 1, listed in protocol.test.ts.
  diagnostics: Schema.optionalKey(Schema.Literals(["off", "summary", "full"])),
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

// The page's export conversation. One request at a time per connection, and the
// requesting connection is the address: no job id crosses.
const ExportSchema = Schema.Struct({
  _tag: Schema.Literal("export"),
  format: Schema.Literals(EXPORT_FORMATS),
  // The page's resolved code slots; absent from an older page, which keeps the
  // envelope's value. Additive at version 1, listed in protocol.test.ts's
  // CLIENT_ADDITIVE.
  codeThemeLight: Schema.NullOr(Schema.String).pipe(Schema.optionalKey),
  codeThemeDark: Schema.NullOr(Schema.String).pipe(Schema.optionalKey),
});

const ExportCancelSchema = Schema.Struct({ _tag: Schema.Literal("exportCancel") });

export const ExportProgressSchema = Schema.Struct({
  _tag: Schema.Literal("exportProgress"),
  stage: Schema.Literals(EXPORT_STAGES),
  fraction: Schema.Number,
});

// The destination's base name only: the page never learns a path.
export const ExportResultSchema = Schema.Struct({
  _tag: Schema.Literal("exportResult"),
  outcome: Schema.Literals(["written", "cancelled"]),
  fileName: Schema.String,
  format: Schema.Literals(EXPORT_FORMATS),
});

export const ServerMessageSchema = Schema.Union([
  ReadySchema,
  SnapshotSchema,
  PatchSchema,
  ErrorMessageSchema,
  SessionSchema,
  CursorSchema,
  ExportProgressSchema,
  ExportResultSchema,
]);

export const ClientMessageSchema = Schema.Union([
  HelloSchema,
  AckSchema,
  RequestSnapshotSchema,
  LinkSchema,
  ExportSchema,
  ExportCancelSchema,
]);

export type ServerMessage = typeof ServerMessageSchema.Type;
export type ClientMessage = typeof ClientMessageSchema.Type;
export type ReadyMessage = typeof ReadySchema.Type;
export type SnapshotMessage = typeof SnapshotSchema.Type;
export type PatchMessage = typeof PatchSchema.Type;
export type ErrorMessage = typeof ErrorMessageSchema.Type;
export type SessionMessage = typeof SessionSchema.Type;
export type CursorMessage = typeof CursorSchema.Type;
export type LinkMessage = typeof LinkSchema.Type;
export type PageExportRequestMessage = typeof ExportSchema.Type;
export type PageExportCancelMessage = typeof ExportCancelSchema.Type;
export type PageExportProgressMessage = typeof ExportProgressSchema.Type;
export type PageExportResultMessage = typeof ExportResultSchema.Type;
export type DocumentUpdate = SnapshotMessage | PatchMessage;

// Re-exported so the page prints the same sentences as the server (C6).
export { DIAGRAM_FAILURES, sentenceFor } from "./diagram/failures.ts";
export type { DiagramFailure } from "./diagram/failures.ts";
export { FAMILY_TABLE } from "./diagram/families.ts";
export type { Coverage, Family } from "./diagram/families.ts";

// The same wording for mention diagnostics, so every surface prints one sentence.
export {
  DIAGNOSTIC_REASONS,
  MENTION_ATTR_KIND,
  MENTION_ATTR_KNOWN,
  MENTION_ATTR_REASON,
  MENTION_ATTR_SOURCE,
  diagnosticLines,
  reasonPhrase,
  reasonScope,
} from "./mention/reasons.ts";
export type { DiagnosticReason, DiagnosticsLevel, ReasonScope } from "./mention/reasons.ts";
export { EMPTY_MENTION_DIAGNOSTICS } from "./mention/diagnostics.ts";
export type { MentionDiagnostics } from "./mention/diagnostics.ts";

const serverMessageJson = Schema.fromJsonString(ServerMessageSchema);
const clientMessageJson = Schema.fromJsonString(ClientMessageSchema);

/**
 * A protocol message as JSON text. The codec is pure by design: a value that
 * does not encode is a defect here, so the named `SchemaError` is thrown rather
 * than awaiting a runtime that never exists at this boundary.
 */
const encodeServer = Schema.encodeResult(serverMessageJson);
const encodeClient = Schema.encodeResult(clientMessageJson);

export const encodeServerMessage = (message: ServerMessage): string =>
  Result.getOrThrow(encodeServer(message));

export const decodeServerMessage = Schema.decodeUnknownResult(serverMessageJson);
export const encodeClientMessage = (message: ClientMessage): string =>
  Result.getOrThrow(encodeClient(message));
export const decodeClientMessage = Schema.decodeUnknownResult(clientMessageJson);
