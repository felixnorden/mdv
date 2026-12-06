import { describe, expect, it } from "vitest";

import {
  CaptureMismatch,
  initialFrames,
  patchFrames,
  replayFrames,
  type Capture,
} from "./replay.ts";

const capture: Capture = {
  protocolVersion: 1,
  frames: [
    '{"_tag":"ready","protocolVersion":1}',
    '{"_tag":"snapshot","seq":1}',
    '{"_tag":"patch","seq":2}',
  ],
};

describe("replay", () => {
  it("sends every captured frame in order, byte for byte", () => {
    const sent: string[] = [];
    replayFrames(capture, 1, { send: (frame) => sent.push(frame) });
    expect(sent).toEqual([...capture.frames]);
  });

  it("refuses a capture from another protocol version and sends nothing", () => {
    const sent: string[] = [];
    expect(() => replayFrames(capture, 2, { send: (frame) => sent.push(frame) })).toThrow(
      CaptureMismatch,
    );
    expect(sent).toEqual([]);
  });

  it("separates the snapshot-bearing frames from the patches", () => {
    expect(initialFrames(capture)).toHaveLength(2);
    expect(patchFrames(capture)).toHaveLength(1);
    expect(patchFrames(capture)[0]).toContain('"patch"');
  });
});
