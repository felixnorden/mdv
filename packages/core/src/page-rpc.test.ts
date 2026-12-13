// @effect-diagnostics unstableApiUsage:off
// `RpcSchema.isStreamSchema` is the check under test: the member's shape is the evidence.
import { Result, Schema } from "effect";
import { isStreamSchema } from "effect/rpc/RpcSchema";
import { describe, expect, it } from "vitest";

import {
  Document,
  ExportDocument,
  FollowLink,
  LinkRejected,
  PageVersionMismatch,
} from "./page-rpc.ts";
import { PROTOCOL_VERSION, type ServerMessage } from "./protocol.ts";

const roundTrip = <A, I>(schema: Schema.Codec<A, I>, value: A): A => {
  const encoded = Result.getOrThrow(Schema.encodeResult(schema)(value));
  return Result.getOrThrow(Schema.decodeResult(schema)(encoded));
};

describe("PageRpc", () => {
  it("round trips one payload per member", () => {
    expect(roundTrip(Document.payloadSchema, { protocolVersion: PROTOCOL_VERSION })).toEqual({
      protocolVersion: PROTOCOL_VERSION,
    });
    expect(
      roundTrip(ExportDocument.payloadSchema, {
        format: "pdf",
        codeThemeLight: "mdv-light",
        codeThemeDark: null,
      }),
    ).toEqual({ format: "pdf", codeThemeLight: "mdv-light", codeThemeDark: null });
    expect(roundTrip(FollowLink.payloadSchema, { href: "./notes.md" })).toEqual({
      href: "./notes.md",
    });
  });

  it("the document member streams the page's own ServerMessage union", () => {
    const message: ServerMessage = {
      _tag: "ready",
      protocolVersion: PROTOCOL_VERSION,
      title: null,
      fileName: "notes.md",
    };
    const success = Document.successSchema;
    if (!isStreamSchema(success)) throw new Error("the document member must stream");
    expect(roundTrip(success.success, message)).toEqual(message);
  });

  it("a version mismatch carries both numbers", () => {
    const mismatch = PageVersionMismatch.make({
      clientVersion: PROTOCOL_VERSION + 1,
      serverVersion: PROTOCOL_VERSION,
    });
    const decoded = roundTrip(PageVersionMismatch, mismatch);
    expect(decoded).toBeInstanceOf(PageVersionMismatch);
    expect(decoded.clientVersion).toBe(PROTOCOL_VERSION + 1);
    expect(decoded.serverVersion).toBe(PROTOCOL_VERSION);
  });

  it("a rejected link carries the href it refused", () => {
    const rejected = roundTrip(LinkRejected, LinkRejected.make({ href: "../../etc/passwd" }));
    expect(rejected).toBeInstanceOf(LinkRejected);
    expect(rejected.href).toBe("../../etc/passwd");
  });
});
