// The replay seam: frames are captured from the real server once and replayed to
// each arm at the transport layer, so neither app carries test scaffolding.
export type Capture = {
  readonly protocolVersion: number;
  readonly frames: readonly string[];
};

export class CaptureMismatch extends Error {
  constructor(detail: string) {
    super(`capture refused: ${detail}`);
    this.name = "CaptureMismatch";
  }
}

const tagOf = (frame: string): string | null => {
  try {
    const parsed = JSON.parse(frame) as { _tag?: unknown };
    return typeof parsed._tag === "string" ? parsed._tag : null;
  } catch {
    return null;
  }
};

/** Send every captured frame, in order, byte for byte, once the protocol matches. */
export const replayFrames = (
  capture: Capture,
  expectedVersion: number,
  sink: { send(frame: string): void },
): void => {
  if (capture.protocolVersion !== expectedVersion) {
    throw new CaptureMismatch(
      `capture is protocol ${capture.protocolVersion}, runtime expects ${expectedVersion}`,
    );
  }
  for (const frame of capture.frames) sink.send(frame);
};

/** Snapshot-bearing frames and the rest: the first paint comes from these. */
export const initialFrames = (capture: Capture): readonly string[] =>
  capture.frames.filter((frame) => tagOf(frame) !== "patch");

/** Patch frames, replayed after the first paint so latency is measured. */
export const patchFrames = (capture: Capture): readonly string[] =>
  capture.frames.filter((frame) => tagOf(frame) === "patch");
