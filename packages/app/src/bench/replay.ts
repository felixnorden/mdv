// The replay seam: frames are captured from the real server once and replayed to
// each arm at the transport layer, so neither app carries test scaffolding.
/** One whole server frame, as today's `/ws` route writes it. */
export type FrameCapture = {
  readonly protocolVersion: number;
  readonly kind: "frames";
  readonly frames: readonly string[];
};

/** One whole server envelope, as the page's `/rpc` route writes it. */
export type EnvelopeCapture = {
  readonly protocolVersion: number;
  readonly kind: "envelopes";
  readonly envelopes: readonly string[];
};

/** The ported arm speaks envelopes; today's page speaks frames. */
export type Capture = FrameCapture | EnvelopeCapture;

export class CaptureMismatch extends Error {
  constructor(detail: string) {
    super(`capture refused: ${detail}`);
    this.name = "CaptureMismatch";
  }
}

const parsedFrame = (frame: string): { readonly _tag?: unknown } | null => {
  try {
    const parsed: unknown = JSON.parse(frame);
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
};

const tagOf = (frame: string): string | null => {
  const parsed = parsedFrame(frame);
  return typeof parsed?._tag === "string" ? parsed._tag : null;
};

const assertVersion = (capture: Capture, expectedVersion: number): void => {
  if (capture.protocolVersion !== expectedVersion) {
    throw new CaptureMismatch(
      `capture is protocol ${capture.protocolVersion}, runtime expects ${expectedVersion}`,
    );
  }
};

/** Send every captured frame, in order, byte for byte, once the protocol matches. */
export const replayFrames = (
  capture: FrameCapture,
  expectedVersion: number,
  sink: { send(frame: string): void },
): void => {
  assertVersion(capture, expectedVersion);
  for (const frame of capture.frames) sink.send(frame);
};

/** Snapshot-bearing frames and the rest: the first paint comes from these. */
export const initialFrames = (capture: FrameCapture): readonly string[] =>
  capture.frames.filter((frame) => tagOf(frame) !== "patch");

/** Patch frames, replayed after the first paint so latency is measured. */
export const patchFrames = (capture: FrameCapture): readonly string[] =>
  capture.frames.filter((frame) => tagOf(frame) === "patch");

/** The messages one `Chunk` envelope carries, or none for any other envelope. */
const chunkValues = (envelope: string): readonly { readonly _tag?: unknown }[] => {
  const parsed = parsedFrame(envelope);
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
export const initialEnvelopes = (capture: EnvelopeCapture): readonly string[] =>
  capture.envelopes.filter((envelope) => !carriesTag(envelope, "patch"));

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
  const parsed = parsedFrame(message);
  if (parsed === null) return [];
  if (parsed._tag === "Ping") return [JSON.stringify({ _tag: "Pong" })];
  if (parsed._tag === "Request") {
    const id = Reflect.get(parsed, "id");
    return [JSON.stringify({ _tag: "Ack", requestId: id })];
  }
  // An `Ack`, an `Interrupt` or an `Eof` asks for no answer of its own.
  return [];
};
