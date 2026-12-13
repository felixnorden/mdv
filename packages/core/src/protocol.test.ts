import {
  Array as Arr,
  Option,
  Record as Rec,
  Result,
  Schema,
  SchemaAST,
  String as Str,
} from "effect";
import { describe, expect, it } from "vitest";

import {
  ClientMessageSchema,
  PROTOCOL_VERSION,
  ServerMessageSchema,
  WireBlockSchema,
  decodeClientMessage,
  decodeServerMessage,
  encodeClientMessage,
  ErrorMessageSchema,
  encodeServerMessage,
  type ClientMessage,
  type ServerMessage,
  type WireBlock,
} from "./protocol.ts";
import { additiveViolations, type WireShape } from "./protocol-baseline.ts";

const block: WireBlock = {
  id: "b1" as WireBlock["id"],
  hash: "0123456789abcdef",
  kind: "paragraph",
  range: { startLine: 1, endLine: 1 },
  hast: [{ type: "text", value: "hi" }],
};

const serverFixtures: Record<string, ServerMessage> = {
  ready: {
    _tag: "ready",
    protocolVersion: PROTOCOL_VERSION,
    title: "Kitchen Sink",
    fileName: "kitchen-sink.md",
  },
  snapshot: { _tag: "snapshot", seq: 1, title: "Kitchen Sink", blocks: [block] },
  patchWithOrder: {
    _tag: "patch",
    seq: 2,
    title: "Kitchen Sink",
    order: ["b1" as WireBlock["id"], "b2" as WireBlock["id"]],
    upserts: [block],
    removed: ["b3" as WireBlock["id"]],
  },
  patchWithoutOrder: {
    _tag: "patch",
    seq: 2,
    title: "Kitchen Sink",
    upserts: [block],
    removed: [],
  },
  error: { _tag: "error", stage: "protocol", message: "bad frame" },
  session: {
    _tag: "session",
    fileName: "kitchen-sink.md",
    title: "Kitchen Sink",
    showFileName: true,
    width: "900px",
    fontSize: "16px",
    markdownCss: null,
    codeCss: null,
    scrollMode: "middle",
    smoothScroll: true,
    themeMode: "system",
    exportFormat: "html",
    canExport: true,
    pageThemeLight: "catppuccin-latte",
    pageThemeDark: null,
    codeThemeLight: "github-light-high-contrast",
    codeThemeDark: "catppuccin-mocha",
  },
  cursor: {
    _tag: "cursor",
    blockId: "b1" as WireBlock["id"],
    line: 7,
    fraction: 0.5,
    seq: 3,
  },
  exportProgress: { _tag: "exportProgress", stage: "print", fraction: 0.5 },
  exportResult: {
    _tag: "exportResult",
    outcome: "written",
    fileName: "kitchen-sink.pdf",
    format: "pdf",
  },
};

const clientFixtures: Record<string, ClientMessage> = {
  hello: { _tag: "hello", protocolVersion: PROTOCOL_VERSION },
  ack: { _tag: "ack" },
  requestSnapshot: { _tag: "requestSnapshot" },
  link: { _tag: "link", href: "/local/doc.md" },
  export: { _tag: "export", format: "html" },
  exportCancel: { _tag: "exportCancel" },
};

const GOLDEN = {
  ready: `{"_tag":"ready","protocolVersion":1,"title":"Kitchen Sink","fileName":"kitchen-sink.md"}`,
  snapshot: `{"_tag":"snapshot","seq":1,"title":"Kitchen Sink","blocks":[{"id":"b1","hash":"0123456789abcdef","kind":"paragraph","range":{"startLine":1,"endLine":1},"hast":[{"type":"text","value":"hi"}]}]}`,
  patchWithOrder: `{"_tag":"patch","seq":2,"title":"Kitchen Sink","order":["b1","b2"],"upserts":[{"id":"b1","hash":"0123456789abcdef","kind":"paragraph","range":{"startLine":1,"endLine":1},"hast":[{"type":"text","value":"hi"}]}],"removed":["b3"]}`,
  patchWithoutOrder: `{"_tag":"patch","seq":2,"title":"Kitchen Sink","upserts":[{"id":"b1","hash":"0123456789abcdef","kind":"paragraph","range":{"startLine":1,"endLine":1},"hast":[{"type":"text","value":"hi"}]}],"removed":[]}`,
  error: `{"_tag":"error","stage":"protocol","message":"bad frame"}`,
  hello: `{"_tag":"hello","protocolVersion":1}`,
  ack: `{"_tag":"ack"}`,
  requestSnapshot: `{"_tag":"requestSnapshot"}`,
  session: `{"_tag":"session","fileName":"kitchen-sink.md","title":"Kitchen Sink","showFileName":true,"width":"900px","fontSize":"16px","markdownCss":null,"codeCss":null,"scrollMode":"middle","smoothScroll":true,"themeMode":"system","exportFormat":"html","canExport":true,"pageThemeLight":"catppuccin-latte","pageThemeDark":null,"codeThemeLight":"github-light-high-contrast","codeThemeDark":"catppuccin-mocha"}`,
  cursor: `{"_tag":"cursor","blockId":"b1","line":7,"fraction":0.5,"seq":3}`,
  link: `{"_tag":"link","href":"/local/doc.md"}`,
  export: `{"_tag":"export","format":"html"}`,
  exportCancel: `{"_tag":"exportCancel"}`,
  exportProgress: `{"_tag":"exportProgress","stage":"print","fraction":0.5}`,
  exportResult: `{"_tag":"exportResult","outcome":"written","fileName":"kitchen-sink.pdf","format":"pdf"}`,
} as const;

/** The `session` golden before this wire move: the one string the slice moves. */
const SESSION_GOLDEN_BEFORE = `{"_tag":"session","fileName":"kitchen-sink.md","title":"Kitchen Sink","showFileName":true,"width":"900px","fontSize":"16px","markdownCss":null,"codeCss":null,"scrollMode":"middle","smoothScroll":true,"themeMode":"system","exportFormat":"html","canExport":true,"pageThemeLight":"catppuccin-latte","pageThemeDark":null}`;

const decodeServer = (frame: string): ServerMessage => {
  const result = decodeServerMessage(frame);
  if (!Result.isSuccess(result)) throw new Error("expected a server message");
  return result.success;
};

const decodeClient = (frame: string): ClientMessage => {
  const result = decodeClientMessage(frame);
  if (!Result.isSuccess(result)) throw new Error("expected a client message");
  return result.success;
};

describe("protocol", () => {
  for (const [name, message] of Rec.toEntries(serverFixtures)) {
    it(`round-trips ${name}`, () => {
      expect(decodeServer(encodeServerMessage(message))).toEqual(message);
    });
  }

  it("builds the error message from its tagged schema", () => {
    const message = ErrorMessageSchema.make({
      stage: "render",
      message: "boom",
      failureStage: "write",
    });

    expect(message).toEqual({
      _tag: "error",
      stage: "render",
      message: "boom",
      failureStage: "write",
    });
    expect(decodeServer(encodeServerMessage(message))).toEqual(message);
  });

  for (const [name, message] of Rec.toEntries(clientFixtures)) {
    it(`round-trips ${name}`, () => {
      expect(decodeClient(encodeClientMessage(message))).toEqual(message);
    });
  }

  it("rejects an unknown tag with a Result failure", () => {
    const result = decodeServerMessage(`{"_tag":"nope"}`);

    expect(Result.isFailure(result)).toBe(true);
  });

  it("pins a golden encoded frame per message", () => {
    expect(encodeServerMessage(serverFixtures.ready)).toBe(GOLDEN.ready);
    expect(encodeServerMessage(serverFixtures.snapshot)).toBe(GOLDEN.snapshot);
    expect(encodeServerMessage(serverFixtures.patchWithOrder)).toBe(GOLDEN.patchWithOrder);
    expect(encodeServerMessage(serverFixtures.patchWithoutOrder)).toBe(GOLDEN.patchWithoutOrder);
    expect(encodeServerMessage(serverFixtures.error)).toBe(GOLDEN.error);
    expect(encodeClientMessage(clientFixtures.hello)).toBe(GOLDEN.hello);
    expect(encodeClientMessage(clientFixtures.ack)).toBe(GOLDEN.ack);
    expect(encodeClientMessage(clientFixtures.requestSnapshot)).toBe(GOLDEN.requestSnapshot);
    expect(encodeServerMessage(serverFixtures.session)).toBe(GOLDEN.session);
    expect(encodeServerMessage(serverFixtures.cursor)).toBe(GOLDEN.cursor);
    expect(encodeClientMessage(clientFixtures.link)).toBe(GOLDEN.link);
    expect(encodeClientMessage(clientFixtures.export)).toBe(GOLDEN.export);
    expect(encodeClientMessage(clientFixtures.exportCancel)).toBe(GOLDEN.exportCancel);
    expect(encodeServerMessage(serverFixtures.exportProgress)).toBe(GOLDEN.exportProgress);
    expect(encodeServerMessage(serverFixtures.exportResult)).toBe(GOLDEN.exportResult);
  });

  it("keeps page export progress off the client direction", () => {
    const result = decodeClientMessage(GOLDEN.exportProgress);

    expect(Result.isFailure(result)).toBe(true);
  });

  it("carries the configured export format and whether the page may export", () => {
    expect(decodeServer(encodeServerMessage(serverFixtures.session))).toEqual(
      serverFixtures.session,
    );

    const { exportFormat: _format, canExport: _allowed, ...withoutMembers } = serverFixtures;
    expect(decodeServer(encodeServerMessage(withoutMembers.session))).toEqual(
      withoutMembers.session,
    );
  });

  it("moves exactly one golden string, and moves it by the four appearance members", () => {
    const moved = GOLDEN.session;

    expect(SESSION_GOLDEN_BEFORE).not.toBe(moved);
    expect(Str.slice(moved, 0, SESSION_GOLDEN_BEFORE.length - 1)).toBe(
      Str.slice(SESSION_GOLDEN_BEFORE, 0, -1),
    );
    expect(
      Str.endsWith(
        moved,
        `,"codeThemeLight":"github-light-high-contrast","codeThemeDark":"catppuccin-mocha"}`,
      ),
    ).toBe(true);
  });

  it("carries the two configured code defaults as optional members", () => {
    const { codeThemeLight: _light, codeThemeDark: _dark, ...withoutMembers } = serverFixtures;

    expect(decodeServer(encodeServerMessage(serverFixtures.session))).toEqual(
      serverFixtures.session,
    );
    expect(decodeServer(encodeServerMessage(withoutMembers.session))).toEqual(
      withoutMembers.session,
    );
  });

  it("carries the two configured page defaults as optional members", () => {
    const { pageThemeLight: _light, pageThemeDark: _dark, ...withoutMembers } = serverFixtures;

    expect(decodeServer(encodeServerMessage(serverFixtures.session))).toEqual(
      serverFixtures.session,
    );
    expect(decodeServer(encodeServerMessage(withoutMembers.session))).toEqual(
      withoutMembers.session,
    );
    expect("pageThemeLight" in withoutMembers).toBe(false);
  });

  it("the two export fields are the client direction's only addition at version 1", () => {
    const exported = Option.getOrUndefined(
      Arr.findFirst(clientShapes(), (shape) => shape.tag === "export"),
    );

    expect(exported?.fields).toEqual(["_tag", "format", "codeThemeLight", "codeThemeDark"]);
    expect(exported?.optionalFields).toEqual(["codeThemeLight", "codeThemeDark"]);
    expect(PROTOCOL_VERSION).toBe(1);
    expect(CLIENT_BASELINE.tags).toEqual(["hello", "ack", "requestSnapshot"]);
  });

  it("round-trips the export message with and without the supplied slots", () => {
    const withSlots: ClientMessage = {
      _tag: "export",
      format: "pdf",
      codeThemeLight: "light-plus",
      codeThemeDark: null,
    };
    const withoutSlots: ClientMessage = { _tag: "export", format: "html" };

    expect(decodeClient(encodeClientMessage(withSlots))).toEqual(withSlots);
    expect(decodeClient(encodeClientMessage(withoutSlots))).toEqual(withoutSlots);
    // Both fields are optional, so the committed golden moves for nothing.
    expect(encodeClientMessage(clientFixtures.export)).toBe(GOLDEN.export);
    expect(GOLDEN.export).toBe(`{"_tag":"export","format":"html"}`);
  });

  it("carries the exporter's failure stage on an error frame and keeps its golden", () => {
    const withStage: ServerMessage = {
      _tag: "error",
      stage: "export",
      message: "Markdown Viewer: the export failed.",
      failureStage: "print",
    };

    expect(decodeServer(encodeServerMessage(withStage))).toEqual(withStage);
    expect(encodeServerMessage(serverFixtures.error)).toBe(GOLDEN.error);
    expect(GOLDEN.error).toBe(`{"_tag":"error","stage":"protocol","message":"bad frame"}`);
    expect(PAGE_BASELINE.optionalFields.error).toEqual(["failureStage"]);
  });

  it("keeps a link off the server direction", () => {
    const result = decodeServerMessage(GOLDEN.link);

    expect(Result.isFailure(result)).toBe(true);
  });

  it("accepts a patch with and without order", () => {
    expect(decodeServer(GOLDEN.patchWithOrder)._tag).toBe("patch");
    const withoutOrder = decodeServer(GOLDEN.patchWithoutOrder);
    expect(withoutOrder._tag).toBe("patch");
    expect("order" in withoutOrder).toBe(false);
  });

  it("rejects a snapshot without seq", () => {
    const result = decodeServerMessage(`{"_tag":"snapshot","title":null,"blocks":[]}`);

    expect(Result.isFailure(result)).toBe(true);
  });

  it("carries hast as an unknown envelope field", () => {
    const tree = [{ type: "element", tagName: "p", properties: {}, children: [] }];
    const message: ServerMessage = {
      _tag: "snapshot",
      seq: 1,
      title: null,
      blocks: [{ ...block, hast: tree }],
    };

    const decoded = decodeServer(encodeServerMessage(message));

    expect(decoded._tag === "snapshot" ? decoded.blocks[0]?.hast : null).toEqual(tree);
  });

  it("keeps PROTOCOL_VERSION in the encoded ready", () => {
    const decoded = decodeServer(GOLDEN.ready);

    expect(decoded._tag === "ready" ? decoded.protocolVersion : null).toBe(PROTOCOL_VERSION);
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it("carries fileName on ready and on no document message", () => {
    const ready = decodeServer(GOLDEN.ready);
    const snapshot = decodeServer(GOLDEN.snapshot);
    const patch = decodeServer(GOLDEN.patchWithoutOrder);

    expect(ready._tag === "ready" ? ready.fileName : null).toBe("kitchen-sink.md");
    expect("fileName" in snapshot).toBe(false);
    expect("fileName" in patch).toBe(false);
  });

  it("decodes a hello carrying a different version", () => {
    const decoded = decodeClient(`{"_tag":"hello","protocolVersion":99}`);

    expect(decoded._tag === "hello" ? decoded.protocolVersion : null).toBe(99);
  });

  it("pins the page and client tag tables, additive-only", () => {
    const page = additiveViolations(PAGE_BASELINE, PAGE_ADDITIVE, pageShapes(), []);
    const client = additiveViolations(CLIENT_BASELINE, CLIENT_ADDITIVE, clientShapes(), []);

    expect(page).toEqual([]);
    expect(client).toEqual([]);
    expect(PROTOCOL_VERSION).toBe(1);
    expect(
      Arr.filter(PAGE_BASELINE.tags, (tag) =>
        (CLIENT_BASELINE.tags as readonly string[]).includes(tag),
      ),
    ).toEqual([]);
    expect(
      Arr.filter(PAGE_ADDITIVE.tags, (tag) =>
        (CLIENT_ADDITIVE.tags as readonly string[]).includes(tag),
      ),
    ).toEqual([]);
  });

  it("fails a client field rename and an unlisted additive tag", () => {
    const renamed = structuredClone(CLIENT_ADDITIVE) as unknown as {
      tags: string[];
      fields: Record<string, string[]>;
      optionalFields: Record<string, string[]>;
      stages: string[];
    };
    renamed.fields.link = ["_tag", "route"];
    expect(additiveViolations(CLIENT_BASELINE, renamed, clientShapes(), [])).toHaveLength(1);

    expect(
      additiveViolations(
        CLIENT_BASELINE,
        {
          ...CLIENT_ADDITIVE,
          tags: ["link", "export", "exportCancel", "exportDone"],
        },
        clientShapes(),
        [],
      ),
    ).toHaveLength(1);
  });

  it("fails an unlisted server additive tag", () => {
    expect(
      additiveViolations(
        PAGE_BASELINE,
        {
          ...PAGE_ADDITIVE,
          tags: [...PAGE_ADDITIVE.tags, "exportDone"],
        },
        pageShapes(),
        [],
      ),
    ).toHaveLength(1);
  });
});

describe("diagram block", () => {
  const diagramBlock = {
    ...block,
    kind: "diagram" as const,
    diagram: {
      family: "flowchart",
      syntax: "mermaid",
      coverage: "covered" as const,
      source: "flowchart TD\n",
      translated: "flowchart TD\n",
    },
  };

  it("decodes a diagram payload when every field is present", () => {
    const decoded = Result.getOrThrow(
      Schema.decodeResult(WireBlockSchema)(structuredClone(diagramBlock)),
    );

    expect(decoded.diagram).toEqual(diagramBlock.diagram);
    expect(
      Result.isFailure(
        Schema.decodeUnknownResult(WireBlockSchema)({
          ...diagramBlock,
          diagram: { ...diagramBlock.diagram, coverage: "drawing" },
        }),
      ),
    ).toBe(true);
  });

  it("decodes a diagram block whose payload is absent", () => {
    const { diagram: _diagram, ...withoutPayload } = diagramBlock;

    expect(Result.isSuccess(Schema.decodeResult(WireBlockSchema)(withoutPayload))).toBe(true);
  });
});

/** Server-to-page at version 1: four pinned tags plus the additive members. */
const PAGE_BASELINE = {
  version: 1,
  tags: ["ready", "snapshot", "patch", "error"],
  fields: {
    ready: ["_tag", "protocolVersion", "title", "fileName"],
    snapshot: ["_tag", "seq", "title", "blocks"],
    patch: ["_tag", "seq", "title", "order", "upserts", "removed"],
    error: ["_tag", "stage", "message", "failureStage"],
  },
  optionalFields: {
    ready: [],
    snapshot: [],
    patch: ["order"],
    error: ["failureStage"],
  },
  stages: [],
} as const;

const PAGE_ADDITIVE = {
  tags: ["session", "cursor", "exportProgress", "exportResult"],
  fields: {
    session: [
      "_tag",
      "fileName",
      "title",
      "showFileName",
      "width",
      "fontSize",
      "markdownCss",
      "codeCss",
      "scrollMode",
      "smoothScroll",
      "themeMode",
      "exportFormat",
      "canExport",
      "pageThemeLight",
      "pageThemeDark",
      "codeThemeLight",
      "codeThemeDark",
      "diagnostics",
    ],
    cursor: ["_tag", "blockId", "line", "fraction", "seq"],
    exportProgress: ["_tag", "stage", "fraction"],
    exportResult: ["_tag", "outcome", "fileName", "format"],
  },
  optionalFields: {
    session: [
      "exportFormat",
      "canExport",
      "pageThemeLight",
      "pageThemeDark",
      "codeThemeLight",
      "codeThemeDark",
      "diagnostics",
    ],
    cursor: [],
    exportProgress: [],
    exportResult: [],
  },
  stages: [],
} as const;

/** Page-to-server at version 1: three pinned tags plus the additive members. */
const CLIENT_BASELINE = {
  version: 1,
  tags: ["hello", "ack", "requestSnapshot"],
  fields: {
    hello: ["_tag", "protocolVersion"],
    ack: ["_tag"],
    requestSnapshot: ["_tag"],
  },
  optionalFields: {
    hello: [],
    ack: [],
    requestSnapshot: [],
  },
  stages: [],
} as const;

const CLIENT_ADDITIVE = {
  tags: ["link", "export", "exportCancel"],
  fields: {
    link: ["_tag", "href"],
    export: ["_tag", "format", "codeThemeLight", "codeThemeDark"],
    exportCancel: ["_tag"],
  },
  optionalFields: {
    link: [],
    export: ["codeThemeLight", "codeThemeDark"],
    exportCancel: [],
  },
  stages: [],
} as const;

const shapesOf = (
  schema: typeof ServerMessageSchema | typeof ClientMessageSchema,
): readonly WireShape[] => {
  const ast = schema.ast;
  if (!SchemaAST.isUnion(ast)) throw new Error("expected a union schema");

  return Arr.map(ast.types, (member) => {
    if (!SchemaAST.isObjects(member)) throw new Error("expected an object member");
    const tagProperty = Arr.findFirst(
      member.propertySignatures,
      (property) => property.name === "_tag",
    );
    if (Option.isNone(tagProperty)) throw new Error("message member has no _tag");
    if (!SchemaAST.isLiteral(tagProperty.value.type)) throw new Error("expected a literal tag");

    return {
      tag: String(tagProperty.value.type.literal),
      fields: Arr.map(member.propertySignatures, (property) => String(property.name)),
      optionalFields: Arr.map(
        Arr.filter(
          member.propertySignatures,
          (property) => property.type.context?.isOptional === true,
        ),
        (property) => String(property.name),
      ),
    };
  });
};

/** Each direction has its own baseline and additive list: one shape, pinned once. */
const pageShapes = (): readonly WireShape[] => shapesOf(ServerMessageSchema);

const clientShapes = (): readonly WireShape[] => shapesOf(ClientMessageSchema);
