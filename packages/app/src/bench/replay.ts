// The replay seam: envelopes are captured from the real server once and replayed
// at the transport layer, so the page carries no test scaffolding.
import { Schema } from "effect";

/** One whole server envelope, as the page's `/rpc` route writes it. */
export type EnvelopeCapture = {
  readonly protocolVersion: number;
  readonly kind: "envelopes";
  readonly envelopes: readonly string[];
};

/** A capture that cannot be replayed: the tag keeps it distinct in a failure channel. */
export class CaptureMismatch extends Schema.TaggedError<
  CaptureMismatch,
  { readonly brand: unique symbol }
>()("CaptureMismatch", { message: Schema.String }) {}

const parsedMessage = (message: string): { readonly _tag?: unknown } | null => {
  try {
    const parsed: unknown = JSON.parse(message);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
};

const assertVersion = (capture: EnvelopeCapture, expectedVersion: number): void => {
  if (capture.protocolVersion !== expectedVersion) {
    throw CaptureMismatch.make({
      message: `capture is protocol ${capture.protocolVersion}, runtime expects ${expectedVersion}`,
    });
  }
};

/** The messages one `Chunk` envelope carries, or none for any other envelope. */
const chunkValues = (envelope: string): readonly { readonly _tag?: unknown }[] => {
  const parsed = parsedMessage(envelope);
  if (parsed === null || parsed._tag !== "Chunk") return [];
  const values = Reflect.get(parsed, "values");
  return Array.isArray(values) ? values.filter((value) => typeof value === "object") : [];
};

const carriesTag = (envelope: string, tag: string): boolean =>
  chunkValues(envelope).some((value) => value._tag === tag);

/**
 * The recorded envelopes a page opens with: the ready, the session and the
 * snapshot, plus any terminal envelope. Patch envelopes wait for the window.
 */
export const initialEnvelopes = (
  capture: EnvelopeCapture,
  expectedVersion: number,
): readonly string[] => {
  assertVersion(capture, expectedVersion);
  return capture.envelopes.filter((envelope) => !carriesTag(envelope, "patch"));
};

/** Patch envelopes, replayed after the first paint so latency is measured. */
export const patchEnvelopes = (capture: EnvelopeCapture): readonly string[] =>
  capture.envelopes.filter((envelope) => carriesTag(envelope, "patch"));

/**
 * The envelopes a fake `/rpc` answers one client message with. A `Ping` keeps
 * the connection's own timer quiet, and a `Request` opens the response stream;
 * the recorded envelopes follow. Nothing a client sends is replayed, and no
 * response envelope is hand-encoded.
 */
export const answersTo = (message: string): readonly string[] => {
  const parsed = parsedMessage(message);
  if (parsed === null) return [];
  if (parsed._tag === "Ping") return [JSON.stringify({ _tag: "Pong" })];
  if (parsed._tag === "Request") {
    const id = Reflect.get(parsed, "id");
    return [JSON.stringify({ _tag: "Ack", requestId: id })];
  }
  // An `Ack`, an `Interrupt` or an `Eof` asks for no answer of its own.
  return [];
};
