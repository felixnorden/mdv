import { describe, expect, it } from "vitest";

import {
  answersTo,
  CaptureMismatch,
  initialEnvelopes,
  patchEnvelopes,
  type EnvelopeCapture,
} from "./replay.ts";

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
  it("refuses a capture from another protocol version and opens nothing", () => {
    expect(() => initialEnvelopes(envelopes, 2)).toThrow(CaptureMismatch);
  });

  it("separates the recorded envelopes by the messages their chunks carry", () => {
    expect(initialEnvelopes(envelopes, 1)).toEqual(envelopes.envelopes.slice(0, 2));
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
        if (message.includes('"tag":"document"')) sent.push(...initialEnvelopes(envelopes, 1));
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
