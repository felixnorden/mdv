import { describe, expect, it } from "vitest";

import {
  answersTo,
  CaptureMismatch,
  initialEnvelopes,
  initialFrames,
  patchEnvelopes,
  patchFrames,
  replayFrames,
  type EnvelopeCapture,
  type FrameCapture,
} from "./replay.ts";

const capture: FrameCapture = {
  protocolVersion: 1,
  kind: "frames",
  frames: [
    '{"_tag":"ready","protocolVersion":1}',
    '{"_tag":"snapshot","seq":1}',
    '{"_tag":"patch","seq":2}',
  ],
};

const envelopes: EnvelopeCapture = {
  protocolVersion: 1,
  kind: "envelopes",
  envelopes: [
    '{"_tag":"Chunk","requestId":0,"values":[{"_tag":"ready","protocolVersion":1}]}',
    '{"_tag":"Chunk","requestId":0,"values":[{"_tag":"snapshot","seq":1}]}',
    '{"_tag":"Chunk","requestId":0,"values":[{"_tag":"patch","seq":2}]}',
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

  it("separates the recorded envelopes by the messages their chunks carry", () => {
    expect(initialEnvelopes(envelopes)).toEqual(envelopes.envelopes.slice(0, 2));
    expect(patchEnvelopes(envelopes)).toEqual(envelopes.envelopes.slice(2));
  });

  it("answers a Ping with a Pong and a Request with an Ack", () => {
    expect(answersTo('{"_tag":"Ping"}')).toEqual(['{"_tag":"Pong"}']);
    expect(answersTo('{"_tag":"Request","id":7,"tag":"document","payload":{}}')).toEqual([
      '{"_tag":"Ack","requestId":7}',
    ]);
    // A client's own acknowledgement and end ask for nothing.
    expect(answersTo('{"_tag":"Ack","requestId":7}')).toEqual([]);
    expect(answersTo('{"_tag":"Eof"}')).toEqual([]);
  });

  it("replays the recorded envelopes in order after the request opens them", () => {
    const socket = (client: readonly string[]) => {
      const sent: string[] = [];
      const serve = (message: string): void => {
        for (const answer of answersTo(message)) sent.push(answer);
        if (message.includes('"tag":"document"')) sent.push(...initialEnvelopes(envelopes));
      };
      for (const message of client) serve(message);
      return sent;
    };

    // The ack answers the request, and the recorded envelopes follow in order,
    // byte for byte: no response envelope is built here.
    expect(socket(['{"_tag":"Request","id":0,"tag":"document","payload":{}}'])).toEqual([
      '{"_tag":"Ack","requestId":0}',
      ...envelopes.envelopes.slice(0, 2),
    ]);
  });
});
